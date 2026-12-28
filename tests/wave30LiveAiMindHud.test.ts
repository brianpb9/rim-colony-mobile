import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import { AiMindFeedPanel, buildAiMindFeedViewModel } from '../src/components/AiMindFeedPanel';
import {
  PhoneBrain,
  buildPhoneBrainKeyStatusViewModel,
  forgetStickyPhoneProfile,
  resolveLiveAiMindResolution,
  resolveLiveAiMindStream,
  startPhoneAPI,
  stopPhone,
} from '../src/components/PhoneBrain';
import {
  WatchBar,
  buildWatchAiMindHudViewModel,
  buildWatchBarViewModel,
  buildWatchVillageHudSummary,
  formatWatchLeaderPillText,
} from '../src/components/WatchBar';
import { clearAdvice, clearCouncilFeed, recordCouncilFeed } from '../src/game/ai/adviser';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  createAiMindStream,
  recordAiThought,
  recordInterAiDialogue,
  recordLiveLlmCouncilDecision,
  serializeAiMindStream,
} from '../src/game/systems/aiThoughtStream';
import type { GameState } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_SNAKE_ID_RE =
  /\b(?:wood_wall|stone_wall|med_bed|prison_bed|raw_food|leader_ai|crew_ai|tactical_brain|llm_live|pawn_\d+|col_\d+|struct_[a-z0-9_]+)\b/;

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'src', 'App.tsx'))) {
      return dir;
    }
  }
  return process.cwd();
}

function makeTestColony(seed = 300301): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Dawnridge',
    'temperate',
    'classic',
    'crashlanded',
    crew,
    [],
    false,
    false,
    true,
    false,
    seed
  );
  state.day = 12;
  state.hour = 11.5;
  state.gameTime = 940;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.campNews = undefined;
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.defense = undefined;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony');
  if (state.pawns[0]) {
    state.pawns[0].name = 'Elena Vance';
    state.pawns[0].isMayor = true;
    state.mayorId = state.pawns[0].id;
  }
  if (state.pawns[1]) state.pawns[1].name = 'Marcus Cole';
  if (state.pawns[2]) state.pawns[2].name = 'Sora Lin';
  Object.assign(state.resources, {
    wood: 110,
    steel: 85,
    stone: 75,
    meal: 22,
    raw_food: 16,
    medicine: 8,
    silver: 180,
  });
  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.fire = 0;
    }
  }
  // Place starter wood walls + workshop forge so telemetry has real structure signals
  for (let i = 0; i < 6; i++) {
    state.tiles[12][10 + i].structure = { type: 'wood_wall', hp: 90, maxHp: 120 };
  }
  state.tiles[16][16].structure = { type: 'forge', hp: 120, maxHp: 120 };
  clearAdvice(state);
  clearCouncilFeed(state);
  markGridDirty(state);
  return state;
}

function deepFreeze<T>(value: T): T {
  if (!value || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const prop of Object.values(value as Record<string, unknown>)) {
    if (prop && typeof prop === 'object' && !Object.isFrozen(prop)) {
      deepFreeze(prop);
    }
  }
  return value;
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < source.length) {
    const start = source.indexOf('<button', idx);
    if (start < 0) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let pos = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (pos < source.length) {
      const ch = source[pos];
      if (quote) {
        if (ch === '\\') {
          pos += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos++;
        break;
      }
      pos++;
    }
    idx = pos;
  }
  return tags;
}

