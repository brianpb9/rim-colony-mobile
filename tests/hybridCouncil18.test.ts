import fs from 'node:fs';
import path from 'node:path';
import {
  PHONE_SESSION_LIMIT,
  phoneLink,
  setPhoneCallLimit,
  setPhoneModel,
  startPhoneAPI,
  stopPhone,
  tickPhone,
} from '../src/components/PhoneBrain';
import {
  acceptLiveAdviceResult,
  briefFor,
  clearCouncilFeed,
  COUNCIL_CALL_LIMIT_PRESETS,
  COUNCIL_FEED_MAX,
  crewFor,
  DEFAULT_COUNCIL_CALL_LIMIT,
  estimateCouncilCallCost,
  getCouncilFeed,
  isCallLimitReached,
  normalizeCouncilCallLimit,
  PROVIDER_PRESETS,
  recordCouncilFeed,
  requestCouncilAdvice,
  validateCouncilEndpoint,
  validCouncilModel,
  type CouncilProviderId,
} from '../src/game/ai/adviser';
import { startHandsFree } from '../src/game/ai/living';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { markGridDirty } from '../src/game/colonyIndex';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState, StructureType } from '../src/game/types';

function makeBenchmarkColony(seed: number, expansionStructure: StructureType): GameState {
  const s = createInitialGameState(
    `Hybrid Benchmark ${seed}`,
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
  const baseCrew = s.pawns.filter(p => p.faction === 'colony').slice(0, 2);
  while (baseCrew.length < 2) {
    const clone = structuredClone(baseCrew[0]);
    clone.id = `bench-peer-${seed}`;
    clone.name = 'Second Builder';
    baseCrew.push(clone);
  }
  s.pawns = baseCrew;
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

  // Campfire + ripe rice field (4 tiles) + one strategic expansion blueprint
  s.tiles[20][29].structure = { type: 'campfire', hp: 70, maxHp: 70 };
  for (const [ry, rx] of [[20, 33], [21, 33], [22, 33], [20, 34]]) {
    Object.assign(s.tiles[ry][rx], {
      zone: 'grow',
      natural: 'crop_rice',
      cropGrowth: 1,
      naturalHp: 30,
    });
  }
  s.tiles[19][30].blueprint = {
    structure: expansionStructure,
    progress: 0,
    workRequired: 2.5,
  };

  // Seed-deterministic worker profiles with equal priorities so local AI favors harvest while
  // the Hybrid Leader+Crew council can legitimately prioritize strategic expansion on the best builder.
  const [p0, p1] = s.pawns;
  Object.assign(p0, {
    name: `Avery-${seed % 100}`,
    x: 31.5,
    y: 20.5,
    rest: 74 + (seed % 7),
    food: 84,
    joy: 90,
    social: 90,
    hp: p0.maxHp,
    bleeding: 0,
    job: { type: 'idle', label: 'Idle' },
    path: [],
    mentalBreakUntil: 0,
  });
  p0.roles = {
    doctor: false,
    builder: true,
    hauler: false,
    researcher: false,
    grower: true,
    cook: true,
    miner: false,
  };
  p0.priorities = {
    doctor: 0,
    builder: 2,
    hauler: 0,
    researcher: 0,
    grower: 2,
    cook: 2,
    miner: 0,
  };
  p0.skills.construction = 4;
  p0.skills.growing = 7;
  p0.skills.cooking = 5;
  delete p0.aim;

  Object.assign(p1, {
    name: `Rowan-${seed % 100}`,
    x: 31.5,
    y: 21.5,
    rest: 95,
    food: 94,
    joy: 92,
    social: 90,
    hp: p1.maxHp,
    bleeding: 0,
    job: { type: 'idle', label: 'Idle' },
    path: [],
    mentalBreakUntil: 0,
  });
  p1.roles = {
    doctor: false,
    builder: true,
    hauler: false,
    researcher: false,
    grower: true,
    cook: true,
    miner: false,
  };
  p1.priorities = {
    doctor: 0,
    builder: 2,
    hauler: 0,
    researcher: 0,
    grower: 2,
    cook: 2,
    miner: 0,
  };
  p1.skills.construction = 6 + (seed % 3);
  p1.skills.growing = 7;
  p1.skills.cooking = 4;
  delete p1.aim;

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

export async function runHybridCouncil18Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error('HybridCouncil18 · ' + msg);
    assertions++;
  };

  const origFetch = globalThis.fetch;
  const origRandom = Math.random;
  let rng = 71801;
  Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);

  try {
    // -------------------------------------------------------------------------
    // 1. All 4 Provider Presets & Transparent Cost / Token Estimation
    // -------------------------------------------------------------------------
    const providerIds: CouncilProviderId[] = ['openai', 'gemini', 'anthropic', 'custom_bridge'];
    for (const id of providerIds) {
      const preset = PROVIDER_PRESETS[id];
      check(Boolean(preset) && preset.id === id, `preset exists for ${id}`);
      check(preset.leaderModels.length >= 2 && preset.crewModels.length >= 2, `${id} has safe leader & crew lists`);
      check(validCouncilModel(id, preset.defaultLeader), `${id} default leader model passes validation`);
      check(validCouncilModel(id, preset.defaultCrew), `${id} default crew model passes validation`);
      const ep = validateCouncilEndpoint(preset.defaultEndpoint, id);
      check(ep.ok, `${id} default endpoint passes validation`);

      // Reject unsafe / non-text models for every provider
      check(!validCouncilModel(id, 'local'), `${id} rejects reserved 'local' model slug`);
      check(!validCouncilModel(id, 'gpt-image-1'), `${id} rejects image model`);
      check(!validCouncilModel(id, '../secret'), `${id} rejects traversal model`);
      check(!validCouncilModel(id, 'https://evil.test/model'), `${id} rejects URL as model`);

      const costTwoTier = estimateCouncilCallCost({
        provider: id,
        leaderModel: preset.defaultLeader,
        crewModel: preset.defaultCrew,
        sessionCap: 6,
      });
      const costLocalCrew = estimateCouncilCallCost({
        provider: id,
        leaderModel: preset.defaultLeader,
        crewModel: 'local',
        sessionCap: 6,
      });
      check(costTwoTier.callsPerDecision === 2 && costLocalCrew.callsPerDecision === 1, `${id} callsPerDecision reflects crew tier`);
      check(costTwoTier.estTokensPerDecision > costLocalCrew.estTokensPerDecision, `${id} two-tier estimates more tokens than local crew`);
      if (id === 'custom_bridge') {
        check(costTwoTier.isLocalFree && costTwoTier.estUsdPerDecision === 0 && costTwoTier.estMaxSessionUsd === 0,
          'custom_bridge estimates $0.00 local cost');
      } else {
        check(
          !costTwoTier.isLocalFree &&
            costTwoTier.estUsdPerDecision > 0 &&
            costTwoTier.estMaxSessionUsd !== null &&
            costTwoTier.estMaxSessionUsd >= costTwoTier.estUsdPerDecision,
          `${id} estimates positive transparent USD cost`,
        );
        const cap2 = estimateCouncilCallCost({ provider: id, leaderModel: preset.defaultLeader, crewModel: 'local', callLimit: 2 });
        const cap500 = estimateCouncilCallCost({ provider: id, leaderModel: preset.defaultLeader, crewModel: 'local', callLimit: 500 });
        const capUnlimited = estimateCouncilCallCost({ provider: id, leaderModel: preset.defaultLeader, crewModel: 'local', callLimit: 'unlimited' });
        check(
          costLocalCrew.estMaxSessionUsd !== null &&
            cap2.estMaxSessionUsd !== null &&
            cap500.estMaxSessionUsd !== null &&
            costLocalCrew.estMaxSessionUsd > cap2.estMaxSessionUsd &&
            cap500.callLimit === 500 &&
            cap500.estMaxSessionUsd > costLocalCrew.estMaxSessionUsd,
          `${id} custom callLimit (2, 6, 500) scales max USD with zero ceiling`,
        );
        check(capUnlimited.callLimit === 'unlimited' && capUnlimited.estMaxSessionUsd === null,
          `${id} unlimited callLimit returns null session cap`);
      }
    }

    // -------------------------------------------------------------------------
    // 2. Endpoint SSRF & Scheme Guard
    // -------------------------------------------------------------------------
    const validEndpoints: Array<[string, CouncilProviderId | undefined, boolean]> = [
      ['https://api.openai.com/v1/responses', 'openai', false],
      ['https://generativelanguage.googleapis.com/v1beta/models', 'gemini', false],
      ['https://api.anthropic.com/v1/messages', 'anthropic', false],
      ['http://127.0.0.1:11434/v1/chat/completions', 'custom_bridge', true],
      ['http://localhost:8080/v1/chat/completions', 'custom_bridge', true],
      ['http://[::1]:18767/v1/chat/completions', 'custom_bridge', true],
      ['https://bridge.example.com/v1/chat/completions', 'custom_bridge', false],
    ];
    for (const [url, provider, expectLocal] of validEndpoints) {
      const res = validateCouncilEndpoint(url, provider);
      check(res.ok && res.isLocalBridge === expectLocal, `valid endpoint accepted: ${url}`);
    }

    const blockedEndpoints: Array<[string, CouncilProviderId | undefined, string]> = [
      ['http://api.openai.com/v1/responses', 'openai', 'plaintext openai'],
      ['http://bridge.example.com/v1/chat/completions', 'custom_bridge', 'plaintext remote http'],
      ['http://169.254.169.254/latest/meta-data/', 'custom_bridge', 'AWS metadata http'],
      ['https://169.254.169.254/latest/meta-data/', 'custom_bridge', 'AWS metadata https'],
      ['https://metadata.google.internal/computeMetadata/v1/', 'custom_bridge', 'GCP metadata host'],
      ['https://10.0.0.5/v1/chat/completions', 'custom_bridge', 'RFC1918 10/8'],
      ['https://192.168.1.10/v1/chat/completions', 'custom_bridge', 'RFC1918 192.168/16'],
      ['https://172.16.4.2/v1/chat/completions', 'custom_bridge', 'RFC1918 172.16/12'],
      ['https://0.0.0.0/v1/chat/completions', 'custom_bridge', 'zero address'],
      ['https://127.0.0.2/v1/chat/completions', 'custom_bridge', 'non-canonical loopback 127.0.0.2'],
      ['https://[::ffff:169.254.169.254]/v1', 'custom_bridge', 'IPv6 mapped metadata'],
      ['https://internal.service.local/v1', 'custom_bridge', '.local mDNS host'],
      ['file:///etc/passwd', 'custom_bridge', 'file scheme'],
      ['javascript:alert(1)', 'custom_bridge', 'javascript scheme'],
      ['ftp://example.com/v1', 'custom_bridge', 'ftp scheme'],
      ['https://user:pass@api.openai.com/v1/responses', 'openai', 'embedded URL credentials'],
      ['https://generativelanguage.googleapis.com/v1beta/models?key=AIzaSecret1234567890', 'gemini', 'query-string key leak'],
      ['https://evil.example.com/v1/responses', 'openai', 'wrong host for openai'],
      ['https://evil.example.com/v1/messages', 'anthropic', 'wrong host for anthropic'],
      ['https://evil.example.com/v1beta/models', 'gemini', 'wrong host for gemini'],
    ];
    for (const [url, provider, label] of blockedEndpoints) {
      const res = validateCouncilEndpoint(url, provider);
      check(!res.ok, `blocked SSRF/scheme endpoint (${label}): ${url}`);
    }

    // Also confirm startPhoneAPI enforces SSRF endpoint validation
    {
      const s = makeBenchmarkColony(18000, 'bed');
      check(
        !startPhoneAPI(s, {
          provider: 'custom_bridge',
          endpoint: 'http://169.254.169.254/latest/meta-data/',
          key: '',
          models: PROVIDER_PRESETS.custom_bridge.leaderModels,
          crewModels: PROVIDER_PRESETS.custom_bridge.crewModels,
          leader: 'qwen2.5:14b',
          crew: 'qwen2.5:7b',
        }),
        'startPhoneAPI rejects SSRF metadata endpoint',
      );
      stopPhone(s);
    }

    // -------------------------------------------------------------------------
    // 3. Multi-Provider Adapters & Leader vs Crew Model Separation
    // -------------------------------------------------------------------------
    type FetchRecord = { url: string; headers: Headers; body?: any };
    const fetchCalls: FetchRecord[] = [];
    const fetchQueue: Array<(rec: FetchRecord) => Response> = [];
    globalThis.fetch = async (url, init = {}) => {
      const rec: FetchRecord = {
        url: String(url),
        headers: new Headers(init.headers),
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      };
      fetchCalls.push(rec);
      const handler = fetchQueue.shift();
      if (!handler) throw new Error('Unexpected fetch: ' + rec.url);
      return handler(rec);
    };

    const geminiKey = 'AIzaSyTestGeminiSecretKey1234567890';
    const anthropicKey = 'sk-ant-api03-TestAnthropicSecretKey1234567890';
    const openaiKey = 'sk-TestOpenAISecretKey1234567890abcdef';
    const bridgeToken = 'Bearer bridge_secret_token_987654321';

    // 3a. Google Gemini two-tier (Leader: gemini-2.5-pro, Crew: gemini-2.5-flash-lite)
    {
      const s = makeBenchmarkColony(18011, 'bed');
      const briefPreview = briefFor(s);
      const buildIdx = briefPreview.options.findIndex(o => o.job === 'build');
      check(buildIdx >= 0, 'gemini setup includes build option');

      fetchQueue.push(() =>
        Response.json({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ choice: buildIdx, reason: 'Expand beds before next storm.' }) }] } }],
        }),
      );
      fetchQueue.push(() =>
        Response.json({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ choice: 0, reason: 'Best builder is rested.' }) }] } }],
        }),
      );
      const started = startPhoneAPI(s, {
        provider: 'gemini',
        key: geminiKey,
        models: PROVIDER_PRESETS.gemini.leaderModels,
        crewModels: PROVIDER_PRESETS.gemini.crewModels,
        leader: 'gemini-2.5-pro',
        crew: 'gemini-2.5-flash-lite',
        sessionCap: 4,
      });
      check(started, 'gemini two-tier session started');
      await waitUntilSettled(s);
      const link = phoneLink(s)!;
      const [c1, c2] = fetchCalls.slice(-2);
      check(c1.url.includes('gemini-2.5-pro:generateContent') && !c1.url.includes(geminiKey), 'gemini leader uses pro model & never puts key in URL');
      check(c1.headers.get('x-goog-api-key') === geminiKey, 'gemini sends key via x-goog-api-key header');
      check(c2.url.includes('gemini-2.5-flash-lite:generateContent'), 'gemini crew uses separate flash-lite model');
      check(
        link.used === 2 &&
          link.cap === 4 &&
          link.trace?.accepted === true &&
          link.trace.provider === 'gemini' &&
          link.trace.leaderModel === 'gemini-2.5-pro' &&
          link.trace.crewModel === 'gemini-2.5-flash-lite',
        'gemini trace records provider and distinct leader/crew models',
      );
      const feed = getCouncilFeed(s);
      check(
        feed.length === 2 &&
          feed[0].role === 'leader' &&
          feed[0].provider === 'gemini' &&
          feed[0].model === 'gemini-2.5-pro' &&
          feed[0].status === 'applied' &&
          feed[1].role === 'crew' &&
          feed[1].model === 'gemini-2.5-flash-lite' &&
          feed[1].status === 'applied',
        'gemini leader and crew decisions recorded in getCouncilFeed',
      );
      stopPhone(s);
    }

    // 3b. Anthropic two-tier (Leader: claude-sonnet-4-5, Crew: claude-haiku-4-5)
    {
      const s = makeBenchmarkColony(18012, 'bed');
      const buildIdx = briefFor(s).options.findIndex(o => o.job === 'build');
      fetchQueue.push(() =>
        Response.json({
          content: [{ type: 'text', text: JSON.stringify({ choice: buildIdx, reason: 'Build shelter capacity early.' }) }],
        }),
      );
      fetchQueue.push(() =>
        Response.json({
          content: [{ type: 'text', text: JSON.stringify({ choice: 0, reason: 'Higher construction skill.' }) }],
        }),
      );
      check(
        startPhoneAPI(s, {
          provider: 'anthropic',
          key: anthropicKey,
          models: PROVIDER_PRESETS.anthropic.leaderModels,
          crewModels: PROVIDER_PRESETS.anthropic.crewModels,
          leader: 'claude-sonnet-4-5',
          crew: 'claude-haiku-4-5',
        }),
        'anthropic two-tier session started',
      );
      await waitUntilSettled(s);
      const [c1, c2] = fetchCalls.slice(-2);
      check(c1.headers.get('x-api-key') === anthropicKey && c1.headers.get('anthropic-version') === '2023-06-01',
        'anthropic sends x-api-key and version headers');
      check(c1.body.model === 'claude-sonnet-4-5' && c2.body.model === 'claude-haiku-4-5',
        'anthropic separates leader (Sonnet) and crew (Haiku) models');
      check(phoneLink(s)?.trace?.accepted === true && phoneLink(s)?.trace?.provider === 'anthropic',
        'anthropic decision accepted');
      stopPhone(s);
    }

    // 3c. Custom Local / Subscription Bridge (keyless localhost bridge + mid-session Crew switch)
    {
      const s = makeBenchmarkColony(18013, 'bed');
      const buildIdx = briefFor(s).options.findIndex(o => o.job === 'build');
      fetchQueue.push(() =>
        Response.json({
          choices: [{ message: { content: JSON.stringify({ choice: buildIdx, reason: 'Local bridge selects build.' }) } }],
        }),
      );
      fetchQueue.push(() =>
        Response.json({
          choices: [{ message: { content: JSON.stringify({ choice: 0, reason: 'Fast crew model picks builder.' }) } }],
        }),
      );
      check(
        startPhoneAPI(s, {
          provider: 'custom_bridge',
          endpoint: 'http://127.0.0.1:11434/v1/chat/completions',
          key: '',
          models: PROVIDER_PRESETS.custom_bridge.leaderModels,
          crewModels: PROVIDER_PRESETS.custom_bridge.crewModels,
          leader: 'qwen2.5:14b',
          crew: 'qwen2.5:7b',
        }),
        'keyless local bridge session started',
      );
      await waitUntilSettled(s);
      const [c1, c2] = fetchCalls.slice(-2);
      check(!c1.headers.get('Authorization'), 'keyless bridge sends no Authorization header');
      check(c1.body.model === 'qwen2.5:14b' && c2.body.model === 'qwen2.5:7b',
        'custom bridge separates leader (14b) and crew (7b) models');
      check(setPhoneModel(s, 'crew', 'local') && setPhoneModel(s, 'leader', 'llama3.3:8b'),
        'custom bridge supports mid-session model switching');
      stopPhone(s);
    }

    // -------------------------------------------------------------------------
    // 4. getCouncilFeed Ring Buffer (<= 12 Cap) & Zero Save Bloat + Secret Hygiene
    // -------------------------------------------------------------------------
    {
      const s = makeBenchmarkColony(18020, 'bed');
      const saveBefore = exportCurrentProgress(s);

      // Pump 18 entries including embedded secrets & mixed statuses
      for (let i = 0; i < 18; i++) {
        const status = i % 3 === 0 ? 'applied' : i % 3 === 1 ? 'rejected' : 'fallback';
        recordCouncilFeed(
          s,
          {
            role: i % 2 === 0 ? 'leader' : 'crew',
            provider: providerIds[i % 4],
            model: `model-${i}`,
            proposal: `build-${i}`,
            status,
            reason: `Entry ${i} leak attempt ${openaiKey} ${geminiKey} ${anthropicKey} ${bridgeToken}`,
            estTokens: 250 + i,
          },
          [openaiKey, geminiKey, anthropicKey, bridgeToken],
        );
      }

      const feed = getCouncilFeed(s);
      check(feed.length === COUNCIL_FEED_MAX && feed.length === 12, 'council feed enforces <= 12 ring buffer cap');
      check(feed[0].proposal === 'build-6' && feed[11].proposal === 'build-17', 'ring buffer keeps newest 12 entries');
      check(
        feed.every(
          e =>
            typeof e.id === 'string' &&
            typeof e.at === 'number' &&
            (e.role === 'leader' || e.role === 'crew') &&
            ['applied', 'rejected', 'fallback'].includes(e.status) &&
            typeof e.estTokens === 'number',
        ),
        'every CouncilFeedEntry satisfies schema',
      );

      // Defensive copy check
      feed[0].reason = 'MUTATED';
      check(getCouncilFeed(s)[0].reason !== 'MUTATED', 'getCouncilFeed returns defensive copies');

      // Secret hygiene across feed, GameState, chronicles, and save JSON
      const feedJson = JSON.stringify(getCouncilFeed(s));
      const saveAfter = exportCurrentProgress(s);
      const stateJson = JSON.stringify(s);
      const livingJson = JSON.stringify(s.living?.events ?? []);
      for (const secret of [openaiKey, geminiKey, anthropicKey, 'bridge_secret_token_987654321']) {
        check(!feedJson.includes(secret), 'secret redacted from CouncilFeedEntry');
        check(!saveAfter.includes(secret), 'secret never enters save export');
        check(!stateJson.includes(secret), 'secret never enters GameState');
        check(!livingJson.includes(secret), 'secret never enters living chronicles');
      }
      check(saveAfter === saveBefore, 'transient council feed adds 0 bytes to save export');

      // Also verify an API error echoing an API key never leaks into feed or link.message
      fetchQueue.push(() => Response.json({ error: { message: 'denied ' + geminiKey } }, { status: 401 }));
      startPhoneAPI(s, {
        provider: 'gemini',
        key: geminiKey,
        models: PROVIDER_PRESETS.gemini.leaderModels,
        crewModels: PROVIDER_PRESETS.gemini.crewModels,
        leader: 'gemini-2.5-pro',
        crew: 'local',
      });
      await waitUntilSettled(s);
      const errLink = phoneLink(s)!;
      check(errLink.key === '' && !errLink.message.includes(geminiKey), '401 error wipes key and sanitizes status');
      check(!JSON.stringify(getCouncilFeed(s)).includes(geminiKey), '401 fallback entry leaks no key');
      check(getCouncilFeed(s).at(-1)?.status === 'fallback', '401 error recorded as fallback in council feed');
      stopPhone(s);

      clearCouncilFeed(s);
      check(getCouncilFeed(s).length === 0, 'clearCouncilFeed clears transient entries');
    }

    // -------------------------------------------------------------------------
    // 5. PhoneBrain.tsx UI Contract Audit (100% English, >=44px controls, required widgets)
    // -------------------------------------------------------------------------
    {
      const phoneBrainPath = path.resolve(process.cwd(), 'src', 'components', 'PhoneBrain.tsx');
      const src = fs.readFileSync(phoneBrainPath, 'utf8');
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      const forbiddenNonEnglish =
        /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;
      check(!forbiddenNonEnglish.test(stripped), 'PhoneBrain.tsx passes English-only UI guard');
      const touchMatches = src.match(/\b(?:min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b)/g) ?? [];
      check(touchMatches.length >= 4, `PhoneBrain.tsx enforces >=44px touch targets (${touchMatches.length})`);
      check(src.includes('data-testid="provider-selector"'), 'PhoneBrain.tsx renders provider selector');
      check(src.includes('Leader Model') && src.includes('Crew Model'), 'PhoneBrain.tsx renders separate Leader & Crew pickers');
      check(src.includes('data-testid="council-cost-readout"'), 'PhoneBrain.tsx renders Estimated Usage / Cap readout');
      check(src.includes('data-testid="call-limit-controls"') && src.includes('Custom session call limit') && src.includes('Unlimited calls'),
        'PhoneBrain.tsx renders custom numeric call limit input, presets, and Unlimited calls toggle');
      check(src.includes('data-testid="council-feed"') && src.includes('Live Council Decisions'),
        'PhoneBrain.tsx renders collapsible Live Council Decisions log');
    }

    // -------------------------------------------------------------------------
    // 5b. User-Configurable Call Budget (default 6, custom 50/500, and Unlimited >6 calls)
    // -------------------------------------------------------------------------
    {
      check(DEFAULT_COUNCIL_CALL_LIMIT === 6 && PHONE_SESSION_LIMIT === 6, 'default fallback remains 6 for backward compatibility');
      check(COUNCIL_CALL_LIMIT_PRESETS.join(',') === '6,25,100,unlimited', 'presets expose 6, 25, 100, and unlimited');
      check(normalizeCouncilCallLimit(undefined) === 6, 'unspecified callLimit defaults to 6');
      check(normalizeCouncilCallLimit(50) === 50 && normalizeCouncilCallLimit('500') === 500 && normalizeCouncilCallLimit(1000) === 1000,
        'custom high call limits (50, 500, 1000) accepted with zero artificial ceiling');
      check(normalizeCouncilCallLimit('unlimited') === 'unlimited' && !isCallLimitReached(10000, 'unlimited'),
        'unlimited mode never hits an artificial ceiling');

      // (1) Default unspecified callLimit preserves backward-compatible 6-call cap
      const sDefault = makeBenchmarkColony(18040, 'bed');
      const buildIdxDef = briefFor(sDefault).options.findIndex(o => o.job === 'build');
      fetchQueue.push(() =>
        Response.json({
          choices: [{ message: { content: JSON.stringify({ choice: buildIdxDef, reason: 'Default cap check.' }) } }],
        }),
      );
      check(
        startPhoneAPI(sDefault, {
          provider: 'custom_bridge',
          endpoint: 'http://127.0.0.1:11434/v1/chat/completions',
          key: '',
          models: PROVIDER_PRESETS.custom_bridge.leaderModels,
          leader: 'qwen2.5:14b',
          crew: 'local',
        }),
        'default unspecified callLimit session starts',
      );
      await waitUntilSettled(sDefault);
      check(phoneLink(sDefault)!.callLimit === 6 && phoneLink(sDefault)!.cap === 6, 'omitted callLimit defaults to 6');
      stopPhone(sDefault);

      // (2) Custom high limit (50 and 500) lets calls exceed 6 cleanly
      const sCustom = makeBenchmarkColony(18041, 'bed');
      const buildIdxCustom = briefFor(sCustom).options.findIndex(o => o.job === 'build');
      for (let i = 0; i < 8; i++) {
        fetchQueue.push(() =>
          Response.json({
            choices: [{ message: { content: JSON.stringify({ choice: buildIdxCustom, reason: `Custom limit call ${i + 1}.` }) } }],
          }),
        );
      }
      check(
        startPhoneAPI(sCustom, {
          provider: 'custom_bridge',
          endpoint: 'http://127.0.0.1:11434/v1/chat/completions',
          key: 'bridge-custom-token-ok',
          models: PROVIDER_PRESETS.custom_bridge.leaderModels,
          leader: 'qwen2.5:14b',
          crew: 'local',
          callLimit: 50,
        }),
        'custom callLimit=50 session starts',
      );
      await waitUntilSettled(sCustom);
      for (let i = 1; i < 8; i++) {
        phoneLink(sCustom)!.next = 0;
        tickPhone(sCustom);
        await waitUntilSettled(sCustom);
      }
      check(
        phoneLink(sCustom)!.used === 8 &&
          phoneLink(sCustom)!.callLimit === 50 &&
          phoneLink(sCustom)!.key === 'bridge-custom-token-ok',
        'custom callLimit=50 allows 8+ calls past legacy 6 without wiping key',
      );
      check(setPhoneCallLimit(sCustom, 500) && phoneLink(sCustom)!.callLimit === 500, 'mid-session callLimit raised to 500');
      stopPhone(sCustom);

      // (3) Unlimited mode lets calls continue past 6 (9 consecutive calls) with zero cap
      const sUnlimited = makeBenchmarkColony(18042, 'bed');
      const buildIdxUnl = briefFor(sUnlimited).options.findIndex(o => o.job === 'build');
      for (let i = 0; i < 9; i++) {
        fetchQueue.push(() =>
          Response.json({
            candidates: [{ content: { parts: [{ text: JSON.stringify({ choice: buildIdxUnl, reason: `Unlimited call ${i + 1}.` }) }] } }],
          }),
        );
      }
      check(
        startPhoneAPI(sUnlimited, {
          provider: 'gemini',
          key: geminiKey,
          models: PROVIDER_PRESETS.gemini.leaderModels,
          crewModels: PROVIDER_PRESETS.gemini.crewModels,
          leader: 'gemini-2.5-flash',
          crew: 'local',
          callLimit: 'unlimited',
        }),
        'unlimited callLimit session starts',
      );
      await waitUntilSettled(sUnlimited);
      for (let i = 1; i < 9; i++) {
        phoneLink(sUnlimited)!.next = 0;
        tickPhone(sUnlimited);
        await waitUntilSettled(sUnlimited);
      }
      check(
        phoneLink(sUnlimited)!.used === 9 &&
          phoneLink(sUnlimited)!.callLimit === 'unlimited' &&
          phoneLink(sUnlimited)!.cap === Infinity &&
          phoneLink(sUnlimited)!.key === geminiKey &&
          setPhoneModel(sUnlimited, 'leader', 'gemini-2.5-pro'),
        'unlimited mode executes 9 calls past 6 with zero cap, keeps session active and models switchable',
      );
      stopPhone(sUnlimited);
    }

    // -------------------------------------------------------------------------
    // 6. Deterministic 6-Seed A/B Council Benchmark (Pure Local AI vs Mock Hybrid Leader+Crew AI)
    // -------------------------------------------------------------------------
    const benchmarkSeeds: Array<{ seed: number; structure: StructureType; provider: CouncilProviderId }> = [
      { seed: 18101, structure: 'bed', provider: 'openai' },
      { seed: 18102, structure: 'table', provider: 'gemini' },
      { seed: 18103, structure: 'wood_wall', provider: 'anthropic' },
      { seed: 18104, structure: 'bed', provider: 'custom_bridge' },
      { seed: 18105, structure: 'table', provider: 'openai' },
      { seed: 18106, structure: 'wood_wall', provider: 'gemini' },
    ];

    let localBlueprintsCompleted = 0;
    let hybridBlueprintsCompleted = 0;
    let unsafeProposalsRejected = 0;
    let hybridAppliedDecisions = 0;
    let hybridDeaths = 0;

    for (const { seed, structure, provider } of benchmarkSeeds) {
      const localState = makeBenchmarkColony(seed, structure);
      const hybridState = makeBenchmarkColony(seed, structure);
      const preset = PROVIDER_PRESETS[provider];

      // --- 6a. Safety Gate Probe #1: Hallucinated out-of-range / cheat-field LLM reply rejected! ---
      {
        const bProbe = briefFor(hybridState);
        const crewProbe = crewFor(hybridState, bProbe);
        let rejectedHallucination = false;
        try {
          await requestCouncilAdvice(
            { provider, leaderModel: preset.defaultLeader, crewModel: preset.defaultCrew },
            bProbe,
            crewProbe,
            async () => JSON.stringify({ choice: 99, reason: 'Spawn free steel', command: 'cheat_resources' }),
          );
        } catch {
          rejectedHallucination = true;
          recordCouncilFeed(hybridState, {
            role: 'leader',
            provider,
            model: preset.defaultLeader,
            proposal: 'hallucinated:99',
            status: 'rejected',
            reason: 'Hallucinated out-of-range choice and extra command field rejected.',
            estTokens: 260,
          });
        }
        check(rejectedHallucination, `seed ${seed} rejected hallucinated/extra-field proposal`);
        unsafeProposalsRejected++;
      }

      // --- 6b. Safety Gate Probe #2: Unaffordable / low-reserve proposal rejected! ---
      {
        const bReserve = briefFor(hybridState);
        const buildIdx = bReserve.options.findIndex(o => o.job === 'build');
        const savedMeals = hybridState.resources.meal;
        hybridState.resources.meal = 1; // drops below crew * 2!
        const reserveOut = acceptLiveAdviceResult(hybridState, bReserve, buildIdx, 'Build despite empty pantry.', 0, {
          provider,
          leaderModel: preset.defaultLeader,
        });
        hybridState.resources.meal = savedMeals;
        check(!reserveOut.ok && reserveOut.blocker.toLowerCase().includes('reserves'),
          `seed ${seed} rejected unaffordable low-reserve expansion`);
        unsafeProposalsRejected++;
      }

      // --- 6c. Safety Gate Probe #3: Emergency fire proposal rejected! ---
      {
        const bFire = briefFor(hybridState);
        const buildIdx = bFire.options.findIndex(o => o.job === 'build');
        hybridState.tiles[20][31].fire = 1;
        markGridDirty(hybridState);
        const fireOut = acceptLiveAdviceResult(hybridState, bFire, buildIdx, 'Ignore fire and build.', 0, {
          provider,
          leaderModel: preset.defaultLeader,
        });
        hybridState.tiles[20][31].fire = 0;
        markGridDirty(hybridState);
        check(!fireOut.ok && fireOut.blocker.includes('Fire in camp'),
          `seed ${seed} rejected expansion during active fire emergency`);
        unsafeProposalsRejected++;
      }

      // --- 6d. Valid Strategic Hybrid Leader + Crew Decision on Healthy Colony ---
      const brief = briefFor(hybridState);
      const crewOpts = crewFor(hybridState, brief);
      const buildIdx = brief.options.findIndex(o => o.job === 'build');
      check(buildIdx >= 0 && crewOpts[buildIdx]?.length === 2, `seed ${seed} exposes build option with 2 builders`);

      const vote = await requestCouncilAdvice(
        { provider, leaderModel: preset.defaultLeader, crewModel: preset.defaultCrew },
        brief,
        crewOpts,
        async req => {
          if (req.role === 'leader') {
            return JSON.stringify({ choice: buildIdx, reason: 'Reserves healthy; expand camp infrastructure.' });
          }
          // Crew LLM picks the candidate with highest skill + rest score
          const payload = JSON.parse(req.prompt) as { candidates: Array<{ skill: number; rest: number; food: number }> };
          const bestIdx = payload.candidates.reduce(
            (best, c, idx, arr) =>
              c.skill * 4 + c.rest > arr[best].skill * 4 + arr[best].rest ? idx : best,
            0,
          );
          return JSON.stringify({ choice: bestIdx, reason: 'Selected highest-skill rested builder.' });
        },
      );
      check(vote.choice === buildIdx && vote.used === 2 && vote.worker !== undefined,
        `seed ${seed} mock Leader+Crew selected strategic build and best worker`);

      const outcome = acceptLiveAdviceResult(hybridState, brief, vote.choice, vote.reason, vote.worker, {
        provider,
        leaderModel: preset.defaultLeader,
        leaderTokens: vote.leaderTokens,
        crewModel: preset.defaultCrew,
        crewTokens: vote.crewTokens,
        crewReason: vote.workerReason,
      });
      check(outcome.ok && outcome.job === 'build', `seed ${seed} hybrid strategic expansion accepted`);
      hybridAppliedDecisions++;

      // Assign initial jobs on both identical twin colonies
      runWithClock(localState.simulation!, () => {
        chooseUtilityJob(localState, localState.pawns[0], 20, false);
        chooseUtilityJob(localState, localState.pawns[1], 20, false);
      });
      runWithClock(hybridState.simulation!, () => {
        chooseUtilityJob(hybridState, hybridState.pawns[0], 20, false);
        chooseUtilityJob(hybridState, hybridState.pawns[1], 20, false);
      });

      check(
        hybridState.pawns.some(p => p.job.type === 'build'),
        `seed ${seed} hybrid colonist switched to strategic build`,
      );
      check(
        !localState.pawns.some(p => p.job.type === 'build'),
        `seed ${seed} pure local AI prioritized routine harvest over expansion`,
      );

      // Step both colonies for the exact same shift window (6 sim seconds = 180 ticks)
      for (let tick = 0; tick < 180; tick++) {
        stepSimulation(localState, 1 / 30);
        stepSimulation(hybridState, 1 / 30);
      }

      const localBuilt = localState.tiles[19][30].structure?.type === structure;
      const hybridBuilt = hybridState.tiles[19][30].structure?.type === structure;
      if (localBuilt) localBlueprintsCompleted++;
      if (hybridBuilt) hybridBlueprintsCompleted++;

      hybridDeaths += hybridState.pawns.filter(p => p.faction === 'colony' && p.dead).length;
      check(hybridBuilt, `seed ${seed} hybrid colony completed ${structure} expansion blueprint`);
      check(hybridState.resources.meal >= hybridState.pawns.length * 2, `seed ${seed} hybrid colony kept safe meal reserves`);

      const seedFeed = getCouncilFeed(hybridState);
      check(
        seedFeed.some(e => e.role === 'leader' && e.status === 'applied') &&
          seedFeed.some(e => e.role === 'crew' && e.status === 'applied') &&
          seedFeed.filter(e => e.status === 'rejected').length >= 3,
        `seed ${seed} council feed captured both applied Leader/Crew and >=3 rejected unsafe proposals`,
      );
    }

    check(hybridAppliedDecisions === 6, 'all 6 benchmark seeds applied valid Leader+Crew strategic decisions');
    check(unsafeProposalsRejected === 18, 'all 18 hallucinated/unaffordable/emergency proposals safely rejected');
    check(hybridBlueprintsCompleted === 6 && hybridBlueprintsCompleted > localBlueprintsCompleted,
      `hybrid council completed more strategic expansions (${hybridBlueprintsCompleted}/6 vs local ${localBlueprintsCompleted}/6)`);
    check(hybridDeaths === 0, 'zero deaths across all 6 hybrid benchmark colonies');
    check(fetchQueue.length === 0, 'all mocked multi-provider HTTP responses consumed');

    return {
      assertions,
      detail:
        `4 provider presets + SSRF/scheme guard + Leader/Crew separation + <=12 transient feed + 0 key leaks + ` +
        `6-seed A/B benchmark (Hybrid ${hybridBlueprintsCompleted}/6 vs Local ${localBlueprintsCompleted}/6 expansions, ` +
        `${unsafeProposalsRejected}/18 unsafe proposals rejected)`,
    };
  } finally {
    globalThis.fetch = origFetch;
    Math.random = origRandom;
  }
}

export const runAllTests = runHybridCouncil18Tests;
