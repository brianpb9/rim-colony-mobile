import fs from 'node:fs';
import path from 'node:path';
import { buildInspectorMoodAndWhySummary } from '../src/components/ColonistInspector';
import { buildWatchBarViewModel } from '../src/components/WatchBar';
import { startHandsFree, emitLiving } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState, Pawn } from '../src/game/types';

function makeWatchTestState(seed = 202618): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Lantern Watch',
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
  state.day = 3;
  state.hour = 10.5;
  state.gameTime = 300;
  state.crashPods = [];
  state.alerts = [];
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony');
  Object.assign(state.resources, {
    wood: 160,
    steel: 110,
    stone: 70,
    meal: 14,
    raw_food: 18,
    medicine: 8,
    silver: 120,
  });

  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.zone = 'none';
      tile.designation = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.fire = 0;
      tile.filth = 0;
    }
  }

  state.pawns.forEach((p, idx) => {
    Object.assign(p, {
      x: 18.5 + idx * 2,
      y: 18.5,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 85,
      rest: 85,
      joy: 80,
      social: 80,
      comfort: 80,
      mood: 76,
      targetMood: 76,
      thoughts: [],
      memories: [],
      illness: null,
      mentalBreakUntil: 0,
      path: [],
      job: { type: 'idle', label: 'Idle' },
    });
  });

  markGridDirty(state);
  return state;
}

const INDONESIAN_UI_PATTERN =
  /\b(kembali|batal|tutup|lanjutkan|pilih|suasana|alasan|kelaparan|pengaturan|koloni|warga|bahaya|tidur|makan|bangun|simpan|muat|bantuan|perintah|tidak ada)\b/i;

