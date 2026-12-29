import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  LiveDramaRibbon,
  buildLiveDramaEntries,
  buildWave47StorytellerRibbonViewModel,
  executeWave47StorytellerChoiceAction,
} from '../src/components/LiveDramaRibbon';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  LIVE_STORYTELLER_START_DAY,
  getLiveAiMindStream,
  getLiveDynamicStorytellerSnapshot,
  resolveLiveStorytellerChoice,
  stepLiveDynamicStorytellerDaily,
  stepLiveRuntimeBridge,
  triggerLiveRaidAlienSalvageDiscovery,
  triggerLiveStorytellerEvent,
  type CompactLiveDynamicStorytellerSave,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import { SURPRISE_EVENT_ARCHETYPE_IDS } from '../src/game/systems/dynamicStoryteller';
import type { GameState, Structure, StructureType } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:alien_crash_rumor|noble_court_duel|child_prodigy_spark|midnight_smuggler_barge|harvest_miracle_festival|sudden_crop_blight|forbidden_romance_elopement|wandering_master_artisan|machine_cult_revival|meteorite_ore_fall|rival_envoy_ultimatum|tavern_brawl_legend|orphan_refugee_knock|dispatch_scouts|verify_via_traders|dismiss_rumor|mark_alien_crash_faction|norland_chronicle|dynamic_storyteller_director)\b/;

function ensureTestLocalStorage(): () => void {
  const g = globalThis as unknown as { localStorage?: Storage };
  if (g.localStorage) return () => {};
  const map = new Map<string, string>();
  g.localStorage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
  return () => {
    delete g.localStorage;
  };
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let cursor = 0;
  while (cursor < source.length) {
    const start = source.indexOf('<button', cursor);
    if (start === -1) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      cursor = start + 7;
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
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth += 1;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, i + 1));
        i += 1;
        break;
      }
      i += 1;
    }
    cursor = i;
  }
  return tags;
}

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.fire = 0;
      t.filth = 0;
    }
  }
}

function buildBoxRoom(
  s: GameState,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor'
): void {
  const doorDx = Math.floor((w - 1) / 2);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const t = s.tiles[y + dy][x + dx];
      if (edge) {
        const type: Structure['type'] = dy === h - 1 && dx === doorDx ? 'door' : wall;
        const hp = STRUCTURES[type].maxHp;
        t.structure = { type, hp, maxHp: hp };
      } else {
        t.terrain = floor;
      }
    }
  }
}

function placeBuilt(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
}

