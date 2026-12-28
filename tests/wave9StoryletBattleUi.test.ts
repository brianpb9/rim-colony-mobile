import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildBattleScalesViewModel,
  hasActiveRaidForBattleScales,
} from '../src/components/BattleScalesBar';
import { buildEventStressPreview } from '../src/components/EventDecisionModal';
import {
  buildMortalChoiceViewModel,
  buildStoryletChoiceViewModel,
  buildStressPillDisplay,
  shouldAutoOpenStoryletModal,
} from '../src/components/StoryletChoiceModal';
import { buildWatchBarViewModel, buildWatchDistrictChips } from '../src/components/WatchBar';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import {
  evaluateMortalChoiceThreshold,
  getPendingMortalChoices,
  recordEnemyScoutObservation,
  resolveMortalChoice,
} from '../src/game/combat/tacticalMedicine17';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { getPawnPsychology } from '../src/game/social/social';
import {
  getStoryletDirectorSummary,
  resolveStoryletChoice,
  stepStoryletDirector18,
} from '../src/game/story/storyletDirector18';
import type { GameState, Pawn, StructureType } from '../src/game/types';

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

function makeTestState(seed = 909101): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Lantern Ridge',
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
  state.day = 9;
  state.hour = 13;
  state.gameTime = 900;
  state.crashPods = [];
  state.alerts = [];
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony');
  Object.assign(state.resources, {
    wood: 180,
    steel: 100,
    stone: 80,
    meal: 14,
    raw_food: 16,
    medicine: 6,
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
      weapon: 'rifle',
    });
  });

  markGridDirty(state);
  return state;
}

function buildEnclosedRoom(
  state: GameState,
  x0: number,
  y0: number,
  interiorStructure: StructureType
): void {
  for (let y = y0; y <= y0 + 2; y++) {
    for (let x = x0; x <= x0 + 2; x++) {
      if (x === x0 + 1 && y === y0 + 1) {
        state.tiles[y][x].structure = { type: interiorStructure, hp: 100, maxHp: 100 };
      } else if (x === x0 + 1 && y === y0 + 2) {
        state.tiles[y][x].structure = { type: 'door', hp: 80, maxHp: 80 };
      } else {
        state.tiles[y][x].structure = { type: 'wood_wall', hp: 100, maxHp: 100 };
      }
    }
  }
  markGridDirty(state);
}

function addRaider(state: GameState, id: string, extra: Partial<Pawn> = {}): Pawn {
  const base = structuredClone(state.pawns[0]);
  const raider: Pawn = {
    ...base,
    id,
    name: `Raider ${id}`,
    faction: 'raider',
    factionId: 'raiders',
    x: 6.5,
    y: 18.5,
    hp: 90,
    maxHp: 90,
    downed: false,
    dead: false,
    fleeing: false,
    pinned: false,
    weapon: 'pistol',
    hasArmor: false,
    raiderRole: 'skirmisher',
    ...extra,
  };
  state.pawns.push(raider);
  return raider;
}