function assertEnglishOnly(text: string, label: string, check: (cond: unknown, msg: string) => void): void {
  check(!INDONESIAN_UI_PATTERN.test(text), `English-only UI check failed for ${label}: "${text}"`);
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < source.length) {
    const start = source.indexOf('<button', idx);
    if (start < 0) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let i = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (i < source.length) {
      const ch = source[i];
      if (quote) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'" || ch === '`') quote = ch;
        else if (ch === '{') braceDepth++;
        else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
        else if (ch === '>' && braceDepth === 0) {
          tags.push(source.slice(start, i + 1));
          i++;
          break;
        }
      }
      i++;
    }
    idx = i;
  }
  return tags;
}

export async function runWatchInspectorUiTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`watchInspectorUi failed: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Live Scene Spotlight: single cue, calm rotation, hazard preemption
  // =========================================================================
  {
    const state = makeWatchTestState(202618);
    const crew = state.pawns.filter((p) => p.faction === 'colony');
    crew[0].job = { type: 'build', label: 'Building Shelter Wall' };
    crew[1].job = { type: 'cook', label: 'Cooking Hearth Stew' };
    crew[2].job = { type: 'socialize', label: 'Chatting by the campfire' };

    const vm1 = buildWatchBarViewModel(state);
    check(vm1.spotlight !== null, 'calm camp produces a Live Scene Spotlight');
    check(vm1.competingCalloutCount === 1, 'strictly 1 active spotlight cue (zero competing callouts)');
    check(vm1.suppressedCalloutCount >= 2, 'secondary calm cues are suppressed');
    check(Boolean(vm1.spotlight!.followTarget), 'spotlight provides clickable focus target');
    check(vm1.spotlight!.severity !== 'danger', 'calm scene does not show danger severity');
    assertEnglishOnly(`${vm1.spotlight!.badge} ${vm1.spotlight!.headline} ${vm1.spotlight!.subline}`, 'calm spotlight 1', check);

    // Advance 5 seconds in calm session -> rotates to a fresh topic instead of repeating
    state.gameTime += 5;
    const vm2 = buildWatchBarViewModel(state);
    check(vm2.spotlight !== null, 'second calm tick produces a spotlight');
    check(vm2.spotlight!.id !== vm1.spotlight!.id, 'calm camp rotates spotlight topic instead of repeating');
    check(vm2.calmVarietyUsed && vm2.repeatedTopicBlocked, 'calm variety & repetition suppression flagged');
    check(vm2.competingCalloutCount === 1, 'still strictly 1 active callout on rotation');

    // Hazard (fire) immediately preempts calm spotlight
    state.tiles[12][12].fire = 0.9;
    markGridDirty(state);
    state.gameTime += 1;
    const vmFire = buildWatchBarViewModel(state);
    check(vmFire.spotlight !== null, 'fire produces spotlight');
    check(vmFire.spotlight!.severity === 'danger', 'fire hazard elevates spotlight severity to danger');
    check(
      vmFire.spotlight!.category === 'hazard' || vmFire.spotlight!.category === 'fire',
      `fire preempts calm cue (got ${vmFire.spotlight!.category})`
    );
    check(vmFire.spotlight!.followTarget === 'place:12.5,12.5', `fire spotlight targets burning tile (got ${vmFire.spotlight!.followTarget})`);
    check(vmFire.competingCalloutCount === 1, 'hazard shows strictly 1 callout');

    // Add hostile raider + empty food simultaneously -> still strictly 1 top callout, zero competing callouts
    const raider: Pawn = {
      ...structuredClone(crew[0]),
      id: 'raider_test_1',
      name: 'Ash Marauder',
      faction: 'raider',
      x: 8.5,
      y: 9.5,
      downed: false,
      dead: false,
      fleeing: false,
    };
    state.pawns.push(raider);
    state.resources.meal = 0;
    state.resources.raw_food = 0;
    const vmMultiCrisis = buildWatchBarViewModel(state);
    check(vmMultiCrisis.spotlight !== null, 'multi-crisis still selects 1 spotlight');
    check(vmMultiCrisis.competingCalloutCount === 1, 'multi-crisis enforces zero competing callouts');
    check(vmMultiCrisis.spotlight!.severity === 'danger', 'combat/fire danger preempts food shortage');
    check(vmMultiCrisis.suppressedCalloutCount >= 1, 'secondary crises are queued/suppressed');
    check(vmMultiCrisis.crisisBannerActive === true, 'crisis state detected cleanly');

    // Clear fire & raider, make colonist downed/bleeding -> medical emergency spotlight focuses patient
    state.tiles[12][12].fire = 0;
    state.pawns = state.pawns.filter((p) => p.id !== 'raider_test_1');
    state.resources.meal = 10;
    crew[0].downed = true;
    crew[0].bleeding = 1.4;
    crew[0].hp = 24;
    markGridDirty(state);
    const vmMed = buildWatchBarViewModel(state);
    check(vmMed.spotlight?.category === 'medical' && vmMed.spotlight?.severity === 'danger', 'downed bleeding colonist gets medical danger spotlight');
    check(vmMed.spotlight?.followTarget === crew[0].id, 'medical spotlight focuses patient pawn id');
  }

  // =========================================================================
  // 2. AI Council Ticker: Leader strategic choice vs Crew execution/refusal
  // =========================================================================
  {
    const state = makeWatchTestState(202619);
    const crew = state.pawns.filter((p) => p.faction === 'colony');

    // Fresh manual camp without council decisions -> ticker stays hidden
    const vmIdle = buildWatchBarViewModel(state);
    check(vmIdle.councilTicker === null, 'no council ticker on fresh manual camp with no AI decisions');

    // Case A: PhoneBrain lastDecisionTrace (applied)
    const stateWithTrace = state as GameState & {
      phoneBrain?: { lastDecisionTrace?: Record<string, unknown> };
      councilFeed?: Array<Record<string, unknown>>;
    };
    stateWithTrace.phoneBrain = {
      lastDecisionTrace: {
        mode: 'direct',
        job: 'build',
        leaderModel: 'gpt-4o-mini',
        crewModel: 'Local AI',
        accepted: true,
        actor: crew[0].name,
        actorId: crew[0].id,
        plan: 'adviser-1-1',
      },
    };
    const vmApplied = buildWatchBarViewModel(state);
    check(vmApplied.councilTicker !== null, 'PhoneBrain applied trace populates AI Council Ticker');
    check(vmApplied.councilTicker!.status === 'applied', 'applied trace marked applied');
    check(vmApplied.councilTicker!.line.includes('Leader') && vmApplied.councilTicker!.line.includes('Crew'), 'ticker distinguishes Leader vs Crew');
    check(vmApplied.councilTicker!.line.includes('Build') && vmApplied.councilTicker!.line.includes(crew[0].name), 'ticker names Leader job and Crew actor');
    check(vmApplied.councilTicker!.followTarget === crew[0].id, 'applied ticker links to actor focus');
    assertEnglishOnly(vmApplied.councilTicker!.line, 'applied council ticker', check);

    // Case B: PhoneBrain lastDecisionTrace (refused by local safety rules)
    stateWithTrace.phoneBrain = {
      lastDecisionTrace: {
        mode: 'priority',
        job: 'mine',
        leaderModel: 'claude-3-5-sonnet',
        crewModel: 'Local AI',
        accepted: false,
        blocker: 'Colony reserves dropped. Local AI kept control.',
      },
    };
    const vmRefused = buildWatchBarViewModel(state);
    check(vmRefused.councilTicker !== null, 'PhoneBrain refused trace populates AI Council Ticker');
    check(vmRefused.councilTicker!.status === 'rejected', 'refused trace marked rejected');
    check(
      vmRefused.councilTicker!.line.includes('Leader') &&
        vmRefused.councilTicker!.line.includes('Crew') &&
        vmRefused.councilTicker!.line.includes('Refused'),
      `refused ticker clearly distinguishes Leader vs Crew refusal: "${vmRefused.councilTicker!.line}"`
    );
    assertEnglishOnly(vmRefused.councilTicker!.line, 'refused council ticker', check);

    // Case C: councilFeed ring buffer (Leader + Crew entries)
    delete stateWithTrace.phoneBrain;
    stateWithTrace.councilFeed = [
      {
        id: 'cf-1',
        at: state.gameTime - 2,
        role: 'leader',
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        proposal: 'Expand rice fields',
        status: 'applied',
        reason: 'Low pantry headroom',
      },
      {
        id: 'cf-2',
        at: state.gameTime - 1,
        role: 'crew',
        provider: 'local',
        model: 'Local AI',
        proposal: 'Expand rice fields',
        status: 'rejected',
        reason: 'Rainstorm active',
        actor: crew[1].name,
        actorId: crew[1].id,
      },
    ];
    const vmFeed = buildWatchBarViewModel(state);
    check(vmFeed.councilTicker?.source === 'council_feed', 'reads councilFeed when no direct phone trace');
    check(vmFeed.councilTicker?.status === 'rejected', 'councilFeed crew refusal status preserved');
    check(
      vmFeed.councilTicker!.line.includes('Leader (gemini-2.5-flash)') &&
        vmFeed.councilTicker!.line.includes('Crew (Local AI)') &&
        vmFeed.councilTicker!.line.includes('refused'),
      `councilFeed formats Leader vs Crew cleanly: "${vmFeed.councilTicker!.line}"`
    );
    assertEnglishOnly(vmFeed.councilTicker!.line, 'councilFeed ticker', check);

    // Case D: Living/Autopilot decision + effect events
    delete stateWithTrace.councilFeed;
    startHandsFree(state);
    const decId = emitLiving(state, {
      kind: 'decision',
      actor: crew[0].id,
      plan: 'priority-1-1',
      action: 'adviser',
      choice: 'cook',
      why: 'Pantry needs cooked meals.',
      text: `${crew[0].name} will lead cooking as work opens up.`,
    });
    emitLiving(state, {
      kind: 'effect',
      actor: crew[0].id,
      decision: decId,
      plan: 'priority-1-1',
      action: 'adviser',
      after: 'Cooking Hearth Stew',
      text: `${crew[0].name} took Cooking for the crew.`,
      x: crew[0].x,
      y: crew[0].y,
    });
    const vmLiving = buildWatchBarViewModel(state);
    check(vmLiving.councilTicker?.source === 'living_decision', 'reads living autopilot decision events');
    check(vmLiving.councilTicker?.status === 'applied', 'living decision with effect marked applied');
    check(
      vmLiving.councilTicker!.line.includes('Leader: Cook') &&
        vmLiving.councilTicker!.line.includes(`Crew (${crew[0].name})`),
      `living ticker separates Leader choice and Crew execution: "${vmLiving.councilTicker!.line}"`
    );
    assertEnglishOnly(vmLiving.councilTicker!.line, 'living council ticker', check);
  }

  // =========================================================================
  // 3. ColonistInspector: explainMoodDrops (RF-216), Bonds, Scars & AI "Why?"
  // =========================================================================
  {
    const state = makeWatchTestState(202620);
    const [alice, bob, cara] = state.pawns.filter((p) => p.faction === 'colony');

    // Calm, happy colonist -> no negative mood factors
    const happySummary = buildInspectorMoodAndWhySummary(state, alice);
    check(!happySummary.mood.hasNegativeFactors, 'healthy colonist has no negative mood factors');
    check(happySummary.mood.causes.length === 0, 'zero mood-drop causes for healthy colonist');
    check(happySummary.mood.totalNegativeDelta === 0, 'zero totalNegativeDelta for healthy colonist');
    assertEnglishOnly(happySummary.mood.headline, 'happy mood headline', check);

    // Distressed colonist with multiple root causes, bonds, scars & AI decision trace
    alice.food = 12; // Starving (-18)
    alice.rest = 14; // Exhausted (-16)
    alice.mood = 26;
    alice.targetMood = 20;
    state.weather = { type: 'cold_snap', endsAt: state.gameTime + 200 };
    alice.thoughts = [
      { id: 'ate_raw', label: 'Ate raw food', moodDelta: -7, expiresAt: state.gameTime + 100 },
    ];
    alice.scars = ['Frostbite mark across knuckles'];
    if (alice.bodyParts?.left_arm) {
      alice.bodyParts.left_arm.scarred = true;
      alice.bodyParts.left_arm.injuryLabel = 'Blade slash';
    }
    alice.owedLifeTo = bob.id;
    alice.job = { type: 'build', targetX: 20, targetY: 20, label: 'Building Shelter Wall' };
    alice.lastDecisionTrace = [
      { jobType: 'build', label: 'Building Shelter Wall', score: 94, reason: 'Enclosing cold-snap shelter', chosen: true },
      { jobType: 'cook', label: 'Cooking Meal', score: 78, reason: 'Low cooked meals', chosen: false },
    ];

    state.relationships = {
      [alice.id]: {
        [bob.id]: { opinion: 68, status: 'friend', lastInteractAt: state.gameTime - 10, sharedEvents: 4 },
        [cara.id]: { opinion: -45, status: 'rival', lastInteractAt: state.gameTime - 5, sharedEvents: 2 },
      },
    };
    const stateWithLegacy = state as GameState & {
      societyLegacy16?: {
        behavioralCues: Array<{ actorId: string; targetId: string; visibleActionText: string; day: number }>;
        lifeMarks: Record<string, { portraitMarks: Array<{ id: string; kind: string; label: string; location: string; acquiredDay: number; originStory: string }> }>;
      };
    };
    stateWithLegacy.societyLegacy16 = {
      behavioralCues: [
        { actorId: alice.id, targetId: bob.id, visibleActionText: 'Shares warm rations by the hearth', day: 3 },
        { actorId: alice.id, targetId: cara.id, visibleActionText: 'Keeps distance at the dining table', day: 3 },
      ],
      lifeMarks: {
        [alice.id]: {
          portraitMarks: [
            {
              id: 'pm-1',
              kind: 'scar',
              label: 'Raider shrapnel brow scar',
              location: 'brow',
              acquiredDay: 2,
              originStory: 'Held the south barricade during raid',
            },
          ],
        },
      },
    };

    const distressed = buildInspectorMoodAndWhySummary(state, alice);
    check(distressed.mood.hasNegativeFactors, 'distressed colonist flags negative mood factors');
    check(distressed.mood.causes.length >= 5, `captures all negative causes (got ${distressed.mood.causes.length})`);
    check(distressed.mood.totalNegativeDelta <= -50, `accumulates negative mood impact (got ${distressed.mood.totalNegativeDelta})`);
    check(distressed.mood.allCausesMapped, 'every mood cause has root-cause source and recovery action');
    check(
      distressed.mood.causes[0].delta <= distressed.mood.causes[1].delta,
      'mood causes sorted from most severe drop first'
    );
    for (const c of distressed.mood.causes) {
      check(c.delta < 0 && c.impactText.startsWith('-'), `cause ${c.id} has negative impact badge`);
      check(c.sourceSummary.trim().length > 0, `cause ${c.id} has non-empty source summary`);
      check(c.recoveryAction.trim().length > 0, `cause ${c.id} has concrete recovery guidance`);
      assertEnglishOnly(`${c.label} ${c.sourceSummary} ${c.recoveryAction}`, `mood cause ${c.id}`, check);
    }

    // Bonds & observable behavioral cues
    check(distressed.bonds.length >= 2, 'surfaces observable bonds (friend + rival)');
    const bobBond = distressed.bonds.find((b) => b.otherId === bob.id);
    const caraBond = distressed.bonds.find((b) => b.otherId === cara.id);
    check(
      Boolean(bobBond && bobBond.relationLabel === 'Friend' && bobBond.cueText?.includes('warm rations')),
      'friend bond carries observable behavioral cue'
    );
    check(
      Boolean(caraBond && caraBond.relationLabel === 'Rival' && caraBond.tone === 'negative' && caraBond.cueText?.includes('Keeps distance')),
      'rival bond carries negative tone & behavioral cue'
    );

    // Scars & permanent life marks
    check(distressed.scars.length >= 2, 'surfaces both pawn scars and lifeMarks portrait scars');
    check(
      distressed.scars.some((s) => s.label.includes('Raider shrapnel brow scar') && s.detail?.includes('Day 2')),
      'lifeMark scar preserves day and origin detail'
    );
    check(
      distressed.scars.some((s) => s.label.includes('Frostbite mark')),
      'pawn.scars included in scar summary'
    );
    check(distressed.hasBondsOrScars, 'hasBondsOrScars true when bonds/scars exist');

    // AI "Why?" explanation & alternatives
    check(distressed.aiWhy.currentTask === 'Building Shelter Wall', 'AI Why surfaces live task');
    check(distressed.aiWhy.reason.includes('Enclosing cold-snap shelter'), 'AI Why surfaces matching trace reason');
    check(distressed.aiWhy.alternatives.some((a) => a.includes('Cooking Meal')), 'AI Why surfaces competing alternative');
    assertEnglishOnly(
      `${distressed.aiWhy.currentTask} ${distressed.aiWhy.reason} ${distressed.aiWhy.nextStep}`,
      'AI Why summary',
      check
    );
  }

  // =========================================================================
  // 4. Touch-Target (>= 44px), English-Only & Non-Competing Banner Static Audit
  // =========================================================================
  {
    const root = process.cwd();
    const watchBarSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');
    const watchBarCss = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.css'), 'utf8');
    const inspectorSrc = fs.readFileSync(path.join(root, 'src', 'components', 'ColonistInspector.tsx'), 'utf8');

    // WatchBar CSS & JSX touch-target audit (>= 44px)
    check(
      watchBarCss.includes('min-width:44px') && watchBarCss.includes('min-height:44px'),
      'WatchBar.css enforces >= 44px minimum touch targets on all buttons and selects'
    );
    check(
      watchBarSrc.includes('data-testid="watch-scene-spotlight"') && watchBarSrc.includes('min-h-[44px]'),
      'WatchBar Live Scene Spotlight button has >= 44px touch target'
    );
    check(
      watchBarSrc.includes('data-testid="watch-council-ticker"'),
      'WatchBar renders AI Council Ticker'
    );
    check(
      !watchBarSrc.includes('className="rw-risk"'),
      'WatchBar removed separate competing .rw-risk banner so Live Scene Spotlight never fights crisis banners'
    );

    // ColonistInspector JSX touch-target audit: every <button ...> must carry >= 44px height utility
    const buttonOpenTags = extractJsxButtonOpenTags(inspectorSrc);
    check(buttonOpenTags.length >= 12, `ColonistInspector has interactive buttons to audit (${buttonOpenTags.length})`);
    for (let i = 0; i < buttonOpenTags.length; i++) {
      const tag = buttonOpenTags[i];
      const has44px = /min-h-\[(4[4-9]|[5-9]\d)px\]|min-h-(11|12|14)\b/.test(tag);
      check(has44px, `ColonistInspector button #${i + 1} meets >= 44px min-height: ${tag.slice(0, 120)}`);
    }

    check(
      inspectorSrc.includes('data-testid="inspector-mood-drop-toggle"') &&
        inspectorSrc.includes('Why Mood Dropped'),
      'ColonistInspector includes tap-to-expand Why Mood Dropped section'
    );
    check(
      inspectorSrc.includes('data-testid="inspector-bonds-scars-toggle"'),
      'ColonistInspector includes progressive-disclosure Bonds/Scars/AI Options drawer'
    );

    // English-only audit across both component source files
    assertEnglishOnly(watchBarSrc, 'WatchBar.tsx source', check);
    assertEnglishOnly(inspectorSrc, 'ColonistInspector.tsx source', check);
  }

  return {
    assertions,
    detail:
      'WatchBar Live Scene Spotlight (RF-140/RF-204), AI Council Ticker (Leader vs Crew), ColonistInspector Why Mood Dropped (RF-216) + Bonds/Scars/AI Why, English-only & >=44px touch-target audit',
  };
}
