import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildAutoScoutingHudSummary,
  buildMysteryChainsSummary,
} from '../src/components/WorldModal';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { markGridDirty } from '../src/game/colonyIndex';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState } from '../src/game/types';
import {
  launchExpedition,
  resolveExpeditionChoice,
  stepAutonomousScouting,
  stepExpeditions,
  stepLivingWorldDay,
} from '../src/game/world/livingWorld';

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) &&
      fs.existsSync(path.join(dir, 'src', 'components', 'WorldModal.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function makeCleanColony(seed: number, extraColonists = 1): GameState {
  const s = runWithClock({ rng: seed, sequence: 10, remainder: 0 }, () =>
    createInitialGameState(
      'Signal Crest',
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  const usedNames = new Set(s.pawns.map((p) => p.name));
  for (let i = 0; i < extraColonists; i++) {
    const col = createColonist(20.5 + i * 1.5, 18.5, 6, 'rifle', usedNames);
    usedNames.add(col.name);
    s.pawns.push(col);
  }
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 92;
    p.rest = 92;
    p.mood = 84;
    p.awayOnExpeditionId = undefined;
    p.drafted = false;
    p.mentalBreakUntil = 0;
    p.job = { type: 'idle', label: 'Idle' };
    p.skills.intellectual = Math.max(p.skills.intellectual, 8);
    p.skills.medical = Math.max(p.skills.medical, 7);
    p.skills.shooting = Math.max(p.skills.shooting, 8);
    p.weapon = 'rifle';
  }
  for (const row of s.tiles) {
    for (const tile of row) {
      tile.fire = 0;
    }
  }
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.nextEventAt = 999999;
  s.resources.meal = 48;
  s.resources.steel = 120;
  s.resources.silver = 180;
  s.resources.medicine = 10;
  markGridDirty(s);
  return s;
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

const noopAlert = () => {};

function runExpeditionStage(
  s: GameState,
  nodeId: string,
  scoutId: string,
  choiceId: string
): { duringProgress: ReturnType<typeof buildMysteryChainsSummary>; afterResolve: ReturnType<typeof buildMysteryChainsSummary> } {
  const launched = launchExpedition(s, nodeId, [scoutId], noopAlert, {
    enforceRations: true,
    allowUnprovisioned: false,
  });
  if (!launched) {
    throw new Error(`Expected launchExpedition(${nodeId}) to succeed`);
  }
  const exp = s.activeExpeditions!.find((e) => e.nodeId === nodeId)!;
  const duringProgress = buildMysteryChainsSummary(s);

  s.gameTime = exp.arrivesAt + 0.1;
  stepExpeditions(s, noopAlert);
  const msg = resolveExpeditionChoice(s, exp.id, choiceId, () => 0.9);
  if (!msg) {
    throw new Error(`Expected resolveExpeditionChoice(${nodeId}, ${choiceId}) to return outcome`);
  }
  const afterResolve = buildMysteryChainsSummary(s);

  s.gameTime = exp.returnsAt + 0.1;
  stepExpeditions(s, noopAlert);
  return { duringProgress, afterResolve };
}

export function runWave14WorldMysteryUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave14WorldMysteryUi] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. All 3 Frontier Mystery Chains: Stage 1 -> Stage 2 (-> Stage 3) -> Depleted
  // =========================================================================
  {
    const s = makeCleanColony(140401, 1);
    const scout = s.pawns[0];

    // Day 4: Signal 404 Stage 1 Ready; Observatory & Sanatorium still Locked
    s.day = 4;
    s.gameTime = 4 * SECONDS_PER_DAY;
    stepLivingWorldDay(s, noopAlert);

    const day4Summary = buildMysteryChainsSummary(s);
    check(day4Summary.totalChains === 3 && day4Summary.chains.length === 3, 'Exposes all 3 Frontier Mystery Chains');
    check(day4Summary.completedChains === 0 && day4Summary.resolvedStages === 0, 'Fresh Day 4 colony has 0 cleared chains/stages');

    const [c1Init, c2Init, c3Init] = day4Summary.chains;
    check(
      c1Init.id === 'signal_404_relay' &&
        c1Init.status === 'ready' &&
        c1Init.stages[0].nodeId === 'node_signal_404' &&
        c1Init.stages[0].status === 'ready' &&
        c1Init.stages[1].nodeId === 'node_bunker_d7' &&
        c1Init.stages[1].status === 'locked' &&
        c1Init.stages[2].nodeId === 'node_ancient_vault' &&
        c1Init.stages[2].status === 'locked' &&
        c1Init.focusNodeId === 'node_signal_404',
      'Chain 1 (Signal 404 -> Bunker Delta-7 -> Archon Vault) starts with Stage 1 Ready and Stages 2-3 Locked'
    );
    check(
      c2Init.id === 'sunken_star_chart' &&
        c2Init.status === 'locked' &&
        c2Init.stages[0].nodeId === 'node_sunken_observatory' &&
        c2Init.stages[0].status === 'locked' &&
        c2Init.stages[1].nodeId === 'node_orbital_archive' &&
        c2Init.stages[1].status === 'locked',
      'Chain 2 (Sunken Observatory -> Orbital Archive) starts Locked on Day 4'
    );
    check(
      c3Init.id === 'ridge_quarantine' &&
        c3Init.status === 'locked' &&
        c3Init.stages[0].nodeId === 'node_abandoned_sanatorium' &&
        c3Init.stages[0].status === 'locked' &&
        c3Init.stages[1].nodeId === 'node_cryo_conservatory' &&
        c3Init.stages[1].status === 'locked',
      'Chain 3 (Abandoned Sanatorium -> Cryo-Conservatory) starts Locked on Day 4'
    );

    // Day 5 unlocks Sunken Observatory; Day 6 unlocks Abandoned Sanatorium
    s.day = 5;
    s.gameTime = 5 * SECONDS_PER_DAY;
    stepLivingWorldDay(s, noopAlert);
    const day5Summary = buildMysteryChainsSummary(s);
    check(
      day5Summary.chains[1].status === 'ready' &&
        day5Summary.chains[1].stages[0].status === 'ready' &&
        day5Summary.chains[1].stages[1].status === 'locked' &&
        day5Summary.chains[2].status === 'locked',
      'Day 5 unlocks Sunken Observatory (Ready) while Orbital Archive and Sanatorium remain Locked'
    );

    s.day = 6;
    s.gameTime = 6 * SECONDS_PER_DAY;
    stepLivingWorldDay(s, noopAlert);
    const day6Summary = buildMysteryChainsSummary(s);
    check(
      day6Summary.chains[2].status === 'ready' &&
        day6Summary.chains[2].stages[0].status === 'ready' &&
        day6Summary.chains[2].stages[1].status === 'locked',
      'Day 6 unlocks Abandoned Sanatorium (Ready) while Cryo-Conservatory remains Locked'
    );

    // Walk Chain 1: node_signal_404 -> node_bunker_d7 -> node_ancient_vault
    const c1s1 = runExpeditionStage(s, 'node_signal_404', scout.id, 'decrypt');
    check(
      c1s1.duringProgress.chains[0].status === 'in_progress' &&
        c1s1.duringProgress.chains[0].stages[0].status === 'in_progress' &&
        c1s1.duringProgress.chains[0].stages[0].statusLabel === 'In Progress',
      'Chain 1 Stage 1 reports In Progress while scout is en route'
    );
    check(
      c1s1.afterResolve.chains[0].stages[0].status === 'depleted' &&
        c1s1.afterResolve.chains[0].stages[0].statusLabel === 'Resolved / Depleted' &&
        c1s1.afterResolve.chains[0].stages[0].returningCargo === true &&
        c1s1.afterResolve.chains[0].stages[1].status === 'ready' &&
        c1s1.afterResolve.chains[0].focusNodeId === 'node_bunker_d7',
      'Resolving Signal 404 marks Stage 1 Depleted and advances Chain 1 focus to Stage 2 Bunker Delta-7'
    );

    const c1s2 = runExpeditionStage(s, 'node_bunker_d7', scout.id, 'hack');
    check(
      c1s2.afterResolve.chains[0].stages[1].status === 'depleted' &&
        c1s2.afterResolve.chains[0].stages[2].status === 'ready' &&
        c1s2.afterResolve.chains[0].focusNodeId === 'node_ancient_vault',
      'Resolving Bunker Delta-7 marks Stage 2 Depleted and advances Chain 1 focus to Stage 3 Archon Orbital Vault'
    );

    const c1s3 = runExpeditionStage(s, 'node_ancient_vault', scout.id, 'hack');
    check(
      c1s3.afterResolve.chains[0].status === 'depleted' &&
        c1s3.afterResolve.chains[0].statusLabel === 'Resolved / Depleted' &&
        c1s3.afterResolve.chains[0].completedStages === 3,
      'Resolving Archon Orbital Vault completes Chain 1 as permanently Depleted (3/3)'
    );

    // Walk Chain 2: node_sunken_observatory -> node_orbital_archive
    const c2s1 = runExpeditionStage(s, 'node_sunken_observatory', scout.id, 'calibrate');
    check(
      c2s1.duringProgress.chains[1].status === 'in_progress' &&
        c2s1.duringProgress.chains[1].stages[0].status === 'in_progress',
      'Chain 2 Stage 1 reports In Progress during expedition'
    );
    check(
      c2s1.afterResolve.chains[1].stages[0].status === 'depleted' &&
        c2s1.afterResolve.chains[1].stages[1].status === 'ready' &&
        c2s1.afterResolve.chains[1].focusNodeId === 'node_orbital_archive',
      'Resolving Sunken Observatory marks Stage 1 Depleted and unlocks Stage 2 Orbital Archive Spire'
    );

    const c2s2 = runExpeditionStage(s, 'node_orbital_archive', scout.id, 'decode_spindles');
    check(
      c2s2.afterResolve.chains[1].status === 'depleted' &&
        c2s2.afterResolve.chains[1].completedStages === 2,
      'Resolving Orbital Archive completes Chain 2 as Resolved / Depleted (2/2)'
    );

    // Walk Chain 3: node_abandoned_sanatorium -> node_cryo_conservatory
    const c3s1 = runExpeditionStage(s, 'node_abandoned_sanatorium', scout.id, 'triage_vault');
    check(
      c3s1.duringProgress.chains[2].status === 'in_progress' &&
        c3s1.duringProgress.chains[2].stages[0].status === 'in_progress',
      'Chain 3 Stage 1 reports In Progress during expedition'
    );
    check(
      c3s1.afterResolve.chains[2].stages[0].status === 'depleted' &&
        c3s1.afterResolve.chains[2].stages[1].status === 'ready' &&
        c3s1.afterResolve.chains[2].focusNodeId === 'node_cryo_conservatory',
      'Resolving Abandoned Sanatorium marks Stage 1 Depleted and unlocks Stage 2 Cryo-Conservatory Vault'
    );

    const c3s2 = runExpeditionStage(s, 'node_cryo_conservatory', scout.id, 'extract_cultures');
    check(
      c3s2.afterResolve.chains[2].status === 'depleted' &&
        c3s2.afterResolve.chains[2].completedStages === 2,
      'Resolving Cryo-Conservatory completes Chain 3 as Resolved / Depleted (2/2)'
    );

    const allDone = buildMysteryChainsSummary(s);
    check(
      allDone.completedChains === 3 &&
        allDone.resolvedStages === 7 &&
        allDone.totalStages === 7,
      `All 3 chains and all 7 mystery stages reflect final Depleted totals (got ${allDone.completedChains}/3 chains, ${allDone.resolvedStages}/${allDone.totalStages} stages)`
    );
  }

  // =========================================================================
  // 2. Autonomous Frontier Scouting: Gates, Emergency Blocks, Dispatch, Report & Cooldown
  // =========================================================================
  {
    const s = makeCleanColony(140402, 1); // 4 healthy colonists
    s.day = 7;
    s.gameTime = 7 * SECONDS_PER_DAY;
    s.resources.meal = 28; // >= 4*4 + 4 = 20

    // 2a. Autopilot OFF -> Waiting
    const manualHud = buildAutoScoutingHudSummary(s);
    check(
      manualHud.status === 'waiting' &&
        manualHud.statusLabel === 'Waiting' &&
        manualHud.autopilotOn === false &&
        manualHud.gates.every((g) => g.passed),
      'Manual play reports Waiting (Autopilot off) while still showing accurate passing camp gates'
    );

    // 2b. Autopilot ON + Day < 6 -> Waiting on Day 6+
    check(activateAutopilot(s) === true, 'Autopilot activates cleanly');
    s.day = 5;
    const earlyHud = buildAutoScoutingHudSummary(s);
    check(
      earlyHud.status === 'waiting' && earlyHud.dayOk === false && /Day 6/i.test(earlyHud.headline),
      'Day < 6 reports Waiting until Day 6'
    );
    s.day = 7;

    // 2c. Pop < 4 -> Pop gate fails
    const smallColony = makeCleanColony(140403, 0); // 3 colonists
    smallColony.day = 7;
    smallColony.gameTime = 7 * SECONDS_PER_DAY;
    smallColony.resources.meal = 32;
    activateAutopilot(smallColony);
    const smallHud = buildAutoScoutingHudSummary(smallColony);
    const popGate = smallHud.gates.find((g) => g.id === 'pop')!;
    check(
      smallHud.status === 'waiting' && !popGate.passed && smallHud.healthyAtCampCount === 3,
      'Population < 4 fails Pop gate and keeps status Waiting'
    );
    stopAutopilot(smallColony);

    // 2d. Tight meals (< pop*4 + 4 = 20) -> Meals Surplus gate fails
    s.resources.meal = 19;
    const tightMealsHud = buildAutoScoutingHudSummary(s);
    const mealsGate = tightMealsHud.gates.find((g) => g.id === 'meals')!;
    check(
      tightMealsHud.status === 'waiting' &&
        !mealsGate.passed &&
        tightMealsHud.currentMeals === 19 &&
        tightMealsHud.requiredMeals === 20,
      'Meals 19/20 fails Meals Surplus gate'
    );
    s.resources.meal = 28;

    // 2e. Emergency blocks: hostile raider, active fire, downed/bleeding colonist
    s.pawns.push({
      ...s.pawns[0],
      id: 'raider_ui_test',
      name: 'Bloodclaw Raider',
      faction: 'raider',
      dead: false,
      downed: false,
      fleeing: false,
    });
    const hostileHud = buildAutoScoutingHudSummary(s);
    check(
      hostileHud.status === 'waiting' &&
        !hostileHud.gates.find((g) => g.id === 'safety')!.passed &&
        hostileHud.emergencies.includes('Hostiles on map'),
      'Active hostile raider fails Safety gate and reports emergency block'
    );
    s.pawns = s.pawns.filter((p) => p.id !== 'raider_ui_test');

    s.tiles[12][12].fire = 0.8;
    const fireHud = buildAutoScoutingHudSummary(s);
    check(
      fireHud.status === 'waiting' &&
        !fireHud.gates.find((g) => g.id === 'safety')!.passed &&
        fireHud.emergencies.includes('Active fire'),
      'Active fire fails Safety gate and reports fire block'
    );
    s.tiles[12][12].fire = 0;

    s.pawns[1].bleeding = 0.2;
    const woundedHud = buildAutoScoutingHudSummary(s);
    check(
      woundedHud.status === 'waiting' &&
        !woundedHud.gates.find((g) => g.id === 'safety')!.passed &&
        woundedHud.emergencies.includes('Wounded/downed colonist'),
      'Bleeding colonist fails Safety gate and blocks scouting'
    );
    s.pawns[1].bleeding = 0;

    // 2f. All gates met -> Active (ready to dispatch)
    const readyHud = buildAutoScoutingHudSummary(s);
    check(
      readyHud.status === 'active' &&
        readyHud.statusLabel === 'Active' &&
        readyHud.phase === 'ready' &&
        readyHud.gates.every((g) => g.passed),
      'All safety & surplus gates passing reports Active (ready to dispatch)'
    );

    // 2g. Real autonomous dispatch -> Active (in_field)
    const dispatchRes = stepAutonomousScouting(s, noopAlert);
    check(dispatchRes.action === 'dispatched', `Autonomous scout dispatched cleanly (got ${dispatchRes.action}:${dispatchRes.reason})`);
    const inFieldHud = buildAutoScoutingHudSummary(s);
    check(
      inFieldHud.status === 'active' &&
        inFieldHud.phase === 'in_field' &&
        inFieldHud.activeMission !== null &&
        inFieldHud.activeMission.nodeId === dispatchRes.nodeId &&
        inFieldHud.totalDispatches === 1,
      'Live autonomous dispatch surfaces Active in-field mission telemetry'
    );

    // 2h. Arrive -> autonomous resolve -> return home -> report + 4-day cooldown
    const exp = s.activeExpeditions![0];
    s.gameTime = exp.arrivesAt + 0.1;
    stepExpeditions(s, noopAlert);
    const resolveRes = stepAutonomousScouting(s, noopAlert);
    check(resolveRes.action === 'resolved_dilemma', 'Autonomous dilemma resolved cleanly');
    s.gameTime = exp.returnsAt + 0.1;
    stepExpeditions(s, noopAlert);

    s.day = 9; // +2 days since Day 7 -> 2d cooldown remaining
    s.gameTime = 9 * SECONDS_PER_DAY;
    s.resources.meal = 30;
    const cooldownHud = buildAutoScoutingHudSummary(s);
    const cooldownGate = cooldownHud.gates.find((g) => g.id === 'cooldown')!;
    check(
      cooldownHud.status === 'waiting' &&
        !cooldownGate.passed &&
        cooldownHud.cooldownRemainingDays === 2 &&
        cooldownHud.totalResolved === 1 &&
        cooldownHud.lastDispatchDay === 7,
      `Post-return Day 9 accurately reports 2d cooldown remaining (got ${cooldownHud.cooldownRemainingDays}d)`
    );
    check(
      cooldownHud.lastReport !== null &&
        cooldownHud.lastReport.nodeId === dispatchRes.nodeId &&
        cooldownHud.lastReport.outcome.length > 0 &&
        cooldownHud.lastReport.canFocusSite === true,
      'Last autonomous scout report surfaces real target site, scout & outcome'
    );

    // Day 11 (+4 days since Day 7) -> Cooldown expires & Active again
    s.day = 11;
    s.gameTime = 11 * SECONDS_PER_DAY;
    const cooldownClearedHud = buildAutoScoutingHudSummary(s);
    check(
      cooldownClearedHud.status === 'active' &&
        cooldownClearedHud.gates.find((g) => g.id === 'cooldown')!.passed &&
        cooldownClearedHud.cooldownRemainingDays === 0,
      'Day 11 (+4 days) clears cooldown gate and restores Active status'
    );

    stopAutopilot(s);
  }

  // =========================================================================
  // 3. Legacy Save Safety (Zero Crashes & Zero Mutations Without Wave 13 Nodes)
  // =========================================================================
  {
    const legacy = makeCleanColony(140404, 1);
    // Strip the 4 Wave 13 mystery nodes and Wave 13 geopolitics/calendar fields
    legacy.worldNodes = (legacy.worldNodes ?? []).filter(
      (n) =>
        n.id !== 'node_sunken_observatory' &&
        n.id !== 'node_orbital_archive' &&
        n.id !== 'node_abandoned_sanatorium' &&
        n.id !== 'node_cryo_conservatory'
    );
    delete (legacy as GameState & { geopoliticsLegacy17?: unknown }).geopoliticsLegacy17;
    delete (legacy as GameState & { worldCalendar?: unknown }).worldCalendar;

    const legacyMystery = buildMysteryChainsSummary(legacy);
    const legacyAuto = buildAutoScoutingHudSummary(legacy);

    check(
      legacyMystery.chains[0].canFocus === true &&
        legacyMystery.chains[1].status === 'locked' &&
        legacyMystery.chains[1].canFocus === false &&
        legacyMystery.chains[2].status === 'locked' &&
        legacyMystery.chains[2].canFocus === false,
      'Legacy save without Wave 13 nodes keeps Chain 1 focusable and Chains 2-3 safely Locked'
    );
    check(
      legacyAuto.status === 'waiting' &&
        legacyAuto.totalDispatches === 0 &&
        legacyAuto.lastReport === null,
      'Legacy save without geopoliticsLegacy17 reports safe Waiting defaults'
    );
    check(
      (legacy as GameState & { worldCalendar?: unknown }).worldCalendar === undefined &&
        (legacy as GameState & { geopoliticsLegacy17?: unknown }).geopoliticsLegacy17 === undefined,
      'Pure view-model helpers never mutate legacy saves'
    );

    // Even a bare partial object with undefined arrays must not throw
    const sparseLegacy = {
      colonyName: 'Old Save',
      day: 3,
      gameTime: 100,
    } as unknown as GameState;
    const sparseMystery = buildMysteryChainsSummary(sparseLegacy);
    const sparseAuto = buildAutoScoutingHudSummary(sparseLegacy);
    check(
      sparseMystery.chains.length === 3 &&
        sparseMystery.chains.every((c) => c.status === 'locked' && !c.canFocus) &&
        sparseAuto.status === 'waiting',
      'Sparse legacy save with missing worldNodes/pawns/tiles/resources renders without crashing'
    );
  }

  // =========================================================================
  // 4. Static UI Checks: 100% English, >=44px Tap Targets & 390px Responsive Layout
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const worldModalSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'WorldModal.tsx'),
      'utf8'
    );

    const panelStart = worldModalSrc.indexOf('data-testid="frontier-mystery-panel"');
    check(panelStart > 0, 'WorldModal.tsx renders frontier-mystery-panel container');
    const panelEnd = worldModalSrc.indexOf('TAB 2: FACTIONS & MARKET', panelStart);
    check(panelEnd > panelStart, 'Located end of Sector Map tab after frontier-mystery-panel');
    const panelBlock = worldModalSrc.slice(panelStart, panelEnd);

    check(
      panelBlock.includes('data-testid="mystery-chains-grid"') &&
        panelBlock.includes('data-testid="auto-scouting-strip"') &&
        panelBlock.includes('data-testid="auto-scouting-status"') &&
        panelBlock.includes('data-testid="auto-scouting-report"'),
      'WorldModal renders mystery chains grid, auto-scouting strip, status pill, and scout report'
    );
    check(
      panelBlock.includes('grid-cols-1 md:grid-cols-3') &&
        panelBlock.includes('grid-cols-2 sm:grid-cols-4'),
      'Panel uses mobile-first responsive grids for 390px portrait fit without overflow'
    );

    const buttons = extractJsxButtonOpenTags(panelBlock);
    check(buttons.length >= 3, `Audited interactive buttons in frontier-mystery-panel (${buttons.length})`);
    for (let i = 0; i < buttons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `frontier-mystery-panel button #${i + 1} enforces >= 44px touch target`
      );
    }

    // 100% English check on our panel JSX + live view-model strings
    const strippedPanel = panelBlock
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(strippedPanel),
      'Frontier Mystery & Auto-Scouting panel JSX is 100% English'
    );

    const sampleState = makeCleanColony(140405, 1);
    const serializedVm = JSON.stringify({
      mystery: buildMysteryChainsSummary(sampleState),
      scouting: buildAutoScoutingHudSummary(sampleState),
    });
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(serializedVm),
      'Exported mystery chain & auto-scouting view-models are 100% English'
    );
  }

  return {
    assertions,
    detail:
      'Wave 14 Frontier Mystery Chains & Auto-Scouting UI verified: all 3 chains (Signal 404->Bunker->Vault, Sunken Observatory->Orbital Archive, Abandoned Sanatorium->Cryo-Conservatory) Stage 1->2->Depleted transitions, Autonomous Scouting gate/cooldown/emergency/report HUD, legacy save resilience, >=44px tap targets & 100% English UI',
  };
}

export const runAllTests = runWave14WorldMysteryUiTests;