export function runWave9StoryletBattleUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`wave9StoryletBattleUi failed: ${label}`);
    assertions++;
  };

  // =========================================================================
  // 1. Storylet Vignette ViewModel, CK3 Stress Preview Pills & Affordability
  // =========================================================================
  {
    const state = makeTestState(909101);
    state.weather = { type: 'cold_snap', endsAt: state.gameTime + 400 };
    state.season = 'winter';
    const actor = state.pawns[0];
    actor.mood = 30;
    // Set stress near level-1 threshold (92) so +12 stress crosses 100!
    getPawnPsychology(actor).stress = 92;
    getPawnPsychology(actor).stressLevel = 0;

    const storylet = stepStoryletDirector18(state, { forceEvaluate: true });
    check(Boolean(storylet && storylet.status === 'pending'), 'Storylet director triggers grounded cold-hearth storylet');

    const vm = buildStoryletChoiceViewModel(state, storylet!);
    check(vm.actor?.id === storylet!.actorId, 'Storylet view model resolves participating colonist portrait/record');
    check(vm.choices.length >= 2 && vm.choices.length <= 3, 'Storylet exposes 2-3 real-cost choices');

    const reliefChoice = vm.choices.find((c) => c.stressPill.stressDelta < 0);
    const stressChoice = vm.choices.find((c) => c.stressPill.stressDelta > 0);
    check(Boolean(reliefChoice && reliefChoice.stressPill.tone === 'relief'), 'Relief choice shows emerald relief stress pill');
    check(
      Boolean(reliefChoice && reliefChoice.stressPill.pillText.includes('Stress ·')),
      `Relief pill formats stress and personality axis (${reliefChoice?.stressPill.pillText})`
    );
    check(
      Boolean(stressChoice && stressChoice.stressPill.crossesThreshold && stressChoice.stressPill.thresholdValue === 100),
      `High-stress choice flags threshold 100 crossing (projected ${stressChoice?.stressPill.projectedStress})`
    );
    check(
      Boolean(stressChoice?.stressPill.thresholdWarning?.includes('Crosses 100')),
      'Threshold warning text alerts player before committing'
    );

    // Verify unaffordable resource choice disables cleanly
    const woodChoice = vm.choices.find((c) => c.resourceCosts.some((r) => r.resource === 'wood'));
    check(Boolean(woodChoice && woodChoice.canAfford), 'Wood-cost choice is affordable when colony has wood');
    state.resources.wood = 1;
    const vmBroke = buildStoryletChoiceViewModel(state, storylet!);
    const woodChoiceBroke = vmBroke.choices.find((c) => c.choice.id === woodChoice!.choice.id);
    check(
      Boolean(woodChoiceBroke && !woodChoiceBroke.canAfford && woodChoiceBroke.unaffordableReason?.includes('Need')),
      'Unaffordable storylet choice is disabled with exact shortfall reason'
    );
    const failedRes = resolveStoryletChoice(state, storylet!.id, woodChoice!.choice.id);
    check(!failedRes.ok, 'Engine rejects unaffordable storylet choice (zero negative resources)');

    // Restore wood & resolve cleanly
    state.resources.wood = 80;
    const beforeWood = state.resources.wood;
    const okRes = resolveStoryletChoice(state, storylet!.id, woodChoice!.choice.id);
    check(okRes.ok, 'Affordable storylet choice resolves cleanly');
    check(state.resources.wood < beforeWood, 'Storylet choice spends real wood from stockpile');
    check(getStoryletDirectorSummary(state).activeStorylet === null, 'Resolved storylet clears pending queue');
  }

  // =========================================================================
  // 2. Wildermyth Mortal Choice ViewModel & Zero Free Revives
  // =========================================================================
  {
    const state = makeTestState(909102);
    const vet = state.pawns[0];
    const ally = state.pawns[1];
    vet.lifeStats = { ...(vet.lifeStats ?? {}), raidersDowned: 4, daysSurvived: 25, structuresBuilt: 10, mealsCooked: 5, livesSaved: 2, craftsCompleted: 4 };
    ally.x = vet.x + 1;
    ally.y = vet.y;
    ally.skills.medical = 9;

    const evalRes = evaluateMortalChoiceThreshold(state, vet.id, {
      lethalSlot: 'left_arm',
      attackerName: 'Iron Marauder',
    });
    check(evalRes.ok && Boolean(evalRes.record), 'Beloved/veteran colonist triggers Wildermyth Mortal Choice');
    check(getPendingMortalChoices(state).length === 1, 'Pending mortal choice is queued');

    const mVm = buildMortalChoiceViewModel(state, evalRes.record!);
    check(mVm.options.length === 3, 'Mortal Choice exposes all 3 outcomes');
    check(
      mVm.options.map((o) => o.title).join('|') === 'Maimed Survivor|Last Stand Sacrifice|Narrow Rescue',
      'Mortal Choice titles match Maimed Survivor, Last Stand Sacrifice, Narrow Rescue'
    );
    check(
      mVm.options.every((o) => o.option.permanentConsequence.length > 20),
      'Every mortal choice option explains its honest permanent consequence'
    );

    // Choose Maimed Survivor -> real permanent impairment, downed, NOT dead
    const maimRes = resolveMortalChoice(state, evalRes.record!.id, 'maimed_survivor');
    check(maimRes.ok && Boolean(maimRes.impairment), 'Maimed Survivor records real permanent impairment');
    check(vet.downed && !vet.dead && vet.bleeding > 0, 'Maimed Survivor leaves colonist downed and bleeding');

    // Second mortal crisis on same colonist MUST disable maimed_survivor (ZERO free revives!)
    vet.downed = false;
    vet.hp = 40;
    const secondEval = evaluateMortalChoiceThreshold(state, vet.id, {
      lethalSlot: 'torso',
      attackerName: 'Automaton Heavy',
    });
    check(secondEval.ok && Boolean(secondEval.record), 'Second mortal crisis creates new pending choice');
    const secondVm = buildMortalChoiceViewModel(state, secondEval.record!);
    const secondMaim = secondVm.options.find((o) => o.option.outcome === 'maimed_survivor');
    check(
      Boolean(secondMaim && !secondMaim.available && secondMaim.disabledReason?.includes('Already survived')),
      'Zero free revives: Maimed Survivor is disabled on second mortal blow'
    );

    // Resolve with Last Stand Sacrifice -> permanent death + rally
    const sacRes = resolveMortalChoice(state, secondEval.record!.id, 'last_stand_sacrifice');
    check(sacRes.ok && vet.dead && vet.hp === 0, 'Last Stand Sacrifice kills colonist permanently');
    check((state.rallyUntil ?? 0) > state.gameTime, 'Last Stand Sacrifice grants real ally rally window');
  }

  // =========================================================================
  // 3. Autopilot Zero-Nag Rule (NEVER hijack screen when Autopilot is ON!)
  // =========================================================================
  {
    const state = makeTestState(909103);
    state.weather = { type: 'cold_snap', endsAt: state.gameTime + 400 };
    state.season = 'winter';
    const storylet = stepStoryletDirector18(state, { forceEvaluate: true });
    check(Boolean(storylet), 'Pending storylet created for zero-nag check');

    // Manual play -> auto-opens calmly
    const manualOpen = shouldAutoOpenStoryletModal(state);
    check(manualOpen.open && manualOpen.mode === 'storylet', 'Manual play auto-opens pending storylet');

    // Active raid blocks storylet popup during combat
    const raidOpen = shouldAutoOpenStoryletModal(state, { hasActiveRaiders: true });
    check(!raidOpen.open, 'Active raid suppresses storylet popup during battle');

    // Hands-free Autopilot ON -> NEVER auto-opens!
    check(startHandsFree(state) === true, 'Hands-free activated');
    const hfOpen = shouldAutoOpenStoryletModal(state);
    check(!hfOpen.open && hfOpen.reason === 'autopilot_zero_nag', 'Hands-free Autopilot suppresses blocking storylet modal');

    // WatchBar still exposes tappable storylet badge so player can opt in
    const watchVm = buildWatchBarViewModel(state);
    check(watchVm.pendingStorylet?.id === storylet!.id, 'WatchBar surfaces tappable storylet pill while Hands-free is ON');

    // Also test Mortal Choice under Autopilot (never auto-hijacks, surfaces badge in WatchBar!)
    const vet = state.pawns[0];
    vet.lifeStats = { ...(vet.lifeStats ?? {}), raidersDowned: 4, daysSurvived: 25, structuresBuilt: 10, mealsCooked: 5, livesSaved: 2, craftsCompleted: 4 };
    const mRes = evaluateMortalChoiceThreshold(state, vet.id, { lethalSlot: 'right_arm', attackerName: 'Raider Chief' });
    check(mRes.ok, 'Pending mortal choice created under Autopilot');
    const hfMortal = shouldAutoOpenStoryletModal(state);
    check(!hfMortal.open && hfMortal.reason === 'autopilot_zero_nag', 'Autopilot never auto-hijacks screen even on mortal choice');
    const watchVmMortal = buildWatchBarViewModel(state);
    check(watchVmMortal.pendingMortalChoice?.id === mRes.record!.id, 'WatchBar surfaces tappable Mortal Choice badge');

    endHandsFree(state);
    activateAutopilot(state);
    check(
      !shouldAutoOpenStoryletModal(state).open,
      'state.autopilot.enabled also enforces Autopilot Zero-Nag rule'
    );
    stopAutopilot(state);
    const manualMortal = shouldAutoOpenStoryletModal(state);
    check(manualMortal.open && manualMortal.mode === 'mortal', 'Manual play opens pending Mortal Choice');
  }

  // =========================================================================
  // 4. EventDecisionModal CK3 Stress Preview Pills
  // =========================================================================
  {
    const state = makeTestState(909104);
    const kindPawn = state.pawns[0];
    kindPawn.trait = 'Kind';
    getPawnPsychology(kindPawn).stress = 190;
    getPawnPsychology(kindPawn).stressLevel = 1;
    getPawnPsychology(kindPawn).vectorShifts = { compassion: 60, honor: 45 };

    const turnAway = buildEventStressPreview(state.pawns, 'turn_away_refugee');
    const accept = buildEventStressPreview(state.pawns, 'shelter_refugee');
    const arrest = buildEventStressPreview(state.pawns, 'break_promise');
    const defend = buildEventStressPreview(state.pawns, 'volunteer_frontline');

    check(Boolean(turnAway && turnAway.stressDelta > 0), `Turning away refugee causes positive stress (${turnAway?.pillText})`);
    check(
      Boolean(turnAway && turnAway.crossesThreshold && turnAway.thresholdValue === 200),
      `Near-200 stress pawn flags threshold 200 crossing on Turn Away (${turnAway?.thresholdValue})`
    );
    check(Boolean(accept && accept.stressDelta < 0 && accept.tone === 'relief'), `Sheltering refugee relieves stress (${accept?.pillText})`);
    check(Boolean(arrest && arrest.stressDelta > 0), `Breaking visitor trust causes stress (${arrest?.pillText})`);
    check(buildEventStressPreview(undefined, 'shelter_refugee') === null, 'Empty colonists gracefully returns null preview');
    check(defend === null || typeof defend.pillText === 'string', 'Raid defend stress preview computes cleanly');

    // Verify 300 threshold warning helper directly
    getPawnPsychology(kindPawn).stress = 290;
    const p300 = buildStressPillDisplay(kindPawn, 'turn_away_refugee', 18);
    check(p300.crossesThreshold && p300.thresholdValue === 300 && Boolean(p300.thresholdWarning?.includes('300')), 'Stress pill warns when crossing 300 (Trait Mutation)');
  }

  // =========================================================================
  // 5. BattleScalesBar: Active Raids Only + All 4 Commander Stances
  // =========================================================================
  {
    const state = makeTestState(909105);
    check(!hasActiveRaidForBattleScales(state), 'Calm camp has no active raid');
    check(buildBattleScalesViewModel(state) === null, 'BattleScalesBar stays hidden when no raiders are active');

    // Even with a hostile wild animal, BattleScalesBar stays hidden (raids only)
    const wolf = { ...structuredClone(state.pawns[0]), id: 'wolf_1', name: 'Timber Wolf', faction: 'animal' as const, x: 5.5, y: 5.5 };
    state.pawns.push(wolf);
    check(buildBattleScalesViewModel(state) === null, 'Wildlife alone does not show Raid BattleScalesBar');
    state.pawns = state.pawns.filter((p) => p.id !== 'wolf_1');

    // Stance 1: Probing (fresh unobserved raiders)
    const r1 = addRaider(state, 'r1', { weapon: 'pistol' });
    const vmProbe = buildBattleScalesViewModel(state);
    check(Boolean(vmProbe && vmProbe.active), 'Active raider shows BattleScalesBar');
    check(vmProbe!.stance === 'probe' && vmProbe!.stanceLabel === 'Probing', `Fresh raider shows Probing stance (got ${vmProbe!.stanceLabel})`);
    check(vmProbe!.colonyPct + vmProbe!.raiderPct === 100, 'Colony % + Raider % sums to 100%');
    check(vmProbe!.colonyPower > 0 && vmProbe!.raiderPower > 0, 'Displays real Colony Power vs Raider Power');

    // Stance 2: Flanking (scout intel observed open lane OR overwhelming attacker push)
    addRaider(state, 'r2', { weapon: 'rifle', hasArmor: true });
    addRaider(state, 'r3', { weapon: 'rifle', hasArmor: true });
    addRaider(state, 'r4', { weapon: 'rifle', hasArmor: true });
    const vmFlank = buildBattleScalesViewModel(state);
    check(vmFlank!.stance === 'flank_push' && vmFlank!.stanceLabel === 'Flanking', `Heavy raider push shows Flanking stance (got ${vmFlank!.stanceLabel})`);

    // Stance 3: Siege Harass (observed turret_nest on W flank)
    state.pawns = state.pawns.filter((p) => p.faction === 'colony' || p.id === 'r1');
    recordEnemyScoutObservation(state, {
      factionId: 'raiders',
      flank: 'W',
      observedProfile: 'turret_nest',
      observedTurrets: 2,
      observedCoverScore: 0.85,
      casualtiesSufferedHere: 0,
      scoutEscaped: true,
    });
    const vmSiege = buildBattleScalesViewModel(state);
    check(vmSiege!.stance === 'siege_harass' && vmSiege!.stanceLabel === 'Siege Harass', `Observed turret nest shows Siege Harass stance (got ${vmSiege!.stanceLabel})`);

    // Stance 4: Routing! (heavy raider casualties + low morale)
    addRaider(state, 'r_dead_1', { dead: true, hp: 0 });
    addRaider(state, 'r_dead_2', { dead: true, hp: 0 });
    addRaider(state, 'r_dead_3', { downed: true, hp: 10 });
    r1.hp = 18;
    r1.pinned = true;
    const vmRout = buildBattleScalesViewModel(state);
    check(vmRout!.stance === 'rout_retreat' && vmRout!.stanceLabel === 'Routing!', `Broken raiders show Routing! stance (got ${vmRout!.stanceLabel})`);

    // Once raiders flee/die -> BattleScalesBar disappears cleanly
    r1.fleeing = true;
    check(buildBattleScalesViewModel(state) === null, 'BattleScalesBar hides immediately once raiders rout/flee');
  }

  // =========================================================================
  // 6. WatchBar District & Venue Pulse Chips (Workshop, Tavern, Cafe, Rec Hall)
  // =========================================================================
  {
    const state = makeTestState(909106);
    check(buildWatchDistrictChips(state).length === 0, 'Fresh empty camp renders zero district chips');

    buildEnclosedRoom(state, 10, 10, 'forge');
    buildEnclosedRoom(state, 15, 10, 'tavern_bar');
    buildEnclosedRoom(state, 20, 10, 'hearth_cafe');
    buildEnclosedRoom(state, 25, 10, 'game_hall');

    const chips = buildWatchDistrictChips(state);
    check(chips.length === 4, `Built districts surface all 4 pulse chips (got ${chips.length})`);
    const labels = chips.map((c) => c.label);
    check(
      labels.includes('Workshop') && labels.includes('Tavern') && labels.includes('Cafe') && labels.includes('Rec Hall'),
      `District labels include Workshop, Tavern, Cafe, Rec Hall (got ${labels.join(', ')})`
    );
    check(
      chips.every((c) => c.indoors && Boolean(c.focusTarget?.startsWith('place:'))),
      'Every district chip reports indoor room status and tappable camera focusTarget'
    );

    const vm = buildWatchBarViewModel(state);
    check(vm.districts.length === 4, 'WatchBarViewModel includes built district chips');
    check(vm.competingCalloutCount <= 1, 'District pulse preserves single-spotlight zero-competing-callout invariant');
  }

  // =========================================================================
  // 7. Static Bundle, Lazy-Split, English-Only & >=44px Touch Target Audits
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
    const storyletSrc = fs.readFileSync(path.join(root, 'src', 'components', 'StoryletChoiceModal.tsx'), 'utf8');
    const scalesSrc = fs.readFileSync(path.join(root, 'src', 'components', 'BattleScalesBar.tsx'), 'utf8');
    const eventSrc = fs.readFileSync(path.join(root, 'src', 'components', 'EventDecisionModal.tsx'), 'utf8');
    const watchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');

    check(
      /const\s+StoryletChoiceModal\s*=\s*lazy\([\s\S]*?import\('\.\/components\/StoryletChoiceModal'\)/.test(appSrc),
      'App.tsx lazy-loads StoryletChoiceModal via React.lazy'
    );
    check(
      !/^import\s+(?!type\b)[^;\n]*from\s+['"]\.\/components\/StoryletChoiceModal['"]/m.test(appSrc),
      'App.tsx has zero static value import of StoryletChoiceModal'
    );
    check(
      /const\s+BattleScalesBar\s*=\s*lazy\([\s\S]*?import\('\.\/components\/BattleScalesBar'\)/.test(appSrc),
      'App.tsx lazy-loads BattleScalesBar via React.lazy'
    );
    check(
      appSrc.includes('shouldShowPlanCard(state, delegatedSession)') && appSrc.includes("goalPolicy === 'ask'"),
      'App.tsx preserves zero-nag Autopilot PlanCard gating'
    );

    // Verify dist/ entry bundle <= 280 kB and StoryletChoiceModal lazy chunk emitted
    const distAssetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(distAssetsDir)) {
      const files = fs.readdirSync(distAssetsDir);
      const indexChunk = files.find((f) => /^index-[^.]+\.js$/.test(f));
      check(Boolean(indexChunk), 'dist/assets emits index-*.js entry chunk');
      if (indexChunk) {
        const kb = fs.statSync(path.join(distAssetsDir, indexChunk)).size / 1024;
        check(kb <= 280, `Entry bundle ${indexChunk} (${kb.toFixed(1)} kB) stays <= 280 kB budget`);
      }
      const storyletChunk = files.find((f) => f.includes('StoryletChoiceModal-') && f.endsWith('.js'));
      check(Boolean(storyletChunk), 'StoryletChoiceModal splits into its own lazy JS chunk');
    }

    // 100% English UI guard across all 5 owned files
    const forbiddenNonEnglish =
      /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;
    for (const [file, src] of [
      ['src/components/StoryletChoiceModal.tsx', storyletSrc],
      ['src/components/BattleScalesBar.tsx', scalesSrc],
      ['src/components/EventDecisionModal.tsx', eventSrc],
      ['src/components/WatchBar.tsx', watchSrc],
      ['src/App.tsx', appSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!forbiddenNonEnglish.test(stripped), `100% English UI check passes for ${file}`);
    }

    // >=44px touch target audit in new/modified components
    const touchTargetRegex = /\b(?:min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b)/g;
    check((storyletSrc.match(touchTargetRegex) ?? []).length >= 5, 'StoryletChoiceModal enforces >=44px touch targets');
    check((scalesSrc.match(touchTargetRegex) ?? []).length >= 1, 'BattleScalesBar enforces >=44px touch target');
    check((eventSrc.match(touchTargetRegex) ?? []).length >= 5, 'EventDecisionModal enforces >=44px touch targets');
    check((watchSrc.match(touchTargetRegex) ?? []).length >= 5, 'WatchBar enforces >=44px touch targets');
  }

  return {
    assertions,
    detail:
      'Storylet vignettes + CK3 stress preview pills & threshold warnings, Wildermyth Mortal Choice (zero free revives), Autopilot zero-nag rule, EventDecisionModal stress pills, BattleScalesBar (4 stances, raids-only), WatchBar district/venue pulse & Storylet pill, lazy chunk <= 280 kB & >=44px English UI',
  };
}

export const runAllTests = runWave9StoryletBattleUiTests;