function stripVisibleText(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function runWave30LiveAiMindHudTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`wave30LiveAiMindHud failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Legacy Save Grounded Fallback + Zero Mutation + Determinism
  // =========================================================================
  {
    const legacyState = makeTestColony(300301);
    delete (legacyState as unknown as Record<string, unknown>).livingExpansion;
    const beforeJson = JSON.stringify(legacyState);

    const res1 = resolveLiveAiMindResolution(legacyState);
    const res2 = resolveLiveAiMindResolution(legacyState);
    const afterJson = JSON.stringify(legacyState);

    check(beforeJson === afterJson, 'resolveLiveAiMindResolution performs zero mutation on legacy save');
    check(
      !Object.prototype.hasOwnProperty.call(legacyState, 'livingExpansion'),
      'resolveLiveAiMindResolution does not lazily attach livingExpansion to legacy save'
    );
    check(res1.source === 'grounded_snapshot', 'legacy save without live stream resolves grounded_snapshot');
    check(res1.stream.thoughts.length >= 1, `grounded snapshot synthesizes >= 1 thought (${res1.stream.thoughts.length})`);
    check(res1.stream.dialogues.length >= 2, `grounded snapshot synthesizes >= 2 inter-AI turns (${res1.stream.dialogues.length})`);
    check(
      JSON.stringify(res1.stream) === JSON.stringify(res2.stream),
      'resolveLiveAiMindResolution is 100% deterministic across repeated reads'
    );

    const firstThought = res1.stream.thoughts[0];
    check(
      firstThought.optionsConsidered.length >= 2 &&
        firstThought.optionsConsidered.some((o) => o.chosen === true) &&
        firstThought.optionsConsidered.some((o) => !o.chosen && Boolean(o.rejectedReason)),
      'grounded thought includes ranked optionsConsidered with chosen option and skipped rationale'
    );

    // Strictly verify deep-frozen state never throws on read-only resolution
    const frozenClone = deepFreeze(structuredClone(legacyState));
    const frozenStream = resolveLiveAiMindStream(frozenClone);
    check(
      frozenStream.thoughts.length === res1.stream.thoughts.length &&
        frozenStream.dialogues.length === res1.stream.dialogues.length,
      'resolveLiveAiMindStream succeeds on deeply frozen legacy GameState without any writes'
    );

    const watchHud = buildWatchAiMindHudViewModel(frozenClone);
    check(watchHud.label === 'AI Mind', 'buildWatchAiMindHudViewModel exposes crisp AI Mind label');
    check(watchHud.hasLiveStream === false, 'buildWatchAiMindHudViewModel reports fallback mode on legacy save');
    check(
      watchHud.thoughtCount >= 1 && watchHud.dialogueCount >= 2,
      'buildWatchAiMindHudViewModel exposes grounded decisions and inter-AI dialogues'
    );

    const panelVm = buildAiMindFeedViewModel(watchHud.stream, 'leader_mind');
    check(panelVm.decisionCards.length >= 1, 'AiMindFeedPanel view model renders decision cards from resolved stream');
    check(panelVm.dialogueBubbles.length >= 2, 'AiMindFeedPanel view model renders dialogue bubbles from resolved stream');
    check(panelVm.simActions.length >= 3, 'AiMindFeedPanel view model renders unified sim actions timeline');
    check(!RAW_SNAKE_ID_RE.test(panelVm.digestText), 'resolved AI Mind digest contains zero raw snake_case IDs');
  }

  // =========================================================================
  // 2. Active Raid & Medical Crisis Grounding (Zero Mutation)
  // =========================================================================
  {
    const crisisState = makeTestColony(300302);
    // Add an active hostile raider and injured colonist
    const raider = {
      ...structuredClone(crisisState.pawns[0]),
      id: 'raider_w30_1',
      name: 'Vex Marauder',
      faction: 'raider' as const,
      isMayor: false,
      dead: false,
      downed: false,
      fleeing: false,
      x: 4.5,
      y: 6.5,
    };
    crisisState.pawns.push(raider);
    crisisState.pawns[1].hp = Math.round(crisisState.pawns[1].maxHp * 0.4);
    crisisState.pawns[1].bleeding = 0.6;
    const beforeCrisis = JSON.stringify(crisisState);

    const crisisRes = resolveLiveAiMindResolution(crisisState);
    const afterCrisis = JSON.stringify(crisisState);
    check(beforeCrisis === afterCrisis, 'crisis telemetry snapshot causes zero mutation');
    check(
      crisisRes.stream.thoughts.some((t) => t.category === 'defense'),
      'active raid crisis produces transparent defense thought with ranked options'
    );
    check(
      crisisRes.stream.thoughts.some((t) => t.category === 'medical'),
      'wounded bleeding colonist produces transparent medical triage thought'
    );
  }

  // =========================================================================
  // 3. Populated Live Bridge Stream (Object & Compact Serialized String)
  // =========================================================================
  {
    const liveState = makeTestColony(300303);
    let stream = createAiMindStream();
    stream = recordAiThought(stream, {
      day: 61,
      hour: 10.25,
      actorId: 'leader',
      actorName: 'Elena Vance',
      actorRole: 'leader_ai',
      brainSource: 'tactical_brain',
      category: 'economy',
      situation: 'Steel reserves dropped to 42 while 3 healthy builders were idle.',
      optionsConsidered: [
        { label: 'Designate nearby steel ore ridge for mining', score: 94, chosen: true },
        { label: 'Wait for passing orbital trader', score: 41, rejectedReason: 'No trader scheduled within 4 days.' },
      ],
      decision: 'Dispatch proactive mining crew to northeast ore seam.',
      actionTaken: 'Marked 3 reachable steel ore tiles and woke idle miners.',
      outcome: 'Mining shift active on 3 steel veins.',
    });
    const decId = stream.thoughts[0].id;
    stream = recordInterAiDialogue(stream, {
      day: 61,
      hour: 10.25,
      speakerId: 'steward-1',
      speakerName: 'Marcus Cole',
      speakerRole: 'Quartermaster',
      targetName: 'Elena Vance',
      intent: 'warning',
      message: 'Steel is down to 42 and the perimeter walls still need repair.',
      linkedDecisionId: decId,
    });
    stream = recordInterAiDialogue(stream, {
      day: 61,
      hour: 10.3,
      speakerId: 'leader',
      speakerName: 'Elena Vance',
      speakerRole: 'Leader AI',
      targetName: 'Marcus Cole',
      intent: 'approval',
      message: 'Approved — marking 3 safe steel veins now and routing idle hands straight to the ridge.',
      linkedDecisionId: decId,
    });

    // 3a. Direct object form under state.livingExpansion.aiMindStream
    (liveState as unknown as Record<string, unknown>).livingExpansion = {
      aiMindStream: stream,
    };
    const beforeLiveObj = JSON.stringify(liveState);
    const liveRes = resolveLiveAiMindResolution(liveState);
    check(beforeLiveObj === JSON.stringify(liveState), 'reading live bridge object stream causes zero mutation');
    check(liveRes.source === 'live_bridge', 'populated livingExpansion.aiMindStream resolves as live_bridge');
    check(
      liveRes.stream.thoughts.length === 1 &&
        liveRes.stream.thoughts[0].decision.includes('proactive mining crew'),
      'live bridge thought content is preserved verbatim for AiMindFeedPanel'
    );
    check(liveRes.stream.dialogues.length === 2, 'live bridge inter-AI chat bubbles are preserved');

    const watchLiveHud = buildWatchAiMindHudViewModel(liveState);
    check(watchLiveHud.hasLiveStream === true, 'buildWatchAiMindHudViewModel reports hasLiveStream === true');
    check(watchLiveHud.thoughtCount === 1 && watchLiveHud.dialogueCount === 2, 'WatchBar HUD counts match live stream');

    // 3b. Compact JSON string form under state.livingExpansion.aiMindStream
    const compactPayload = serializeAiMindStream(stream);
    (liveState as unknown as Record<string, unknown>).livingExpansion = {
      aiMindStream: compactPayload,
    };
    const beforeCompact = JSON.stringify(liveState);
    const compactRes = resolveLiveAiMindResolution(liveState);
    check(beforeCompact === JSON.stringify(liveState), 'reading compact serialized live stream causes zero mutation');
    check(compactRes.source === 'live_bridge', 'compact serialized aiMindStream resolves cleanly as live_bridge');
    check(
      compactRes.stream.thoughts.length === 1 && compactRes.stream.dialogues.length === 2,
      'compact serialized stream round-trips decisions and dialogues cleanly'
    );

    // 3c. Real liveRuntimeBridge setLiveAiMindStream / getLiveAiMindStream integration
    const bridgeMod = (await import('../src/game/liveRuntimeBridge')) as unknown as {
      getLiveAiMindStream?: (s: GameState) => ReturnType<typeof createAiMindStream>;
      setLiveAiMindStream?: (s: GameState, st: ReturnType<typeof createAiMindStream>) => ReturnType<typeof createAiMindStream>;
    };
    if (typeof bridgeMod.setLiveAiMindStream === 'function' && typeof bridgeMod.getLiveAiMindStream === 'function') {
      const bridgeState = makeTestColony(300305);
      bridgeMod.setLiveAiMindStream(bridgeState, stream);
      const beforeBridgeRead = JSON.stringify(bridgeState);
      const bridgeRes = resolveLiveAiMindResolution(bridgeState);
      const bridgeWatchHud = buildWatchAiMindHudViewModel(bridgeState);
      check(beforeBridgeRead === JSON.stringify(bridgeState), 'reading liveRuntimeBridge.getLiveAiMindStream performs zero mutation');
      check(bridgeRes.source === 'live_bridge', 'liveRuntimeBridge stream resolves directly as live_bridge');
      check(
        bridgeWatchHud.hasLiveStream && bridgeWatchHud.thoughtCount === 1 && bridgeWatchHud.dialogueCount === 2,
        'WatchBar buildWatchAiMindHudViewModel reads exact liveRuntimeBridge thoughts and dialogues'
      );
    }
  }

  // =========================================================================
  // 4. Live LLM Council Feed Folding & API Key Zero-Leak Safety
  // =========================================================================
  {
    const llmState = makeTestColony(300304);
    const fakeSecret = 'sk-proj-w30-secret-never-expose-987654321';
    activateAutopilot(llmState);
    const started = startPhoneAPI(llmState, {
      provider: 'openai',
      key: fakeSecret,
      models: [{ slug: 'gpt-5.2', display_name: 'GPT-5.2' }],
      crewModels: [{ slug: 'gpt-5-mini', display_name: 'GPT-5 Mini' }],
      leader: 'gpt-5.2',
      crew: 'gpt-5-mini',
      callLimit: 'unlimited',
      rememberOnDevice: false,
    });
    check(started === true, 'startPhoneAPI connects with unlimited call budget');

    recordCouncilFeed(
      llmState,
      {
        role: 'leader',
        provider: 'openai',
        model: 'gpt-5.2',
        proposal: 'Upgrade perimeter to stone walls',
        status: 'applied',
        reason: `Stone stock supports perimeter masonry upgrade without exposing ${fakeSecret}.`,
        speech: 'Fortify the north wall with stone before winter arrives.',
        directiveSummary: 'District focus: fortified masonry',
        estTokens: 420,
      },
      [fakeSecret]
    );
    recordCouncilFeed(
      llmState,
      {
        role: 'crew',
        provider: 'openai',
        model: 'gpt-5-mini',
        proposal: 'build -> Marcus Cole',
        status: 'applied',
        reason: 'Marcus has highest construction skill and full rest.',
        speech: 'Heading to the north ridge with fresh stone blocks now.',
        estTokens: 210,
      },
      [fakeSecret]
    );

    const beforeLlm = JSON.stringify(llmState);
    const llmRes = resolveLiveAiMindResolution(llmState);
    check(beforeLlm === JSON.stringify(llmState), 'LLM-enriched stream resolution performs zero mutation');
    check(llmRes.hasLiveLlm === true, 'resolution flags hasLiveLlm === true when PhoneBrain API is active');
    check(
      llmRes.stream.thoughts.some((t) => t.brainSource === 'llm_live'),
      'LLM council decisions surface with brainSource: llm_live'
    );
    const llmVm = buildAiMindFeedViewModel(llmRes.stream, 'leader_mind');
    check(llmVm.summary.liveLlmCount >= 1, 'AiMindFeedPanel view model counts Live LLM decisions');

    const serializedOutput = JSON.stringify({ stream: llmRes.stream, digest: llmVm.digestText });
    check(!serializedOutput.includes(fakeSecret), 'API key NEVER leaks into resolved AI Mind stream or digest');

    // Verify Saved Key UI model still masks safely (Suite 184 check)
    const keyVm = buildPhoneBrainKeyStatusViewModel(fakeSecret);
    check(
      keyVm.hasSavedKey &&
        keyVm.statusBadge === 'API Key Saved · Ready' &&
        keyVm.maskedPreview === '••••4321' &&
        !keyVm.maskedPreview.includes('sk-proj'),
      'PhoneBrain Saved Key view model preserves safe masking and ready badge'
    );

    stopPhone(llmState);
    forgetStickyPhoneProfile();
    stopAutopilot(llmState);
  }

  // =========================================================================
  // 5. Sparse / Minimal Legacy Save Resilience (Zero Throws, Zero NaN)
  // =========================================================================
  {
    const sparse = {
      day: 1,
      hour: 8,
      gameTime: 0,
      colonyName: 'Outpost Zero',
      pawns: [],
      tiles: [],
      resources: {},
      alerts: [],
    } as unknown as GameState;
    const beforeSparse = JSON.stringify(sparse);
    const sparseRes = resolveLiveAiMindResolution(sparse);
    check(beforeSparse === JSON.stringify(sparse), 'sparse legacy save stays completely unmutated');
    check(
      sparseRes.stream.thoughts.length >= 1 && sparseRes.stream.dialogues.length >= 1,
      'sparse legacy save still produces valid fallback thought and dialogue'
    );
    check(!JSON.stringify(sparseRes.stream).includes('NaN'), 'sparse legacy save produces zero NaN values');
  }

  // =========================================================================
  // 6. SSR Render Smoke Tests (PhoneBrain, WatchBar, AiMindFeedPanel)
  // =========================================================================
  {
    const ssrState = makeTestColony(300306);
    activateAutopilot(ssrState);

    // 6a. PhoneBrain default tab ('ai_mind')
    const phoneMindHtml = renderToStaticMarkup(
      React.createElement(PhoneBrain, {
        s: ssrState,
        reset: () => {},
        update: () => {},
      })
    );
    check(phoneMindHtml.includes('data-testid="phone-ai"'), 'PhoneBrain SSR renders root phone-ai container');
    check(phoneMindHtml.includes('data-testid="phone-brain-tabs"'), 'PhoneBrain SSR renders top-level tabs');
    check(phoneMindHtml.includes('data-testid="phone-brain-tab-mind"'), 'PhoneBrain SSR renders Live AI Mind & Chat tab');
    check(phoneMindHtml.includes('data-testid="phone-brain-tab-setup"'), 'PhoneBrain SSR renders AI Setup & Keys tab');
    check(phoneMindHtml.includes('Live AI Mind &amp; Chat'), 'PhoneBrain SSR displays Live AI Mind & Chat label');
    check(phoneMindHtml.includes('data-testid="phone-brain-mind-view"'), 'PhoneBrain SSR opens Live AI Mind view cleanly');
    check(phoneMindHtml.includes('data-testid="phone-brain-mind-status"'), 'PhoneBrain SSR renders live status header');

    // 6b. PhoneBrain setup tab ('setup')
    const phoneSetupHtml = renderToStaticMarkup(
      React.createElement(PhoneBrain, {
        s: ssrState,
        reset: () => {},
        update: () => {},
        initialTab: 'setup',
      })
    );
    check(phoneSetupHtml.includes('data-testid="phone-brain-setup-view"'), 'PhoneBrain setup tab renders setup view');
    check(phoneSetupHtml.includes('Hybrid Council API / Bridge'), 'PhoneBrain setup tab preserves Hybrid Council card');
    check(phoneSetupHtml.includes('data-testid="phone-brain-council-voices"'), 'PhoneBrain setup tab preserves Live Council Voices');
    check(phoneSetupHtml.includes('data-testid="council-feed"'), 'PhoneBrain setup tab preserves Live Council Decisions');

    // 6c. WatchBar SSR render
    const watchHtml = renderToStaticMarkup(
      React.createElement(WatchBar, {
        state: ssrState,
        follow: 'director',
        onFollow: () => {},
        onExit: () => {},
        onOpenLiveDrama: () => {},
        onSpeed: () => {},
        onPlans: () => {},
        onBeginHandsFree: () => {},
        onTakeOver: () => {},
      })
    );
    check(watchHtml.includes('data-testid="watch-mode"'), 'WatchBar SSR renders watch-mode container');
    check(watchHtml.includes('data-testid="watch-district-pulse"'), 'WatchBar SSR renders watch-district-pulse strip');
    check(watchHtml.includes('data-testid="watchbar-ai-mind-btn"'), 'WatchBar SSR renders 1-tap watchbar-ai-mind-btn pill');
    check(watchHtml.includes('>AI Mind<'), 'WatchBar SSR renders compact AI Mind button text');
    check(!watchHtml.includes('data-testid="watchbar-ai-mind-sheet"'), 'WatchBar AI Mind overlay starts closed until tapped');
    check(watchHtml.includes('data-testid="watch-live-drama-btn"'), 'WatchBar SSR preserves watch-live-drama-btn');

    // Verify WatchBar view model & Day-1 Leader invariants remain intact
    const watchVm = buildWatchBarViewModel(ssrState);
    const villageHud = buildWatchVillageHudSummary(ssrState);
    check(watchVm.competingCalloutCount <= 1, 'WatchBar preserves single-spotlight invariant');
    check(
      formatWatchLeaderPillText(villageHud)?.includes('Elena Vance') === true,
      'WatchBar preserves Day-1 elected Leader pill formatting'
    );

    // 6d. AiMindFeedPanel SSR render fed by WatchBar's resolved stream
    let liveLlmSample = resolveLiveAiMindStream(ssrState);
    liveLlmSample = recordLiveLlmCouncilDecision(liveLlmSample, {
      day: 12,
      hour: 11.75,
      modelLabel: 'GPT-5.2',
      leaderName: 'Elena Vance',
      specialistName: 'Marcus Cole',
      specialistRole: 'Architect',
      category: 'building',
      situation: 'Wooden perimeter wall has 6 sections ready for stone masonry.',
      optionsConsidered: [
        { label: 'Upgrade north wall to stone', score: 91, chosen: true },
        { label: 'Delay masonry until next season', score: 46, rejectedReason: 'Leaves compound vulnerable to arson.' },
      ],
      decision: 'Queue north wall stone upgrade',
      actionTaken: 'Assigned Marcus Cole to cut stone blocks.',
      outcome: 'Masonry job active with 75 stone in stockpile.',
      leaderReply: 'Upgrade the north wall to stone while supplies are high.',
      specialistAck: 'On it — starting stone masonry along the north flank.',
    });
    const panelHtml = renderToStaticMarkup(
      React.createElement(AiMindFeedPanel, {
        stream: liveLlmSample,
        onClose: () => {},
      })
    );
    check(panelHtml.includes('data-testid="ai-mind-feed-panel"'), 'AiMindFeedPanel SSR renders root panel');
    check(panelHtml.includes('data-testid="ai-mind-tab-leader"'), 'AiMindFeedPanel SSR renders Leader Mind tab');
    check(panelHtml.includes('data-testid="ai-mind-tab-chat"'), 'AiMindFeedPanel SSR renders AI Chat tab');
    check(panelHtml.includes('data-testid="ai-mind-tab-actions"'), 'AiMindFeedPanel SSR renders Sim Actions tab');
    check(panelHtml.includes('data-testid="ai-mind-pause-toggle"'), 'AiMindFeedPanel SSR renders Pause Feed to Read control');
    check(panelHtml.includes('data-testid="ai-mind-decision-card"'), 'AiMindFeedPanel SSR renders live decision cards');
    check(panelHtml.includes('data-testid="ai-mind-options-list"'), 'AiMindFeedPanel SSR renders ranked options list');
    check(panelHtml.includes('data-testid="ai-mind-close-btn"'), 'AiMindFeedPanel SSR renders close button for overlay sheet');

    const visiblePanelText = stripVisibleText(panelHtml);
    check(!RAW_SNAKE_ID_RE.test(visiblePanelText), 'rendered AiMindFeedPanel text has zero raw snake_case IDs');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(visiblePanelText), 'rendered AiMindFeedPanel text is 100% English');

    stopAutopilot(ssrState);
  }

  // =========================================================================
  // 7. Static Contract Audit: Lazy-Loading, >=44px, disabled:text-slate-400,
  //    390px / 844x390 Fit, Preserved Suites 181/184/188/192/198, 100% English,
  //    and 0 Math.random()
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const watchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');
    const phoneSrc = fs.readFileSync(path.join(root, 'src', 'components', 'PhoneBrain.tsx'), 'utf8');
    const testSrc = fs.readFileSync(path.join(root, 'tests', 'wave30LiveAiMindHud.test.ts'), 'utf8');

    // Lazy-loading contract (zero entry bundle bloat)
    check(
      phoneSrc.includes("lazy(() => import('./AiMindFeedPanel'))") &&
        phoneSrc.includes('<Suspense') &&
        phoneSrc.includes('<LazyAiMindFeedPanel'),
      'PhoneBrain.tsx lazy-loads AiMindFeedPanel inside Suspense'
    );
    check(
      watchSrc.includes("lazy(() => import('./AiMindFeedPanel'))") &&
        watchSrc.includes('<Suspense') &&
        watchSrc.includes('<LazyAiMindFeedPanel'),
      'WatchBar.tsx lazy-loads AiMindFeedPanel inside Suspense'
    );
    check(
      !/^\s*import\s+[^type].*from\s+['"]\.\/AiMindFeedPanel['"]/m.test(phoneSrc) &&
        !/^\s*import\s+[^type].*from\s+['"]\.\/AiMindFeedPanel['"]/m.test(watchSrc),
      'Neither PhoneBrain.tsx nor WatchBar.tsx eagerly imports AiMindFeedPanel'
    );

    // WatchBar pulse strip & AI Mind button/sheet audit
    const pulseMatch = watchSrc.match(/data-testid="watch-district-pulse"[\s\S]*?<\/div>/);
    check(Boolean(pulseMatch), 'WatchBar.tsx renders watch-district-pulse strip');
    const pulseBlock = pulseMatch![0];
    check(
      pulseBlock.includes('data-testid="watchbar-ai-mind-btn"') &&
        pulseBlock.includes('sm:w-full') &&
        pulseBlock.includes('sm:max-w-[calc(100vw-24px)]'),
      'WatchBar watch-district-pulse includes watchbar-ai-mind-btn and preserves landscape width'
    );

    const pulseButtons = extractJsxButtonOpenTags(pulseBlock);
    check(pulseButtons.length >= 8, `WatchBar pulse strip includes AI Mind + all existing pills (${pulseButtons.length})`);
    for (let i = 0; i < pulseButtons.length; i++) {
      const btnTag = pulseButtons[i];
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(btnTag) &&
          btnTag.includes('whitespace-nowrap') &&
          btnTag.includes('shrink-0'),
        `WatchBar pulse button #${i + 1} enforces >=44px tap target, whitespace-nowrap, and shrink-0`
      );
    }

    const aiMindBtnTag = pulseButtons.find((b) => b.includes('data-testid="watchbar-ai-mind-btn"'));
    check(
      Boolean(aiMindBtnTag && aiMindBtnTag.includes('disabled:text-slate-400')),
      'watchbar-ai-mind-btn includes disabled:text-slate-400'
    );

    check(
      watchSrc.includes('data-testid="watchbar-ai-mind-sheet"') &&
        watchSrc.includes('max-w-[min(100%,520px)]') &&
        watchSrc.includes('max-h-[calc(100dvh-16px)]') &&
        watchSrc.includes('overflow-hidden'),
      'WatchBar AI Mind overlay sheet constrains width and height cleanly for 390x844 and 844x390'
    );

    // First <label> in WatchBar.tsx must remain rw-follow (Wave 11 invariant)
    const firstWatchLabel = watchSrc.match(/<label[\s\S]*?<\/label>/);
    check(
      Boolean(firstWatchLabel && firstWatchLabel[0].includes('rw-follow')),
      'WatchBar preserves rw-follow as first <label> for 390px camera control invariant'
    );

    // PhoneBrain tabs, Sticky API Key (Suite 184) & Unlimited Calls (Suite 192) audit
    check(
      phoneSrc.includes('data-testid="phone-brain-tabs"') &&
        phoneSrc.includes('data-testid="phone-brain-tab-mind"') &&
        phoneSrc.includes('data-testid="phone-brain-tab-setup"') &&
        phoneSrc.includes('grid grid-cols-2 gap-1.5 min-w-0') &&
        phoneSrc.includes('overflow-x-hidden'),
      'PhoneBrain.tsx renders 390px-safe 2-column top-level tabs with overflow-x-hidden'
    );
    check(
      phoneSrc.includes('API Key Saved · Ready') &&
        phoneSrc.includes('data-testid="saved-key-mask"') &&
        phoneSrc.includes('data-testid="api-key-filled-banner"') &&
        phoneSrc.includes('data-testid="remember-key-toggle"') &&
        phoneSrc.includes('data-testid="forget-saved-key"') &&
        phoneSrc.includes("useState(()=>savedProfile?.key??'')"),
      'PhoneBrain.tsx preserves Sticky API Key UI (Suite 184)'
    );
    check(
      phoneSrc.includes('data-testid="call-limit-controls"') &&
        phoneSrc.includes('grid grid-cols-2 sm:grid-cols-4 gap-1.5') &&
        phoneSrc.includes('Unlimited calls'),
      'PhoneBrain.tsx preserves Unlimited Calls responsive budget grid (Suite 192)'
    );

    // Audit PhoneBrain buttons: >= 44px tap target and disabled:text-slate-400 on disabled buttons
    const phoneButtons = extractJsxButtonOpenTags(phoneSrc);
    check(phoneButtons.length >= 20, `PhoneBrain.tsx interactive buttons audited (${phoneButtons.length})`);
    for (let i = 0; i < phoneButtons.length; i++) {
      const tag = phoneButtons[i];
      const hasMinHeight =
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(tag) || tag.includes('className={btn+');
      check(hasMinHeight, `PhoneBrain button #${i + 1} enforces >=44px tap height`);
      if (tag.includes('disabled=')) {
        const hasDisabledContrast =
          tag.includes('disabled:text-slate-400') || tag.includes('className={btn+');
        check(hasDisabledContrast, `PhoneBrain disabled button #${i + 1} enforces disabled:text-slate-400`);
      }
    }
    check(
      phoneSrc.includes("const btn='w-full rounded-xl min-h-11 px-2 py-2 font-bold disabled:opacity-50 disabled:text-slate-400 ';"),
      'PhoneBrain shared btn class enforces min-h-11 and disabled:text-slate-400'
    );

    // 100% English & zero non-deterministic RNG across all 3 owned files
    const forbiddenRandomRe = new RegExp('\\bMath\\.' + 'random\\s*\\(');
    for (const [label, src] of [
      ['src/components/WatchBar.tsx', watchSrc],
      ['src/components/PhoneBrain.tsx', phoneSrc],
      ['tests/wave30LiveAiMindHud.test.ts', testSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      if (label !== 'tests/wave30LiveAiMindHud.test.ts') {
        check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} remains 100% English-only`);
      }
      check(!forbiddenRandomRe.test(stripped), `${label} contains 0 non-deterministic RNG calls`);
    }
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 30 Live AI Mind HUD verified (${assertions} assertions): PhoneBrain top-level Live AI Mind & Chat tab + WatchBar 1-tap AI Mind pill & overlay sheet lazily mount AiMindFeedPanel, read liveRuntimeBridge streams or synthesize zero-mutation grounded snapshots on legacy saves, preserve Sticky API Key (Suite 184), Unlimited Calls (Suite 192), and 390x844/844x390 WatchBar invariants (>=44px, disabled:text-slate-400, 100% English, deterministic).`,
  };
}

export const runAllTests = runWave30LiveAiMindHudTests;
