import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildWatchBarViewModel,
  buildWatchVillageHudSummary,
  formatWatchLeaderPillText,
  toggleWatchAutopilotGates,
} from '../src/components/WatchBar';
import { applyCivDirectives, clearAdvice, clearCouncilFeed } from '../src/game/ai/adviser';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState } from '../src/game/types';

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

function makeDay1Colony(seed = 154001): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'New Horizon',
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
  state.day = 1;
  state.hour = 9.5;
  state.gameTime = 95;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.campNews = undefined;
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony');
  state.mayorId = null;
  for (const p of state.pawns) {
    p.isMayor = false;
    p.dead = false;
    p.downed = false;
    p.awayOnExpeditionId = undefined;
    p.hp = p.maxHp;
  }
  clearAdvice(state);
  clearCouncilFeed(state);
  markGridDirty(state);
  return state;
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

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

export function runWave15LandscapeHudPolishTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`wave15LandscapeHudPolish failed: ${msg}`);
  };

  const root = resolveProjectRoot();
  const ribbonSrc = fs.readFileSync(path.join(root, 'src', 'components', 'LiveDramaRibbon.tsx'), 'utf8');
  const watchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');
  const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(root, 'src', 'index.css'), 'utf8');

  // =========================================================================
  // 1. Landscape 844x390 Short-Viewport Safe-Lane & Non-Occlusion Rules
  // =========================================================================
  {
    // LiveDramaRibbon pill must NOT carry conflicting max-w-full that overrides max-w-[344px] in Tailwind v4
    const ribbonDivMatch = ribbonSrc.match(/data-testid="live-drama-ribbon"[\s\S]*?>/);
    check(Boolean(ribbonDivMatch), 'LiveDramaRibbon renders data-testid="live-drama-ribbon" container');
    const ribbonDivTag = ribbonDivMatch![0];
    check(
      ribbonDivTag.includes('rf-live-drama-ribbon'),
      'live-drama-ribbon applies dedicated .rf-live-drama-ribbon responsive hook'
    );
    check(
      !ribbonDivTag.includes('max-w-full'),
      'live-drama-ribbon omits conflicting max-w-full so landscape width cap is never overridden'
    );
    check(
      ribbonDivTag.includes('w-[min(344px,calc(100vw-240px))]'),
      'live-drama-ribbon constrains landscape pill width to safe center lane clear of left/right rails'
    );

    // LiveDramaRibbon drawer must be inset clear of right-side map tools and capped in height in landscape
    const drawerTagMatch = ribbonSrc.match(/data-testid="live-drama-drawer"[\s\S]*?>/);
    check(Boolean(drawerTagMatch), 'LiveDramaRibbon renders data-testid="live-drama-drawer"');
    const drawerTag = drawerTagMatch![0];
    check(
      drawerTag.includes('rf-live-drama-drawer') &&
        drawerTag.includes('right-[calc(max(10px,env(safe-area-inset-right,0px),var(--rf-feedback))+54px)]') &&
        drawerTag.includes('max-h-[calc(100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)-130px)]'),
      'live-drama-drawer insets clear of right-rail map tools (Center on colony) and caps height between top bar and dock'
    );

    // index.css enforces short-landscape @media (max-height: 460px) and (orientation: landscape) safe lane + height cap
    const landscapeMediaMatch = cssSrc.match(
      /@media\s*\(max-height:\s*460px\)\s*and\s*\(orientation:\s*landscape\)\s*\{[\s\S]*?\n\}/
    );
    check(
      Boolean(landscapeMediaMatch),
      'src/index.css defines @media (max-height: 460px) and (orientation: landscape) HUD polish block'
    );
    const landscapeBlock = landscapeMediaMatch![0];
    check(
      landscapeBlock.includes('.rf-live-drama-ribbon') &&
        landscapeBlock.includes('max-height: 48px') &&
        landscapeBlock.includes('margin-inline: auto') &&
        landscapeBlock.includes('calc(100vw - 296px'),
      'short-landscape CSS constrains .rf-live-drama-ribbon horizontally inside center safe lane with 48px height cap'
    );
    check(
      landscapeBlock.includes('.rf-live-drama-drawer') &&
        landscapeBlock.includes('right: calc(max(10px, var(--sar), var(--rf-feedback)) + 54px)') &&
        landscapeBlock.includes('max-height: calc(100dvh - var(--sat) - var(--sab) - 130px)'),
      'short-landscape CSS constrains .rf-live-drama-drawer clear of right-rail Center on colony and caps height cleanly'
    );
    check(
      landscapeBlock.includes('[data-testid="watch-district-pulse"]') &&
        landscapeBlock.includes('align-self: flex-start'),
      'short-landscape CSS aligns WatchBar pulse strip cleanly clear of bottom-right WatchBar feed'
    );

    // Every <button> inside LiveDramaRibbon still enforces >= 44px touch target
    const ribbonButtons = extractJsxButtonOpenTags(ribbonSrc);
    check(ribbonButtons.length >= 6, `LiveDramaRibbon exposes interactive buttons (${ribbonButtons.length})`);
    for (let i = 0; i < ribbonButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(ribbonButtons[i]),
        `LiveDramaRibbon button #${i + 1} preserves >= 44px touch height`
      );
    }

    // planTools (Plans / Hands-free) stays cleanly single-line on the left rail
    const planToolsMatch = appSrc.match(/const planTools = freeHUD && \([\s\S]*?\);/);
    check(Boolean(planToolsMatch), 'App.tsx defines planTools left-rail controls');
    check(
      planToolsMatch![0].includes('whitespace-nowrap') && planToolsMatch![0].includes('min-h-[46px]'),
      'planTools buttons enforce whitespace-nowrap and >=44px tap height to keep left rail footprint compact'
    );
  }

  // =========================================================================
  // 2. Portrait 390x844 Colony Name Fit (Zero Aggressive Truncation for "New Horizon")
  // =========================================================================
  {
    const colonyBtnMatch = appSrc.match(/title="Open Colony Overview"[\s\S]{0,600}/);
    check(Boolean(colonyBtnMatch), 'App.tsx renders top-left Colony Overview header button');
    const colonyHeaderBlockMatch = appSrc.match(
      /\{\/\* ROW 1: UNIFIED TOP STATUS BAR \*\/\}[\s\S]*?title="Open Colony Overview"[\s\S]{0,600}/
    );
    check(Boolean(colonyHeaderBlockMatch), 'App.tsx renders Row 1 Unified Top Status Bar with colony name');
    const row1Block = colonyHeaderBlockMatch![0];

    check(
      row1Block.includes("isNarrow ? 'gap-0.5 px-1'") &&
        row1Block.includes("isNarrow ? 'gap-1 px-1 flex-1 max-w-[168px]'") &&
        row1Block.includes("isNarrow ? 'text-[13px] tracking-normal'"),
      'Row 1 portrait <420px header tightens gaps/padding and gives colony name flex-1 + max-w-[168px] + tracking-normal'
    );

    // index.css @media(max-width:419px) rules reclaim width from .rf-auto-button (94px -> 80px) in proper cascade order
    const baseAutoIdx = cssSrc.indexOf('.rf-auto-button {\n  width:94px;');
    const narrowAutoIdx = cssSrc.indexOf('@media(max-width:419px) {\n  .rf-auto-button {\n    width: 80px;');
    const extraNarrowIdx = cssSrc.indexOf('@media(max-width:360px)');
    check(
      baseAutoIdx >= 0 && narrowAutoIdx > baseAutoIdx && extraNarrowIdx > narrowAutoIdx,
      'index.css places @media(max-width:419px) .rf-auto-button (80px) after base 94px rule and before <=360px 72px rule'
    );
    check(
      cssSrc.includes('button[title="Open Colony Overview"] {\n    flex: 1 1 auto;\n    min-width: 112px;'),
      'index.css guarantees >= 112px minimum width for Colony Overview badge at 390px portrait (fits "New Horizon" cleanly)'
    );
  }

  // =========================================================================
  // 3. WatchBar Day-1 Elected Leader Clarity & Zero Wave 13 Regressions
  // =========================================================================
  {
    const state = makeDay1Colony(154001);
    const [leader, second] = state.pawns;
    leader.name = 'Halen Morrow';
    second.name = 'Sora Patel';

    // Fresh Day-1 colony before election: electedLeader is null, activeDecree is null
    const preElection = buildWatchVillageHudSummary(state);
    check(preElection.electedLeader === null, 'pre-election Day-1 colony reports electedLeader === null');
    check(preElection.activeDecree === null, 'pre-election Day-1 colony reports activeDecree === null');
    check(formatWatchLeaderPillText(preElection) === null, 'formatWatchLeaderPillText returns null with no leader or decree');

    // Day-1 elected Leader via state.mayorId BEFORE any council speech or decree exists
    state.mayorId = leader.id;
    leader.isMayor = true;
    const day1LeaderHud = buildWatchVillageHudSummary(state);
    check(
      day1LeaderHud.electedLeader !== null &&
        day1LeaderHud.electedLeader.id === leader.id &&
        day1LeaderHud.electedLeader.name === 'Halen Morrow' &&
        day1LeaderHud.electedLeader.atCamp === true,
      'buildWatchVillageHudSummary surfaces elected Day-1 Leader cleanly before first council speech'
    );
    check(
      day1LeaderHud.activeDecree === null,
      'activeDecree remains null before first council speech (preserving Wave 13 contract)'
    );
    check(
      formatWatchLeaderPillText(day1LeaderHud) === 'Leader: Halen Morrow',
      `Day-1 WatchBar pill formats cleanly as "Leader: Halen Morrow" (got "${formatWatchLeaderPillText(day1LeaderHud)}")`
    );

    // Once a Leader decree arrives, pill surfaces both Leader name and decree snippet
    check(activateAutopilot(state) === true, 'Autopilot activated cleanly on Day 1');
    const decreeRes = applyCivDirectives(state, {
      district_focus: 'tavern',
      leader_speech: 'Keep the hearth bright tonight!',
    });
    check(decreeRes.ok, 'applyCivDirectives succeeds for elected Day-1 Leader');
    const withDecreeHud = buildWatchVillageHudSummary(state);
    check(
      withDecreeHud.electedLeader?.name === 'Halen Morrow' &&
        withDecreeHud.activeDecree?.text === 'Keep the hearth bright tonight!' &&
        formatWatchLeaderPillText(withDecreeHud) === 'Leader: Halen Morrow · Keep the hearth bright tonight!',
      'WatchBar pill combines elected Leader name + latest decree snippet cleanly once a decree exists'
    );

    // Wave 13 gate toggle and single-spotlight invariant remain intact
    check(toggleWatchAutopilotGates(state) === true && state.autopilot?.invite === true, 'toggleWatchAutopilotGates opens gates cleanly');
    check(toggleWatchAutopilotGates(state) === false && state.autopilot?.invite === false, 'toggleWatchAutopilotGates closes gates cleanly');
    const vm = buildWatchBarViewModel(state);
    check(vm.competingCalloutCount <= 1, 'WatchBar preserves single-spotlight invariant (competingCalloutCount <= 1)');

    // Decree-only fallback when no elected Leader is set
    state.mayorId = null;
    leader.isMayor = false;
    const decreeOnlyHud = buildWatchVillageHudSummary(state);
    check(
      decreeOnlyHud.electedLeader === null &&
        formatWatchLeaderPillText(decreeOnlyHud) === 'Leader Decree · Keep the hearth bright tonight!',
      'formatWatchLeaderPillText falls back cleanly to "Leader Decree · ..." when no mayor is elected'
    );

    // Fallback via isMayor flag + off-camp expedition awareness
    second.isMayor = true;
    second.awayOnExpeditionId = 'exp-1';
    const awayLeaderHud = buildWatchVillageHudSummary(state);
    check(
      awayLeaderHud.electedLeader?.id === second.id &&
        awayLeaderHud.electedLeader.name === 'Sora Patel' &&
        awayLeaderHud.electedLeader.atCamp === false,
      'elected Leader detected via isMayor flag and accurately marks atCamp=false while away'
    );

    // Dead leader is never surfaced as active elected Leader
    second.dead = true;
    const deadLeaderHud = buildWatchVillageHudSummary(state);
    check(deadLeaderHud.electedLeader === null, 'dead mayor is excluded from electedLeader');

    // Secret/API key sanitization guard on Leader name
    leader.isMayor = true;
    state.mayorId = leader.id;
    leader.name = 'Halen sk-proj-wave15SecretKey1234567890';
    const sanitizedHud = buildWatchVillageHudSummary(state);
    check(
      Boolean(sanitizedHud.electedLeader) &&
        !sanitizedHud.electedLeader!.name.includes('sk-proj-wave15SecretKey1234567890'),
      'buildWatchVillageHudSummary redacts leaked API keys from Leader display name'
    );

    stopAutopilot(state);

    // WatchBar pulse strip static checks: >=44px tap height, nowrap, truncation <= 170px, Leader Decree preserved
    const pulseMatch = watchSrc.match(/data-testid="watch-district-pulse"[\s\S]*?<\/div>/);
    check(Boolean(pulseMatch), 'WatchBar renders watch-district-pulse strip');
    const pulseBlock = pulseMatch![0];
    check(
      pulseBlock.includes('data-testid="watch-leader-decree-pill"') &&
        pulseBlock.includes('max-w-[170px] truncate') &&
        pulseBlock.includes('Leader Decree') &&
        pulseBlock.includes('{leaderPillText}'),
      'WatchBar renders compact watch-leader-decree-pill with max-w-[170px] truncate for Day-1 Leader and decrees'
    );
    const pulseButtons = extractJsxButtonOpenTags(pulseBlock);
    check(pulseButtons.length >= 6, `WatchBar pulse strip buttons audited (${pulseButtons.length})`);
    for (let i = 0; i < pulseButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(pulseButtons[i]) &&
          pulseButtons[i].includes('whitespace-nowrap') &&
          pulseButtons[i].includes('shrink-0'),
        `WatchBar pulse pill #${i + 1} enforces >=44px tap height, whitespace-nowrap, and shrink-0`
      );
    }
  }

  // =========================================================================
  // 4. 100% English UI & Entry Bundle Budget Guard (<= 280 kB / <= 285 kB)
  // =========================================================================
  {
    for (const [label, src] of [
      ['src/components/LiveDramaRibbon.tsx', ribbonSrc],
      ['src/components/WatchBar.tsx', watchSrc],
      ['src/App.tsx', appSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `100% English UI check passes for ${label}`);
    }

    const assetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entryChunk = fs.readdirSync(assetsDir).find((f) => /^index-[^.]+\.js$/.test(f));
      check(Boolean(entryChunk), 'dist/assets emits index-*.js entry bundle');
      if (entryChunk) {
        const kb = fs.statSync(path.join(assetsDir, entryChunk)).size / 1024;
        check(kb <= 280, `Entry JS bundle ${entryChunk} (${kb.toFixed(2)} kB) stays <= 280 kB (and <= 285 kB)`);
      }
    }
  }

  return {
    assertions,
    detail:
      'Wave 15 Landscape HUD Polish verified: 844x390 LiveDramaRibbon safe center lane & non-occluding height cap (zero max-w-full override), 390x844 portrait colony name fit for New Horizon, WatchBar Day-1 elected Leader pill (Leader: <Name> & decree snippet), >=44px tap targets, English-only & <=280 kB entry JS',
  };
}

export const runAllTests = runWave15LandscapeHudPolishTests;