function makeWave47Colony(
  seed = 470201,
  day = 5,
  opts?: {
    autopilot?: boolean;
    directorId?: 'vera' | 'kestrel' | 'zero_signal';
    crewOverride?: ReturnType<typeof generateStartingCrew>;
  }
): GameState {
  const s = runWithClock({ rng: seed, sequence: 47000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave47Storyteller-${seed}`,
      'temperate',
      'summer',
      'crashlanded',
      opts?.crewOverride
        ? structuredClone(opts.crewOverride)
        : generateStartingCrew('crashlanded', false),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  );
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  clearArea(s, cx - 16, cy - 16, cx + 16, cy + 16);
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.groundItems = [];
  s.crashPods = [];
  s.projectiles = [];
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.pendingEvent = null;
  s.nextEventAt = 1e9;
  s.day = day;
  s.hour = 10;
  s.season = 'summer';
  s.directorId = opts?.directorId ?? 'vera';
  s.gameTime = day * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
  s.speed = 1;
  s.weather = { type: 'clear', endsAt: 1e9 };

  while (s.pawns.length < 5) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `w47-pawn-${idx}`,
      name: `Settler ${idx}`,
      thoughts: [],
      memories: [],
      skills: { ...base.skills, construction: 9, intellectual: 10 },
      roles: { ...base.roles, builder: true, hauler: true, researcher: true },
    });
  }
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 90;
    p.rest = 90;
    p.mood = 72;
    p.targetMood = 72;
    p.mentalBreakUntil = 0;
    p.x = cx - 2 + i;
    p.y = cy + 2;
  }

  buildBoxRoom(s, cx - 7, cy - 5, 5, 4, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy - 4, 'bed');
  placeBuilt(s, cx - 5, cy - 4, 'bed');
  placeBuilt(s, cx - 4, cy - 4, 'bed');
  placeBuilt(s, cx - 6, cy - 3, 'bed');
  placeBuilt(s, cx - 4, cy - 3, 'bed');

  buildBoxRoom(s, cx + 1, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx + 2, cy - 4, 'research_bench');
  placeBuilt(s, cx + 3, cy - 4, 'forge');
  placeBuilt(s, cx + 4, cy - 4, 'tavern_bar');

  s.resources.wood = 420;
  s.resources.stone = 340;
  s.resources.steel = 420;
  s.resources.component = 24;
  s.resources.meal = 90;
  s.resources.raw_food = 60;
  s.resources.medicine = 18;
  s.resources.silver = 950;
  s.resources.chemfuel = 60;

  if (opts?.autopilot) {
    startHandsFree(s);
    setPolicy(s, { mode: 'delegate', radius: 24, reserve: 30, woodTarget: 120 });
    activateAutopilot(s);
    if (s.autonomy) s.autonomy.nextCheck = 1e9;
  } else {
    endHandsFree(s);
    stopAutopilot(s);
  }
  markGridDirty(s);
  return s;
}

export function runWave47LiveStorytellerBridgeUiTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: boolean, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 47 Live Storyteller Bridge + UI FAIL: ${msg}`);
    }
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  try {
    // ------------------------------------------------------------------------
    // 1. Strict Day 1-3 Untouched & Pure Zero-Mutation Read-Only Snapshots
    // ------------------------------------------------------------------------
    check(
      LIVE_STORYTELLER_START_DAY === 4,
      `LIVE_STORYTELLER_START_DAY must be literal 4 (got ${LIVE_STORYTELLER_START_DAY})`
    );
    check(
      SURPRISE_EVENT_ARCHETYPE_IDS.length === 13,
      `Dynamic storyteller catalog must expose all 13 archetypes (got ${SURPRISE_EVENT_ARCHETYPE_IDS.length})`
    );

    for (const earlyDay of [1, 2, 3]) {
      const early = makeWave47Colony(470000 + earlyDay, earlyDay, { autopilot: false });
      const keysBefore = Object.keys(early).sort().join(',');
      const silverBefore = early.resources.silver;
      const mealBefore = early.resources.meal;

      const snapBefore = getLiveDynamicStorytellerSnapshot(early);
      const vmBefore = buildWave47StorytellerRibbonViewModel(early);
      check(
        !snapBefore.initialized &&
          !snapBefore.unlocked &&
          snapBefore.unlockDay === 4 &&
          snapBefore.saveBytes === 0 &&
          snapBefore.activeEvent === null &&
          !vmBefore.available &&
          vmBefore.mode === 'none' &&
          vmBefore.pendingEvent === null,
        `Day ${earlyDay} pure snapshots must report uninitialized/locked with 0 bytes and mode=none`
      );
      check(
        Object.keys(early).sort().join(',') === keysBefore &&
          !(early as unknown as { livingExpansion?: { storyteller?: unknown } }).livingExpansion
            ?.storyteller &&
          !(early as unknown as { wave47Storyteller?: unknown }).wave47Storyteller,
        `Day ${earlyDay} read-only snapshots must never mutate GameState`
      );

      stepLiveRuntimeBridge(early, 1 / 30);
      const dailyEarly = stepLiveDynamicStorytellerDaily(early);
      const triggerEarly = triggerLiveStorytellerEvent(early, 'alien_crash_rumor');
      const resolveEarly = resolveLiveStorytellerChoice(early, 'dispatch_scouts');
      check(
        dailyEarly === null &&
          triggerEarly === null &&
          !resolveEarly.ok &&
          early.resources.silver === silverBefore &&
          early.resources.meal === mealBefore &&
          !(early as unknown as { livingExpansion?: { storyteller?: unknown } }).livingExpansion
            ?.storyteller &&
          !(early as unknown as { wave47Storyteller?: unknown }).wave47Storyteller,
        `Day ${earlyDay} bridge & actions must leave Dynamic Storyteller 100% untouched`
      );
    }

    // ------------------------------------------------------------------------
    // 2. Day 4+ Live Manual Stepping, Shortfall Guard & Real Choice Outcomes
    // ------------------------------------------------------------------------
    const manualCol = makeWave47Colony(470004, 4, { autopilot: false, directorId: 'vera' });
    let firstPendingTitle = '';
    for (let d = 4; d <= 9; d++) {
      manualCol.day = d;
      manualCol.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(manualCol, 1 / 30);
      const snap = getLiveDynamicStorytellerSnapshot(manualCol);
      if (snap.activeEvent) {
        firstPendingTitle = snap.activeEvent.title;
        break;
      }
    }
    const snapManualPending = getLiveDynamicStorytellerSnapshot(manualCol);
    check(
      snapManualPending.initialized &&
        snapManualPending.unlocked &&
        Boolean(snapManualPending.activeEvent) &&
        snapManualPending.activeChoices.length === 3 &&
        firstPendingTitle.length > 0,
      `Day 4+ manual stepping must trigger a pending Surprise Event with 3 choices (got title="${firstPendingTitle}")`
    );

    // Zero freebies shortfall test on broke colony
    const brokeManual = makeWave47Colony(470005, 5, { autopilot: false });
    const triggeredRumor = triggerLiveStorytellerEvent(brokeManual, 'alien_crash_rumor');
    check(
      Boolean(triggeredRumor && triggeredRumor.archetypeId === 'alien_crash_rumor'),
      'triggerLiveStorytellerEvent must stage alien_crash_rumor cleanly on Day >= 4'
    );
    brokeManual.resources.silver = 10;
    brokeManual.resources.meal = 2;
    brokeManual.resources.raw_food = 0;
    const brokeRes = resolveLiveStorytellerChoice(brokeManual, 'dispatch_scouts');
    check(
      !brokeRes.ok &&
        brokeRes.shortfall.length >= 2 &&
        brokeManual.resources.silver === 10 &&
        brokeManual.resources.meal === 2 &&
        getLiveDynamicStorytellerSnapshot(brokeManual).activeEvent !== null,
      'Zero freebies: broke colony must reject paid storyteller choice with 0 deduction and keep event pending'
    );

    // Funded manual resolution applies real resource/morale/standing outcomes + plain-English Chronicle & AI Mind
    const fundedManual = makeWave47Colony(470006, 6, { autopilot: false });
    triggerLiveStorytellerEvent(fundedManual, 'harvest_miracle_festival');
    const woodPre = fundedManual.resources.wood;
    const mealPre = fundedManual.resources.meal;
    const moodPre = fundedManual.pawns[0].mood;
    const festRes = resolveLiveStorytellerChoice(fundedManual, 'throw_grand_festival');
    const snapAfterFest = getLiveDynamicStorytellerSnapshot(fundedManual);
    check(
      festRes.ok &&
        fundedManual.resources.wood === woodPre - 20 &&
        fundedManual.resources.meal === mealPre - 18 &&
        fundedManual.pawns[0].mood > moodPre &&
        snapAfterFest.activeEvent === null &&
        snapAfterFest.eventsResolved === 1 &&
        snapAfterFest.activeModifiers.length === 1 &&
        snapAfterFest.chronicle.length === 1,
      `resolveLiveStorytellerChoice must deduct exact wood/meal, raise colonist mood, record modifier & chronicle (${festRes.reason})`
    );

    const manualNews = (fundedManual.campNews?.entries ?? []).filter((e) =>
      e.title.includes('Surprise Event')
    );
    const manualMind = getLiveAiMindStream(fundedManual).thoughts.filter(
      (t) => t.actorId === 'dynamic_storyteller_director'
    );
    check(
      manualNews.length >= 1 &&
        manualMind.length >= 1 &&
        manualNews.every((e) => !FORBIDDEN_RAW_SNAKE_IDS.test(e.title) && !e.title.includes('_') && !e.text.includes('_')),
      'Manual storyteller resolution must emit plain-English Chronicle & AI Mind entries with 0 snake_case leaks'
    );

    // ------------------------------------------------------------------------
    // 3. Autopilot Hands-Free Auto-Resolution (ZERO Nagging Popups & Non-Repetition)
    // ------------------------------------------------------------------------
    const autoCol = makeWave47Colony(470010, 4, { autopilot: true, directorId: 'kestrel' });
    const resolvedTitles = new Set<string>();
    let everSawPendingInAutopilot = false;
    for (let d = 4; d <= 26; d++) {
      autoCol.day = d;
      autoCol.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(autoCol, 1 / 30);
      const sNow = getLiveDynamicStorytellerSnapshot(autoCol);
      if (sNow.activeEvent !== null) {
        everSawPendingInAutopilot = true;
      }
      for (const entry of sNow.chronicle) {
        resolvedTitles.add(entry.title);
      }
    }
    const autoSnapFinal = getLiveDynamicStorytellerSnapshot(autoCol);
    const autoVmFinal = buildWave47StorytellerRibbonViewModel(autoCol);
    check(
      !everSawPendingInAutopilot &&
        autoSnapFinal.activeEvent === null &&
        autoSnapFinal.eventsResolved >= 3 &&
        resolvedTitles.size >= 3 &&
        autoSnapFinal.persona === 'norland_chronicle',
      `Autopilot Day 4->26 must auto-resolve >=3 non-repetitive surprise events with ZERO pending popups (resolved=${autoSnapFinal.eventsResolved}, unique=${resolvedTitles.size})`
    );
    check(
      autoVmFinal.available &&
        autoVmFinal.autopilotActive &&
        autoVmFinal.mode === 'resolved_headline' &&
        autoVmFinal.pendingEvent === null &&
        Boolean(autoVmFinal.latestResolved && autoVmFinal.tickerHeadline),
      'In Autopilot mode, LiveDramaRibbon ViewModel must show resolved_headline and NEVER a pending popup banner'
    );

    // Same-day Autopilot takeover cleanly clears an already pending manual event
    const takeoverCol = makeWave47Colony(470011, 8, { autopilot: false });
    triggerLiveStorytellerEvent(takeoverCol, 'tavern_brawl_legend');
    check(
      getLiveDynamicStorytellerSnapshot(takeoverCol).activeEvent !== null,
      'Manual colony starts with pending Tavern Brawl Legend before Autopilot takeover'
    );
    startHandsFree(takeoverCol);
    activateAutopilot(takeoverCol);
    const takeoverStep = stepLiveDynamicStorytellerDaily(takeoverCol);
    check(
      Boolean(takeoverStep && takeoverStep.autoResolved) &&
        getLiveDynamicStorytellerSnapshot(takeoverCol).activeEvent === null &&
        getLiveDynamicStorytellerSnapshot(takeoverCol).eventsResolved === 1,
      'Enabling Autopilot on the same day must immediately auto-resolve a pending surprise event cleanly'
    );
    stopAutopilot(takeoverCol);
    stopAutopilot(autoCol);

    // ------------------------------------------------------------------------
    // 4. Cross-Hook: alien_crash_rumor -> triggerLiveRaidAlienSalvageDiscovery
    // ------------------------------------------------------------------------
    const rumorCol = makeWave47Colony(470020, 12, { autopilot: false });
    const rumorEv = triggerLiveStorytellerEvent(rumorCol, 'alien_crash_rumor');
    check(Boolean(rumorEv), 'alien_crash_rumor triggered cleanly on Day 12');
    const scoutRes = resolveLiveStorytellerChoice(rumorCol, 'dispatch_scouts');
    const rumorSnap = getLiveDynamicStorytellerSnapshot(rumorCol);
    check(
      scoutRes.ok &&
        rumorSnap.alienCrashRumorFactions.length === 1 &&
        rumorSnap.modifiers.raidDiscoveryChanceBonus >= 0.25,
      'Resolving alien_crash_rumor via Dispatch Long-Range Scouts must activate alienCrashRumorFactions (+0.25 bonus)'
    );

    const targetFaction = rumorSnap.alienCrashRumorFactions[0].factionName;
    let baselineHits = 0;
    let boostedHits = 0;
    let flippedMissToHit = false;
    let sawRumorChronicleNote = false;

    for (let raidIdx = 0; raidIdx < 20; raidIdx++) {
      const noRumorRaidCol = makeWave47Colony(470099, 12, { autopilot: false });
      const withRumorRaidCol = makeWave47Colony(470099, 12, { autopilot: false });
      triggerLiveStorytellerEvent(withRumorRaidCol, 'alien_crash_rumor');
      resolveLiveStorytellerChoice(withRumorRaidCol, 'dispatch_scouts');

      const rBase = triggerLiveRaidAlienSalvageDiscovery(noRumorRaidCol, {
        raidSucceeded: true,
        sourceFactionName: targetFaction,
        rivalTechTier: 'primitive',
        raidPowerScore: 110,
        raidIndex: raidIdx,
      });
      const rBoost = triggerLiveRaidAlienSalvageDiscovery(withRumorRaidCol, {
        raidSucceeded: true,
        sourceFactionName: targetFaction,
        rivalTechTier: 'primitive',
        raidPowerScore: 110,
        raidIndex: raidIdx,
      });

      if (rBase.discovered) baselineHits += 1;
      if (rBoost.discovered) boostedHits += 1;
      if (!rBase.discovered && rBoost.discovered && rBoost.alienCrashRumorBoostApplied) {
        flippedMissToHit = true;
      }
      if (
        rBoost.discovered &&
        (withRumorRaidCol.campNews?.entries ?? []).some((e) =>
          e.text.includes('Alien Crash Rumor')
        )
      ) {
        sawRumorChronicleNote = true;
      }
      check(
        rBase.alienCrashRumorBoostApplied === false &&
          rBoost.alienCrashRumorBoostApplied === true &&
          (rBoost.rumorDiscoveryBonus ?? 0) >= 0.25,
        `Raid #${raidIdx}: alien_crash_rumor cross-hook must flag boost only when rumor is active`
      );
    }
    check(
      flippedMissToHit && boostedHits > baselineHits && sawRumorChronicleNote,
      `alien_crash_rumor world flag must genuinely boost Offensive Raid Alien Salvage discovery (baseline=${baselineHits}/20, boosted=${boostedHits}/20, flipped=${flippedMissToHit})`
    );

    // ------------------------------------------------------------------------
    // 5. LiveDramaRibbon ViewModel, 1-Tap Manual Action & SSR (390x844 & 844x390)
    // ------------------------------------------------------------------------
    const uiCol = makeWave47Colony(470030, 7, { autopilot: false });
    triggerLiveStorytellerEvent(uiCol, 'alien_crash_rumor');
    // Set silver=30 so Verify Through Caravan Traders (25 Silver) is affordable while Dispatch Scouts (45 Silver) is disabled
    uiCol.resources.silver = 30;
    uiCol.resources.meal = 20;

    const uiKeysBefore = Object.keys(uiCol).sort().join(',');
    const uiVmPending = buildWave47StorytellerRibbonViewModel(uiCol);
    check(
      Object.keys(uiCol).sort().join(',') === uiKeysBefore &&
        uiVmPending.available &&
        uiVmPending.mode === 'pending_banner' &&
        uiVmPending.pendingEvent !== null &&
        uiVmPending.pendingEvent.title === 'Alien Crash Rumor' &&
        uiVmPending.pendingEvent.choices.length === 3 &&
        uiVmPending.pendingEvent.choices[0].affordable === false &&
        Boolean(uiVmPending.pendingEvent.choices[0].shortfallText) &&
        uiVmPending.pendingEvent.choices[1].affordable === true &&
        uiVmPending.pendingEvent.choices[2].affordable === true,
      'buildWave47StorytellerRibbonViewModel must accurately compute affordability & shortfall chips with zero mutation'
    );

    // Verify drama feed surfaces Surprise Event entry
    const dramaEntries = buildLiveDramaEntries(uiCol);
    check(
      dramaEntries.some(
        (e) =>
          e.source === 'dynamic_storyteller' &&
          e.headline.includes('Alien Crash Rumor') &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(e.headline)
      ),
      'buildLiveDramaEntries must surface active Surprise Event in Drama channel with 0 snake_case'
    );

    // SSR: Portrait 390x844 (collapsed pill + safe-lane pending banner)
    const portraitHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: uiCol,
        drawerOpen: false,
        onDrawerOpenChange: () => {},
        showPill: true,
        compact: true,
        isLandscape: false,
        avoidMinimap: true,
      })
    );
    const portraitVisibleText = stripTags(portraitHtml);
    check(
      portraitHtml.includes('data-testid="wave47-storyteller-banner"') &&
        portraitHtml.includes('data-portrait-clearance="minimap-safe"') &&
        portraitHtml.includes('data-testid="wave47-storyteller-choice-dispatch-scouts"') &&
        portraitHtml.includes('data-testid="wave47-storyteller-choice-verify-via-traders"') &&
        portraitHtml.includes('disabled=""') &&
        portraitHtml.includes('min-h-[44px]') &&
        portraitHtml.includes('disabled:text-slate-400') &&
        portraitVisibleText.includes('Alien Crash Rumor') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(portraitVisibleText) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(portraitVisibleText),
      'Portrait 390x844 SSR must render minimap-safe Surprise Event banner with 44px 1-tap choice chips, disabled contrast, 100% English & 0 snake_case'
    );

    // SSR: Landscape 844x390 (right-lane clearance)
    const landscapeHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: uiCol,
        drawerOpen: false,
        onDrawerOpenChange: () => {},
        showPill: true,
        compact: false,
        isLandscape: true,
        avoidMinimap: false,
      })
    );
    check(
      landscapeHtml.includes('data-testid="wave47-storyteller-banner"') &&
        landscapeHtml.includes('data-testid="live-drama-ribbon"') &&
        landscapeHtml.includes('data-landscape-clearance="right-lane"') &&
        landscapeHtml.includes('min(328px, calc(100vw - 320px))'),
      'Landscape 844x390 SSR must maintain right-lane clearance for both Surprise Event banner and Live Drama Ribbon'
    );

    // SSR: Expanded Drawer renders banner cleanly inside drawer without duplicate
    const drawerPendingHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: uiCol,
        drawerOpen: true,
        onDrawerOpenChange: () => {},
        showPill: true,
        isLandscape: false,
      })
    );
    const bannerCountInDrawer = (drawerPendingHtml.match(/data-testid="wave47-storyteller-banner"/g) ?? [])
      .length;
    check(
      bannerCountInDrawer === 1 && drawerPendingHtml.includes('data-testid="live-drama-drawer"'),
      `Expanded drawer must render exactly 1 Surprise Event banner (got ${bannerCountInDrawer})`
    );

    // UI 1-tap manual action rejects unaffordable choice & executes affordable paid choice atomically
    const uiFail = executeWave47StorytellerChoiceAction(uiCol, 'dispatch_scouts');
    check(
      !uiFail.ok && uiCol.resources.silver === 30,
      'executeWave47StorytellerChoiceAction must reject unaffordable choice with 0 deduction'
    );
    const uiOk = executeWave47StorytellerChoiceAction(uiCol, 'verify_via_traders');
    const uiVmResolved = buildWave47StorytellerRibbonViewModel(uiCol);
    check(
      uiOk.ok &&
        uiCol.resources.silver === 5 &&
        uiVmResolved.mode === 'resolved_headline' &&
        uiVmResolved.pendingEvent === null &&
        Boolean(uiVmResolved.latestResolved?.title === 'Alien Crash Rumor'),
      'executeWave47StorytellerChoiceAction must deduct exact silver and transition ribbon ViewModel to resolved_headline'
    );

    // SSR after resolution: ZERO pending banner, resolved headline in ticker & drawer
    const resolvedPillHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: uiCol,
        drawerOpen: false,
        onDrawerOpenChange: () => {},
        showPill: true,
        isLandscape: false,
      })
    );
    const resolvedDrawerHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: uiCol,
        drawerOpen: true,
        onDrawerOpenChange: () => {},
        showPill: true,
        isLandscape: false,
      })
    );
    check(
      !resolvedPillHtml.includes('data-testid="wave47-storyteller-banner"') &&
        resolvedPillHtml.includes('Alien Crash Rumor') &&
        resolvedDrawerHtml.includes('data-testid="wave47-storyteller-resolved"') &&
        !resolvedDrawerHtml.includes('data-testid="wave47-storyteller-banner"'),
      'Resolved Surprise Event must show headline in ticker & drawer with ZERO pending choice banner'
    );

    // ------------------------------------------------------------------------
    // 6. Compact Save (< 1.2 KB), Storage Deduplication, Day-61 Save (< 116 KB) & Reload
    // ------------------------------------------------------------------------
    const day61 = makeWave47Colony(470061, 61, { autopilot: true });
    for (let d = 61; d <= 68; d++) {
      day61.day = d;
      day61.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(day61, 1 / 30);
    }
    const d61SnapBefore = getLiveDynamicStorytellerSnapshot(day61);
    check(
      d61SnapBefore.initialized &&
        d61SnapBefore.saveBytes > 0 &&
        d61SnapBefore.saveBytes < 1200,
      `Day-61 storyteller compact payload must stay strictly < 1.2 KB (got ${d61SnapBefore.saveBytes}B)`
    );

    const saveRes = saveGame(day61);
    check(saveRes.ok, `Day-61 saveGame must succeed (${saveRes.error ?? ''})`);
    createdSlotIds.push(day61.colonyId);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      saveKb > 1 && saveKb < 116,
      `Full Day-61 Autopilot save with Dynamic Storyteller must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    const rawSaved = globalThis.localStorage.getItem(`rimfront_colony_v3_${day61.colonyId}`) ?? '';
    check(
      rawSaved.includes('"storyteller"') && !rawSaved.includes('"wave47Storyteller"'),
      'storage.ts compactRuntimeBridgeMetadata must preserve livingExpansion.storyteller and deduplicate wave47Storyteller'
    );

    const loaded = loadSaveSlot(day61.colonyId);
    check(loaded !== null, 'Day-61 save must load cleanly');
    const reloadedSnap = getLiveDynamicStorytellerSnapshot(loaded!);
    check(
      reloadedSnap.initialized &&
        reloadedSnap.eventsResolved === d61SnapBefore.eventsResolved &&
        reloadedSnap.colonyTension === d61SnapBefore.colonyTension &&
        reloadedSnap.chronicle.length === d61SnapBefore.chronicle.length,
      'Save/load round-trip must losslessly preserve Dynamic Storyteller state'
    );
    stopAutopilot(day61);

    // ------------------------------------------------------------------------
    // 7. 30Hz === 60Hz Deterministic Parity
    // ------------------------------------------------------------------------
    const crewTemplate = generateStartingCrew('crashlanded', false);
    const runParity = (hz: 30 | 60) => {
      const simCol = makeWave47Colony(470777, 6, { autopilot: true, crewOverride: crewTemplate });
      const dt = 1 / hz;
      const totalTicks = 25 * hz;
      for (let i = 0; i < totalTicks; i++) {
        stepSimulation(simCol, dt);
      }
      const snap = getLiveDynamicStorytellerSnapshot(simCol);
      const rawSt = (
        simCol as unknown as {
          livingExpansion?: { storyteller?: CompactLiveDynamicStorytellerSave };
        }
      ).livingExpansion?.storyteller;
      stopAutopilot(simCol);
      return { wire: JSON.stringify(rawSt), snap };
    };
    const p30 = runParity(30);
    const p60 = runParity(60);
    check(
      p30.snap.initialized && p30.wire === p60.wire && p30.wire.length > 20,
      '30Hz === 60Hz deterministic parity must match bit-for-bit for Dynamic Storyteller state'
    );

    // ------------------------------------------------------------------------
    // 8. Static Architecture & Critical Guardrail Audits (path.resolve(process.cwd(), ...))
    // ------------------------------------------------------------------------
    const bridgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
      'utf8'
    );
    const ribbonSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/LiveDramaRibbon.tsx'),
      'utf8'
    );
    const storageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/storage.ts'),
      'utf8'
    );

    const w47Idx = bridgeSrc.indexOf(
      'Wave 47 Track 2 — Live Dynamic Storyteller & Surprise Events Bridge'
    );
    const pubIdx = bridgeSrc.indexOf('// Public Entry Points', w47Idx);
    const w47Slice = w47Idx >= 0 && pubIdx > w47Idx ? bridgeSrc.slice(w47Idx, pubIdx) : '';

    check(
      w47Slice.length > 1000 && !w47Slice.includes('Math.random('),
      'Wave 47 live storyteller bridge section must contain 0 Math.random() calls'
    );
    check(
      w47Slice.includes('export const LIVE_STORYTELLER_START_DAY = 4;') &&
        !w47Slice.includes('= STORYTELLER_SAVE_VERSION') &&
        !w47Slice.includes('= STORYTELLER_MAX_SAVE_BYTES'),
      'Wave 47 top-level constants in liveRuntimeBridge.ts must use literal numbers (Rollup circular TDZ guard)'
    );
    check(
      !ribbonSrc.includes('liveRuntimeBridge') &&
        ribbonSrc.includes('../game/systems/dynamicStoryteller') &&
        !ribbonSrc.includes('Math.random('),
      'LiveDramaRibbon.tsx must NEVER import liveRuntimeBridge.ts, must import pure helpers from dynamicStoryteller, and must have 0 Math.random()'
    );
    check(
      storageSrc.includes('compactedLe.storyteller = le.storyteller;') &&
        storageSrc.includes('if (compactedLe.storyteller) out.wave47Storyteller = undefined;'),
      'storage.ts must preserve livingExpansion.storyteller and deduplicate wave47Storyteller'
    );

    const ribbonButtons = extractJsxButtonOpenTags(ribbonSrc);
    check(
      ribbonButtons.length >= 7 &&
        ribbonButtons.every((tag) => /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(tag)),
      `Every <button> in LiveDramaRibbon.tsx must meet >= 44px touch target (checked ${ribbonButtons.length})`
    );

    const summary = `Wave 47 Live Dynamic Storyteller Bridge + Drama Ribbon UI verified (${assertions} assertions: Day 1-3 untouched, Day 4+ manual & Autopilot non-repetitive surprise events with 0 popups in Autopilot, alien_crash_rumor -> Raid Salvage boost ${baselineHits}/20 -> ${boostedHits}/20, SSR 390x844 & 844x390 clearance + 44px 1-tap chips, payload=${d61SnapBefore.saveBytes}B < 1.2KB, Day-61 save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random(), 0 liveRuntimeBridge in UI).`;

    return {
      passed: true,
      assertions,
      summary,
    };
  } finally {
    for (const id of createdSlotIds) {
      deleteSaveSlot(id);
    }
    restoreLs();
  }
}

// Direct CLI runner
const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.includes('wave47LiveStorytellerBridgeUi');

if (isDirectRun) {
  const result = runWave47LiveStorytellerBridgeUiTests();
  console.log(result.summary);
  process.exit(result.passed ? 0 : 1);
}
