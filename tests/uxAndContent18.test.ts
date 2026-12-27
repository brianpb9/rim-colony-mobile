import fs from 'node:fs';
import path from 'node:path';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveCopy } from '../src/game/storage';
import {
  CURATED_CHALLENGE_PRESETS,
  decodeChallengeCode,
  encodeChallengeCode,
} from '../src/game/challengeCode';
import type { BiomeType, GameState, Pawn, RoleType } from '../src/game/types';
import {
  CURRENT_CONTENT_SCHEMA_VERSION,
  MINE_PROTECTION_PROFILES,
  buildColonyConfigFromChallenge,
  buildMapPriorityAndIdleReport,
  buildPopulationGroupSummary,
  buildProgressiveHudModel,
  buildShareableTitleChallengeCode,
  classifyColonistActivityState,
  compileRealEventChronicle,
  deserializeUxAndContent18State,
  drillDownPopulationGroup,
  ensureUxAndContent18,
  evaluateMineProtectionEffect,
  explainCraftOrBuildOrder,
  explainMoodDrops,
  exportChronicleJson,
  exportChronicleMarkdown,
  getUnifiedStoryTimeline,
  migrateContentPack,
  prioritizeSingleMapEvent,
  recordCaptureSnapshot,
  recoverContentRegistry,
  resolveUnifiedStoryStep,
  restoreUxAndContent18State,
  selectMineProtection,
  selectOnMapSceneCue,
  serializeUxAndContent18State,
  setCleanCameraMode,
  toggleHudMetricDisclosure,
  toggleOrderAutomation,
  validateAndLoadContentPacks,
  verifyNoDuplicateStoryCargo,
  type ContentPackInput,
  type SceneCueCandidate,
} from '../src/game/platform/uxAndContent18';

function makeState(biome: BiomeType = 'temperate', seed = 154029): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Lantern Hollow',
    biome,
    'classic',
    'crashlanded',
    crew,
    [],
    false,
    false,
    false,
    false,
    seed
  );
  state.day = 4;
  state.hour = 11;
  state.gameTime = 420;
  state.crashPods = [];
  state.weather = { type: 'clear', endsAt: 0 };
  state.pawns = state.pawns.filter((p) => p.faction !== 'raider' && p.faction !== 'animal');
  for (const p of state.pawns) {
    if (p.faction === 'colony') {
      p.food = 80;
      p.rest = 80;
      p.mood = 72;
      p.targetMood = 72;
      p.bleeding = 0;
      p.downed = false;
      p.hp = p.maxHp;
    }
  }
  return state;
}

function addSettlers(state: GameState, targetCount: number): void {
  const rolesList: RoleType[] = ['builder', 'miner', 'grower', 'cook', 'doctor', 'researcher', 'hauler'];
  const existing = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const usedNames = new Set(existing.map((p) => p.name));
  let idx = existing.length;
  while (idx < targetCount) {
    const role = rolesList[idx % rolesList.length];
    const x = 12 + (idx % 10) * 4;
    const y = 12 + Math.floor(idx / 5) * 6;
    const p = createColonist(x, y, idx + 100, idx % 2 === 0 ? 'bow' : 'fists', usedNames);
    p.roles = {
      builder: role === 'builder',
      miner: role === 'miner',
      grower: role === 'grower',
      cook: role === 'cook',
      doctor: role === 'doctor',
      hauler: role === 'hauler',
      researcher: role === 'researcher',
    };
    p.priorities = {
      builder: role === 'builder' ? 1 : 0,
      miner: role === 'miner' ? 1 : 0,
      grower: role === 'grower' ? 1 : 0,
      cook: role === 'cook' ? 1 : 0,
      doctor: role === 'doctor' ? 1 : 0,
      hauler: role === 'hauler' ? 1 : 0,
      researcher: role === 'researcher' ? 1 : 0,
    };
    state.pawns.push(p);
    idx++;
  }
}

function placeStructure(state: GameState, x: number, y: number, type: 'bed' | 'med_bed' | 'stove' | 'campfire' | 'table' | 'horseshoe_pin' | 'heater' | 'cooler' | 'research_bench' | 'solar_panel' | 'battery'): void {
  const tile = state.tiles[y]?.[x];
  if (!tile) return;
  tile.terrain = 'dirt';
  tile.natural = 'none';
  tile.structure = { type, hp: 100, maxHp: 100 };
}

export function runUxAndContent18Tests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`uxAndContent18 assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. RF-045: Unified Story Stage + Choice + Outcome Resolver
  // =========================================================================
  {
    const s = makeState();
    const startSteel = s.resources.steel;
    const startMed = s.resources.medicine;
    const p0 = s.pawns.find((p) => p.faction === 'colony')!;

    // Stage 1 dispatch with cargo
    const r1 = resolveUnifiedStoryStep(s, {
      storyId: 'river_barge',
      stageId: 'discovered',
      title: 'Drifting River Barge',
      detail: 'A battered cargo barge washed against the south bend.',
      actorIds: [p0.id],
      cargoGrants: [{ resource: 'steel', amount: 18, grantKey: 'barge-steel-1' }],
    });
    check(r1.ok && !r1.duplicate, 'RF-045: initial story stage dispatches cleanly');
    check(s.resources.steel === startSteel + 18, 'RF-045: initial cargo granted exactly once');
    check(r1.appliedCargo.length === 1, 'RF-045: appliedCargo records 1 grant');

    // Duplicate exact dispatch blocked — zero duplicate cargo & zero duplicate history
    const r1Dup = resolveUnifiedStoryStep(s, {
      storyId: 'river_barge',
      stageId: 'discovered',
      title: 'Drifting River Barge',
      detail: 'Duplicate retry',
      actorIds: [p0.id],
      cargoGrants: [{ resource: 'steel', amount: 18, grantKey: 'barge-steel-1' }],
    });
    check(!r1Dup.ok && r1Dup.duplicate, 'RF-045: duplicate story stage dispatch is rejected');
    check(s.resources.steel === startSteel + 18, 'RF-045: duplicate dispatch does NOT re-grant steel');
    check(r1Dup.appliedCargo.length === 0, 'RF-045: duplicate dispatch applies zero cargo');

    // Stage 2: Choice + Outcome merges into the SAME unified story entry & blocks reused cargo grantKey
    const r2 = resolveUnifiedStoryStep(s, {
      storyId: 'river_barge',
      stageId: 'salvaged',
      choiceId: 'pry_sealed_crate',
      choiceLabel: 'Pry open the medical crate',
      outcomeId: 'crate_recovered',
      outcomeSummary: 'Recovered sealed field medicine without hull collapse.',
      title: 'Drifting River Barge',
      detail: 'Salvage crew recovered the sealed locker.',
      severity: 'good',
      actorIds: [p0.id],
      cargoGrants: [
        { resource: 'steel', amount: 18, grantKey: 'barge-steel-1' }, // already granted!
        { resource: 'medicine', amount: 4, grantKey: 'barge-med-1' },
        { resource: 'wood', amount: -5, grantKey: 'invalid-neg' }, // negative ignored
      ],
      completed: true,
    });
    check(r2.ok && !r2.duplicate, 'RF-045: choice+outcome step resolves cleanly');
    check(s.resources.steel === startSteel + 18, 'RF-045: reused cargo grantKey is skipped');
    check(s.resources.medicine === startMed + 4, 'RF-045: new cargo grant applied once');
    check(r2.skippedCargoKeys.includes('barge-steel-1'), 'RF-045: skippedCargoKeys reports blocked duplicate cargo');
    check(r2.entry.stages.length === 2 && r2.entry.completed, 'RF-045: stages merged into single completed story');
    check(
      (s.eventHistory ?? []).filter((e) => e.id === 'story-river_barge').length === 1,
      'RF-045: eventHistory contains exactly one merged record for the story'
    );

    const timeline = getUnifiedStoryTimeline(s);
    check(timeline.length === 1 && timeline[0].choiceId === 'pry_sealed_crate', 'RF-045: unified timeline preserves choice & outcome');
    const invariant = verifyNoDuplicateStoryCargo(s);
    check(invariant.ok, 'RF-045: duplicate cargo/dispatch invariant holds');

    // Negative: missing storyId/stageId
    const bad = resolveUnifiedStoryStep(s, { storyId: '', stageId: '', title: 'Bad', detail: '' });
    check(!bad.ok && !bad.duplicate, 'RF-045: invalid empty storyId/stageId rejected cleanly');
  }

  // =========================================================================
  // 2. RF-140: On-Map Scene Readability Director
  // =========================================================================
  {
    const s = makeState();
    const crew = s.pawns.filter((p) => p.faction === 'colony');
    crew[0].job = { type: 'build', label: 'Building Wood Wall' };
    crew[1].job = { type: 'cook', label: 'Cooking Hearth Rice Bowl' };
    crew[2].job = { type: 'socialize', label: 'Chatting by the fire' };

    const extraDup: SceneCueCandidate[] = [
      {
        id: 'dup-cue',
        topicKey: `shelter:${crew[0].id}`,
        category: 'shelter',
        headline: 'Duplicate lower-priority shelter cue',
        subline: 'Should be deduplicated.',
        actionHint: 'Ignore',
        priority: 20,
        readableWithoutProfile: true,
      },
    ];

    const d1 = selectOnMapSceneCue(s, extraDup);
    check(d1.primaryCue !== null, 'RF-140: selects a primary on-map scene cue');
    check(d1.competingCalloutCount === 1, 'RF-140: zero competing callouts (strictly 1 active cue)');
    check(d1.primaryCue!.readableWithoutProfile === true, 'RF-140: cue is readable without opening profile');
    check(d1.suppressedCount >= 2, 'RF-140: secondary and duplicate cues are suppressed');

    // Next tick in calm session — should rotate topic instead of repeating the same topic!
    s.gameTime += 5;
    const d2 = selectOnMapSceneCue(s);
    check(d2.primaryCue !== null, 'RF-140: second tick returns a scene cue');
    check(
      d2.primaryCue!.topicKey !== d1.primaryCue!.topicKey,
      'RF-140: calm session rotates to a distinct topic instead of repeating'
    );
    check(d2.repeatedTopicBlocked && d2.calmVarietyUsed, 'RF-140: flags topic repetition suppression & calm variety');

    // Critical hazard overrides cooldown immediately
    s.tiles[10][10].fire = 0.9;
    s.gridVersion = (s.gridVersion ?? 0) + 1;
    const dFire1 = selectOnMapSceneCue(s);
    check(dFire1.primaryCue?.category === 'hazard', 'RF-140: critical fire hazard takes immediate priority');
    s.gameTime += 2;
    const dFire2 = selectOnMapSceneCue(s);
    check(dFire2.primaryCue?.category === 'hazard', 'RF-140: critical hazard bypasses non-critical topic cooldown');
  }

  // =========================================================================
  // 3. RF-204: Single-Event Map Priority + Idle-Reason & Rest/Transit Classifier
  // =========================================================================
  {
    const s = makeState();
    const crew = s.pawns.filter((p) => p.faction === 'colony');
    placeStructure(s, 14, 14, 'bed');
    placeStructure(s, 16, 14, 'bed');

    // Pawn 0: walking to bed (NOT actually sleeping yet!)
    crew[0].x = 10.5;
    crew[0].y = 14.5;
    crew[0].path = [{ x: 14.5, y: 14.5 }];
    crew[0].job = { type: 'sleep', targetX: 14, targetY: 14, label: 'Walking to bed' };

    // Pawn 1: arrived at bed center (actually sleeping in bed)
    crew[1].x = 16.5;
    crew[1].y = 14.5;
    crew[1].path = [];
    crew[1].job = { type: 'sleep', targetX: 16, targetY: 14, label: 'Sleeping in Bed' };

    // Pawn 2: active transit to chop tree (NOT idle!)
    crew[2].x = 12.5;
    crew[2].y = 12.5;
    crew[2].path = [{ x: 18.5, y: 12.5 }];
    crew[2].job = { type: 'chop', targetX: 18, targetY: 12, label: 'Chopping tree' };

    const c0 = classifyColonistActivityState(s, crew[0]);
    const c1 = classifyColonistActivityState(s, crew[1]);
    const c2 = classifyColonistActivityState(s, crew[2]);

    check(c0.category === 'walking_to_bed' && !c0.isActuallySleeping && c0.isTransit, 'RF-204: distinguishes walking to bed from actually sleeping');
    check(c1.category === 'sleeping_in_bed' && c1.isActuallySleeping && !c1.isTransit, 'RF-204: recognizes pawn centered on bed as sleeping_in_bed');
    check(c2.category === 'transit_to_work' && c2.isTransit && !c2.isGenuinelyIdle, 'RF-204: distinguishes active transit-to-work from genuinely idle');

    // Genuinely idle with proven wait time
    crew[2].path = [];
    crew[2].job = { type: 'idle', label: 'Idle' };
    crew[2].idleWaitUntil = s.gameTime + 6;
    const c2IdleWait = classifyColonistActivityState(s, crew[2]);
    check(
      c2IdleWait.isGenuinelyIdle &&
        c2IdleWait.idleReasonCode === 'recovery_breather' &&
        c2IdleWait.waitSecondsRemaining === 6 &&
        c2IdleWait.nextAction.includes('6s'),
      'RF-204: genuinely idle colonist reports specific reason, proven wait time, and concrete next action'
    );

    // Genuinely idle due to no research topic
    crew[2].idleWaitUntil = 0;
    crew[2].roles.researcher = true;
    placeStructure(s, 18, 14, 'research_bench');
    s.gridVersion = (s.gridVersion ?? 0) + 1;
    s.research.activeTech = null;
    const c2NoResearch = classifyColonistActivityState(s, crew[2]);
    check(
      c2NoResearch.isGenuinelyIdle && c2NoResearch.idleReasonCode === 'no_research_topic',
      'RF-204: identifies missing research topic idle reason'
    );

    // Single-event map priority: fire + food shortage -> fire wins, secondary queued
    s.resources.meal = 0;
    s.resources.raw_food = 0;
    s.tiles[12][12].fire = 0.8;
    s.gridVersion = (s.gridVersion ?? 0) + 1;
    const report = buildMapPriorityAndIdleReport(s);
    check(report.primaryEvent?.category === 'fire', 'RF-204: prioritizes single top map event (fire over food)');
    check((report.primaryEvent?.queuedSecondaryCount ?? 0) >= 1, 'RF-204: tracks queued secondary events without clutter');
    check(report.counts.walkingToBedCount === 1 && report.counts.sleepingCount === 1 && report.counts.genuinelyIdleCount === 1, 'RF-204: accurate activity counts');

    // Hostile beats fire
    const raider: Pawn = { ...crew[0], id: 'raider-1', name: 'Raider', faction: 'raider', x: 5, y: 5 };
    s.pawns.push(raider);
    const topEvent = prioritizeSingleMapEvent(s);
    check(topEvent?.category === 'combat', 'RF-204: active hostile outranks fire');
  }

  // =========================================================================
  // 4. RF-216: Mood-Drop Root-Cause Explainer
  // =========================================================================
  {
    const s = makeState('tundra');
    const crew = s.pawns.filter((p) => p.faction === 'colony');
    const p = crew[0];
    const rival = crew[1];

    s.weather = { type: 'cold_snap', endsAt: s.gameTime + 200 };
    s.eventHistory = [
      {
        id: 'ev-dark-1',
        day: 3,
        hour: 22,
        severity: 'warn',
        title: 'Lantern Outage',
        detail: 'Worked in darkness after torches burned out.',
        actorIds: [p.id],
      },
    ];
    p.food = 12;
    p.rest = 18;
    p.joy = 20;
    p.social = 25;
    p.comfort = 22;
    p.hp = 45;
    p.bleeding = 0.4;
    p.illness = { name: 'Frost Flu', severity: 0.4, immunity: 0.2 };
    p.mood = 24;
    p.targetMood = 18;
    p.thoughts = [
      { id: 'dark_work', label: 'Worked in darkness', moodDelta: -6, expiresAt: s.gameTime + 60 },
      { id: 'nice_meal', label: 'Good meal', moodDelta: 5, expiresAt: s.gameTime + 60 }, // positive ignored
    ];
    p.memories = [
      {
        id: 'mem-grief-1',
        eventId: 'ev-fallen-1',
        kind: 'grief',
        day: 3,
        otherName: 'Kael',
        moodDelta: -12,
        opinionDelta: 0,
        expiresAt: s.gameTime + 300,
        summary: 'Mourning the loss of Kael',
      },
    ];
    s.relationships = {
      [p.id]: {
        [rival.id]: { opinion: -60, status: 'rival', lastInteractAt: s.gameTime, sharedEvents: 2 },
      },
    };

    const moodReport = explainMoodDrops(s, p);
    check(moodReport.allCausesMapped, 'RF-216: every negative mood cause maps to source & recovery action');
    check(moodReport.causes.length >= 9, `RF-216: captures thoughts, memories, needs, weather, pain/illness, and rivals (got ${moodReport.causes.length})`);
    check(moodReport.totalNegativeDelta < -60, 'RF-216: sums negative mood impact');
    check(moodReport.causes.some((c) => c.category === 'weather' && c.id === 'weather:cold_snap'), 'RF-216: includes cold_snap weather cause');
    check(moodReport.causes.some((c) => c.category === 'relationship' && c.label.includes(rival.name)), 'RF-216: includes rival relationship cause');
    check(moodReport.causes.some((c) => c.sourceEventId === 'ev-fallen-1'), 'RF-216: links memory cause back to sourceEventId');
    check(moodReport.causes.every((c) => c.delta < 0), 'RF-216: excludes positive mood thoughts from drop causes');
    check(moodReport.primaryCause?.delta === moodReport.causes[0].delta, 'RF-216: primaryCause is the largest mood drop');
  }

  // =========================================================================
  // 5. RF-245 & RF-318: Versioned Content-Pack & Schema Registry
  // =========================================================================
  {
    const s = makeState();
    const initialWood = s.resources.wood;

    // Legacy v1 pack (backward compatibility migration -> v2)
    const legacyV1Pack: ContentPackInput = {
      packId: 'frontier-v1-pack',
      version: '1.0.0',
      schemaVersion: 1,
      loadOrder: 20,
      materials: [{ id: 'peat', name: 'Peat Brick', maxStack: 300, value: 4, tags: ['fuel'] }],
      recipes: [{ id: 'peat_stew', name: 'Peat-Smoked Stew', cost: { raw_food: 3 }, yield: 2, duration: 4.5 }],
      structures: [{ id: 'peat_kiln', name: 'Peat Kiln', hp: 180, work: 5, cost: { stone: 10 } }],
      stories: [{ id: 'peat_bog_story', title: 'Sunken Peat Bog', triggerDay: 3, stages: ['found', 'harvested'] }],
    };

    // Dependent v2 pack
    const v2DepPack: ContentPackInput = {
      packId: 'frontier-v2-expansion',
      version: '2.1.0',
      schemaVersion: 2,
      loadOrder: 10, // lower loadOrder, yet dependsOn frontier-v1-pack -> MUST load AFTER v1 pack!
      dependsOn: ['frontier-v1-pack'],
      materials: [{ id: 'charcoal', name: 'Charcoal', stackLimit: 250, baseValue: 7, tags: ['fuel'] }],
    };

    // Future v3 pack (forward compatibility)
    const futureV3Pack: ContentPackInput = {
      packId: 'future-v3-pack',
      version: '3.0.0',
      schemaVersion: 3,
      loadOrder: 30,
      materials: [
        {
          id: 'aerogel',
          name: 'Frontier Aerogel',
          stackLimit: 50,
          baseValue: 45,
          tags: ['insulation'],
          thermalRValue: 9.5, // unknown future v3 field
        },
      ],
    };

    // Test deterministic load order regardless of input permutation!
    const snapA = validateAndLoadContentPacks(s, [futureV3Pack, v2DepPack, legacyV1Pack]);
    const snapB = validateAndLoadContentPacks(s, [legacyV1Pack, futureV3Pack, v2DepPack]);
    check(
      JSON.stringify(snapA.loadOrder) === JSON.stringify(snapB.loadOrder),
      'RF-245/318: load order is deterministic across different input orders'
    );
    check(
      snapA.loadOrder.indexOf('frontier-v1-pack') < snapA.loadOrder.indexOf('frontier-v2-expansion'),
      'RF-245/318: topological dependsOn respected even when dependent has smaller loadOrder'
    );
    check(snapA.coreSchemaVersion === CURRENT_CONTENT_SCHEMA_VERSION, 'RF-318: registry targets current schema v2');
    check(snapA.materials.peat?.stackLimit === 300 && snapA.materials.peat?.baseValue === 4, 'RF-318: v1 material migrated maxStack/value -> stackLimit/baseValue');
    check(snapA.recipes.peat_stew?.outputAmount === 2 && snapA.recipes.peat_stew?.workSeconds === 4.5, 'RF-318: v1 recipe migrated cost/yield/duration');
    check(snapA.structures.peat_kiln?.maxHp === 180, 'RF-318: v1 structure migrated hp -> maxHp');
    check(snapA.stories.peat_bog_story?.minDay === 3, 'RF-318: v1 story migrated triggerDay -> minDay');
    check(snapA.migratedCount === 1 && snapA.forwardCompatCount === 1, 'RF-318: tracks legacy migration & forward-compat counts');
    check(
      snapA.materials.aerogel?._forwardExtensions?.thermalRValue === 9.5,
      'RF-318: v3 future pack preserves forward extension fields without crashing'
    );

    // Conflict validation: non-override colliding pack quarantined, explicit override allowed
    const collidingPack: ContentPackInput = {
      packId: 'bad-collision',
      version: '1.0.0',
      schemaVersion: 2,
      materials: [{ id: 'wood', name: 'Hijacked Wood', stackLimit: 10, baseValue: 99 }],
    };
    const overridePack: ContentPackInput = {
      packId: 'balance-override',
      version: '1.0.0',
      schemaVersion: 2,
      overrides: true,
      materials: [{ id: 'wood', name: 'Seasoned Timber', stackLimit: 600, baseValue: 3, tags: ['fuel'] }],
    };
    const circularA: ContentPackInput = { packId: 'cycle-a', version: '1.0.0', schemaVersion: 2, dependsOn: ['cycle-b'] };
    const circularB: ContentPackInput = { packId: 'cycle-b', version: '1.0.0', schemaVersion: 2, dependsOn: ['cycle-a'] };
    const missingDep: ContentPackInput = { packId: 'orphan-pack', version: '1.0.0', schemaVersion: 2, dependsOn: ['does-not-exist'] };

    const conflictSnap = validateAndLoadContentPacks(s, [
      legacyV1Pack,
      collidingPack,
      overridePack,
      circularA,
      circularB,
      missingDep,
      { broken: true },
    ]);
    check(conflictSnap.disabledPackIds.includes('bad-collision'), 'RF-245: non-override ID conflict pack is quarantined');
    check(conflictSnap.activePackIds.includes('balance-override'), 'RF-245: explicit overrides=true pack loads cleanly');
    check(conflictSnap.materials.wood.name === 'Seasoned Timber', 'RF-245: explicit override updates definition');
    check(conflictSnap.disabledPackIds.includes('cycle-a') && conflictSnap.disabledPackIds.includes('cycle-b'), 'RF-245: circular dependency packs rejected');
    check(conflictSnap.disabledPackIds.includes('orphan-pack'), 'RF-245: missing dependency pack rejected');
    check(s.resources.wood === initialWood, 'RF-245: bad packs never corrupt save resources');

    // Recovery restores last healthy snapshot
    const recovered = recoverContentRegistry(s);
    check(recovered.activePackIds.includes('frontier-v1-pack') && !recovered.disabledPackIds.includes('bad-collision'), 'RF-245: recoverContentRegistry restores previous healthy snapshot');

    // Negative direct migration check
    const badMig = migrateContentPack(null);
    check(!badMig.ok && badMig.issues[0].code === 'INVALID_PACK', 'RF-318: migrateContentPack rejects null/corrupt input');
  }

  // =========================================================================
  // 6. RF-273: Mine-Shoring / Underground Protection Selector
  // =========================================================================
  {
    const s = makeState('tundra');
    const miner = s.pawns.find((p) => p.faction === 'colony')!;
    s.resources.wood = 50;
    s.resources.steel = 40;
    s.resources.stone = 30;
    s.wardrobe = { version: 1, fiber: 4, cloth: 6, serial: 0, shelf: [] };

    // Equip Miner's Armor (5 real cloth)
    const eqArmor = selectMineProtection(s, miner.id, 'miners_armor', 'deep');
    check(eqArmor.ok && s.wardrobe.cloth === 1, 'RF-273: Miner’s armor debits 5 real cloth atomically');

    // Mining vs off-role protection difference
    const whileMining = evaluateMineProtectionEffect(s, miner, { isMining: true, depth: 'deep' });
    const offRole = evaluateMineProtectionEffect(s, miner, { isMining: false, depth: 'deep' });
    check(
      whileMining.miningSpeedMult === 1.18 && whileMining.effectiveDamageReduction === 0.25,
      'RF-273: Miner’s armor grants +18% mining speed and 25% damage reduction while mining'
    );
    check(
      offRole.miningSpeedMult === 1.0 && offRole.effectiveDamageReduction === 0.1,
      'RF-273: off-role grants 10% damage reduction and no mining speed bonus'
    );

    // Non-stacking with body armor (Composite Vest = 0.35): NEVER stacks to 0.60!
    miner.hasArmor = true;
    const withVest = evaluateMineProtectionEffect(s, miner, { isMining: true, depth: 'deep' });
    check(
      withVest.effectiveDamageReduction === 0.35 && withVest.stackedWithBodyArmor === false,
      'RF-273: mining protection NEVER stacks with Composite Vest body armor'
    );
    miner.hasArmor = false;

    // Deep bolting in tundra: real steel+wood debit and major cave-in risk drop
    const baseEval = evaluateMineProtectionEffect(makeState('tundra'), miner, { isMining: true, depth: 'abyssal' });
    const eqBolt = selectMineProtection(s, miner.id, 'deep_bolting', 'abyssal');
    check(eqBolt.ok && s.resources.steel === 22 && s.resources.wood === 40, 'RF-273: deep_bolting debits 18 steel and 10 wood');
    const boltEval = evaluateMineProtectionEffect(s, miner, { isMining: true, depth: 'abyssal' });
    check(
      boltEval.effectiveCaveInRisk < baseEval.baseCaveInRisk * 0.25 && boltEval.miningYieldMult === 1.28,
      'RF-273: deep_bolting slashes abyssal tundra cave-in risk and boosts yield'
    );

    // Unequipping removes bonus cleanly
    const unequip = selectMineProtection(s, miner.id, 'none');
    check(unequip.ok, 'RF-273: unequipping protection succeeds');
    const afterUnequip = evaluateMineProtectionEffect(s, miner, { isMining: true, depth: 'abyssal' });
    check(
      afterUnequip.miningSpeedMult === 1.0 &&
        afterUnequip.miningYieldMult === 1.0 &&
        afterUnequip.effectiveDamageReduction === 0,
      'RF-273: bonuses vanish immediately when unequipped'
    );

    // Negative: insufficient materials rejected with zero mutation
    s.wardrobe.cloth = 2;
    const failCloth = selectMineProtection(s, miner.id, 'miners_armor');
    check(!failCloth.ok && s.wardrobe.cloth === 2, 'RF-273: insufficient cloth fails atomically without debit');
    check(Object.keys(MINE_PROTECTION_PROFILES).length === 5, 'RF-273: 5 mine protection profiles registered');
  }

  // =========================================================================
  // 7. RF-275: Scalable Population Group Summaries (3 / 8 / 20+)
  // =========================================================================
  {
    // 3 colonists -> small_camp
    const s3 = makeState();
    const sum3 = buildPopulationGroupSummary(s3);
    check(sum3.totalPopulation === 3 && sum3.scaleTier === 'small_camp', 'RF-275: 3 colonists -> small_camp');

    // 8 colonists -> growing_settlement
    const s8 = makeState();
    addSettlers(s8, 8);
    const sum8 = buildPopulationGroupSummary(s8);
    check(sum8.totalPopulation === 8 && sum8.scaleTier === 'growing_settlement', 'RF-275: 8 colonists -> growing_settlement');

    // 20 colonists -> large_colony with struggling drill-down & district comparison
    const s20 = makeState('tundra');
    addSettlers(s20, 20);
    const targetPawn = s20.pawns.filter((p) => p.faction === 'colony')[7];
    targetPawn.mood = 20;
    targetPawn.food = 15;
    targetPawn.rest = 18;
    const sum20 = buildPopulationGroupSummary(s20);
    check(sum20.totalPopulation === 20 && sum20.scaleTier === 'large_colony', 'RF-275: 20 colonists -> large_colony');
    check(sum20.strugglingSettlers.some((st) => st.pawnId === targetPawn.id), 'RF-275: identifies struggling settler at 20 population');
    check(sum20.districts.length >= 2, 'RF-275: compares multiple districts on one screen');
    check(sum20.serviceGaps.some((g) => g.service === 'beds' && g.deficit > 0), 'RF-275: detects bed deficit at 20 population');
    check(sum20.bottlenecks.length > 0, 'RF-275: reports concrete colony bottlenecks');

    const drill = drillDownPopulationGroup(s20, sum20, 'struggling');
    check(
      drill.group?.groupId === 'struggling' && drill.members.some((m) => m.pawnId === targetPawn.id),
      'RF-275: drillDownPopulationGroup opens directly to struggling colonists'
    );
    const missingDrill = drillDownPopulationGroup(s20, sum20, 'nonexistent-group');
    check(missingDrill.group === null && missingDrill.members.length === 0, 'RF-275: unknown group drill-down returns safe empty result');
  }

  // =========================================================================
  // 8. RF-296: Craft/Build Requirement Explainer & Automation Preservation
  // =========================================================================
  {
    const s = makeState();
    const actor = s.pawns.find((p) => p.faction === 'colony')!;
    s.resources.wood = 2;
    s.resources.stone = 20;
    s.resources.steel = 10;
    s.wardrobe = { version: 1, fiber: 10, cloth: 1, serial: 0, shelf: [] };
    s.autoRebuild = true;
    toggleOrderAutomation(s, { kitchenAuto: true, kitchenPaused: false, autoRebuild: true });

    // Build Wood Wall missing 3 wood, stone substitute can cover
    const buildExp = explainCraftOrBuildOrder(s, { kind: 'build', targetId: 'wood_wall', actorId: actor.id });
    check(buildExp.valid && !buildExp.canExecuteNow && buildExp.canExecuteWithSubstitutes, 'RF-296: detects missing wood and valid stone substitute');
    check(buildExp.requirements[0].missing === 3 && buildExp.estimatedDurationSeconds > 0, 'RF-296: reports exact missing amount & duration');
    check(buildExp.expectedOutput.includes('Wood Wall'), 'RF-296: reports expected output');
    check(buildExp.automationPreserved && buildExp.automationState.autoRebuild && buildExp.automationState.kitchenAuto, 'RF-296: preserves automation toggle state');

    // Tailor Miner's Armor missing 4 cloth, 10 fiber (2:1) covers missing!
    const tailorExp = explainCraftOrBuildOrder(s, { kind: 'tailor', targetId: 'mining' });
    check(tailorExp.valid && !tailorExp.canExecuteNow && tailorExp.canExecuteWithSubstitutes, 'RF-296: fiber 2:1 substitute covers missing cloth for tailoring');

    // Weapon Bolt Rifle missing steel & wood
    const weaponExp = explainCraftOrBuildOrder(s, { kind: 'craft_weapon', targetId: 'rifle' });
    check(weaponExp.valid && !weaponExp.canExecuteNow && weaponExp.missingSummary.includes('steel'), 'RF-296: weapon explainer shows missing steel');

    // Cook stew
    const cookExp = explainCraftOrBuildOrder(s, { kind: 'cook', targetId: 'stew', actorId: actor.id });
    check(cookExp.valid && cookExp.expectedOutput.includes('Hunter'), 'RF-296: kitchen recipe explainer reports dish output & duration');

    // Toggle automation without breaking explanations
    const toggled = toggleOrderAutomation(s, { kitchenAuto: false, kitchenPaused: true, autoRebuild: false });
    check(!toggled.kitchenAuto && toggled.kitchenPaused && !toggled.autoRebuild, 'RF-296: toggleOrderAutomation updates switches cleanly');
    const afterToggle = explainCraftOrBuildOrder(s, { kind: 'build', targetId: 'wood_wall' });
    check(!afterToggle.automationState.autoRebuild && afterToggle.automationState.kitchenPaused, 'RF-296: explanation reflects preserved toggled automation state');

    // Negative: unknown target
    const badOrder = explainCraftOrBuildOrder(s, { kind: 'build', targetId: 'nonexistent_tower' });
    check(!badOrder.valid && !badOrder.canExecuteNow, 'RF-296: invalid craft/build target handled gracefully');
  }

  // =========================================================================
  // 9. RF-314: Real-Event Chronicle Compiler, Exporter & Clean-Camera Mode
  // =========================================================================
  {
    const s = makeState();
    s.eventHistory = [];
    for (const p of s.pawns) p.memories = [];
    s.memorials = [];

    // Empty state -> zero fabricated events!
    const emptyChron = compileRealEventChronicle(s);
    check(emptyChron.entries.length === 0, 'RF-314: chronicle never fabricates fake events when empty');

    // Record real events + clean-camera before/after snapshots
    const camOn = setCleanCameraMode(s, { hideHudForCapture: true, captureMode: 'before_after', showEmotionTags: true });
    check(camOn.hideHudForCapture && camOn.captureMode === 'before_after', 'RF-314: clean-camera mode sets hideHudForCapture=true');

    const beforeSnap = recordCaptureSnapshot(s, 'Before Dorm Build');
    s.stats.structuresBuilt += 12;
    s.day = 6;
    resolveUnifiedStoryStep(s, {
      storyId: 'first_hearth',
      stageId: 'lit',
      outcomeId: 'warm_night',
      outcomeSummary: 'Crew gathered around the completed hearth.',
      title: 'First Hearth Lit',
      detail: 'Timber dorm completed before dusk.',
      severity: 'good',
      completed: true,
    });
    const afterSnap = recordCaptureSnapshot(s, 'After Dorm Build');
    check(afterSnap.structuresBuilt === beforeSnap.structuresBuilt + 12, 'RF-314: before/after snapshot captures real camp growth');

    const chron = compileRealEventChronicle(s);
    check(chron.entries.length === 1 && chron.entries[0].verifiedReal, 'RF-314: compiled chronicle contains real recorded event');
    check(chron.beforeAfterSnapshots.length === 2, 'RF-314: compiled chronicle attaches before/after snapshots');

    const jsonOut = exportChronicleJson(chron);
    const parsedJson = JSON.parse(jsonOut) as { colonyName: string; entries: unknown[] };
    check(parsedJson.colonyName === s.colonyName && parsedJson.entries.length === 1, 'RF-314: JSON export round-trips cleanly');

    const mdOut = exportChronicleMarkdown(chron);
    check(
      mdOut.includes(`# ${s.colonyName}`) &&
        mdOut.includes('First Hearth Lit') &&
        mdOut.includes('Before Dorm Build') &&
        mdOut.includes('After Dorm Build'),
      'RF-314: Markdown export includes header, timeline, and clean-camera snapshots'
    );

    const camOff = setCleanCameraMode(s, { hideHudForCapture: false });
    check(!camOff.hideHudForCapture && camOff.captureMode === 'off', 'RF-314: clean-camera mode exits cleanly');
  }

  // =========================================================================
  // 10. RF-316: Progressive-Disclosure HUD Model
  // =========================================================================
  {
    const s = makeState();
    const hud1 = buildProgressiveHudModel(s);
    check(
      hud1.primaryMetrics.map((m) => m.id).join(',') === 'food,health,shelter,mood',
      'RF-316: primary survival needs surfaced first in exact order'
    );
    check(hud1.secondaryMetrics.length === 4, 'RF-316: secondary metrics separated cleanly');
    check(hud1.primaryMetrics.every((m) => !m.expanded), 'RF-316: metrics start collapsed by default');
    check(
      [...hud1.primaryMetrics, ...hud1.secondaryMetrics].every(
        (m) => m.cause.length > 0 && m.actionLabel.length > 0 && m.detailLines.length > 0 && m.ariaSummary.length > 0
      ),
      'RF-316: every key metric provides cause, action, expandable detail, and screen-reader summary'
    );
    check(hud1.mapAccessibilitySummary.includes(s.colonyName), 'RF-316: provides map screen-reader accessibility summary');

    // Tap to expand 'food' and 'mood'
    toggleHudMetricDisclosure(s, 'food');
    toggleHudMetricDisclosure(s, 'mood');
    const hud2 = buildProgressiveHudModel(s);
    check(
      hud2.primaryMetrics.find((m) => m.id === 'food')?.expanded === true &&
        hud2.primaryMetrics.find((m) => m.id === 'mood')?.expanded === true &&
        hud2.primaryMetrics.find((m) => m.id === 'shelter')?.expanded === false,
      'RF-316: tap-to-expand toggles only selected metrics'
    );

    // Tap again to collapse 'food'
    toggleHudMetricDisclosure(s, 'food');
    const hud3 = buildProgressiveHudModel(s);
    check(hud3.primaryMetrics.find((m) => m.id === 'food')?.expanded === false, 'RF-316: second tap collapses metric');
  }

  // =========================================================================
  // 11. RF-315: TitleDashboard.tsx Challenge Code Wiring + Privacy + UI Guards
  // =========================================================================
  {
    const s = makeState('desert', 731904);
    s.colonyName = 'SUPER_SECRET_PRIVATE_COLONY_NAME';
    s.pawns[0].name = 'PrivateAgentZero';
    s.eventLog = ['API_KEY_SECRET_NOTE_999'];

    const activeShare = buildShareableTitleChallengeCode(s);
    const decodedActive = decodeChallengeCode(activeShare);
    check(decodedActive.ok && decodedActive.config?.biome === 'desert' && decodedActive.config.seed === 731904, 'RF-315: TitleDashboard share code encodes active colony seed & biome');
    check(
      !activeShare.includes('SECRET') && !activeShare.includes('PrivateAgentZero') && !activeShare.includes('API_KEY'),
      'RF-315: TitleDashboard share code NEVER leaks colony names, settler names, or private notes'
    );

    const defaultShare = buildShareableTitleChallengeCode(null);
    check(decodeChallengeCode(defaultShare).ok, 'RF-315: TitleDashboard default starter share code is valid');

    // Every curated preset converts cleanly into a runnable ColonyConfig
    for (const preset of CURATED_CHALLENGE_PRESETS) {
      const cfg = buildColonyConfigFromChallenge(preset.config, preset.name);
      check(
        cfg.biome === preset.config.biome &&
          cfg.difficulty === preset.config.difficulty &&
          cfg.scenario === preset.config.scenario &&
          cfg.landingSeed === preset.config.seed &&
          cfg.crew.length >= 1,
        `RF-315: preset "${preset.id}" converts into valid ColonyConfig`
      );
    }

    // Tampered / invalid codes rejected with clear English errors
    const validCode = encodeChallengeCode({ seed: 123456, biome: 'tundra', difficulty: 'merciless', scenario: 'lost_tribe' });
    const tampered = validCode.slice(0, -1) + (validCode.endsWith('0') ? '1' : '0');
    const tamperedRes = decodeChallengeCode(tampered);
    check(!tamperedRes.ok && Boolean(tamperedRes.error?.includes('Checksum')), 'RF-315: tampered checksum code rejected with clear English message');
    check(!decodeChallengeCode('NOT-A-VALID-CODE').ok, 'RF-315: malformed code rejected');

    // Static contract audit on src/components/TitleDashboard.tsx
    const root = process.cwd();
    const titleSrc = fs.readFileSync(path.join(root, 'src', 'components', 'TitleDashboard.tsx'), 'utf8');
    check(titleSrc.includes('encodeChallengeCode') && titleSrc.includes('decodeChallengeCode'), 'RF-315: TitleDashboard imports encode/decodeChallengeCode');
    check(titleSrc.includes('CURATED_CHALLENGE_PRESETS'), 'RF-315: TitleDashboard wires curated challenge presets');
    check(titleSrc.includes('onContinueSlot') && titleSrc.includes('onStartNewColony'), 'RF-315: TitleDashboard preserves existing props');
    check(titleSrc.includes('Play now') && titleSrc.includes('Continue') && titleSrc.includes('Customize colony') && titleSrc.includes('All colonies'), 'RF-315: TitleDashboard preserves Play now, Continue, Customize, and Save Slots');
    check(titleSrc.includes('Challenge code') && titleSrc.includes('role="alert"'), 'RF-315: TitleDashboard renders English Challenge code UI and alert feedback');
    check(titleSrc.includes('min-h-[44px]') && titleSrc.includes('minHeight: 44'), 'RF-315: TitleDashboard enforces >=44px touch targets');

    const stripped = titleSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const forbiddenNonEnglish =
      /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;
    check(!forbiddenNonEnglish.test(stripped), 'RF-315: TitleDashboard remains 100% English UI');
  }

  // =========================================================================
  // 12. Save/Reload Round-Trip & Corrupt Payload Negative Tests
  // =========================================================================
  {
    const s = makeState('temperate', 555777);
    s.colonyId = 'test-ux-content-18-slot';
    const p0 = s.pawns.find((p) => p.faction === 'colony')!;
    s.resources.wood = 80;

    resolveUnifiedStoryStep(s, {
      storyId: 'save_roundtrip_story',
      stageId: 'done',
      outcomeId: 'ok',
      title: 'Saved Story',
      detail: 'Persisted across save/reload.',
      cargoGrants: [{ resource: 'silver', amount: 25, grantKey: 'save-silver-25' }],
      completed: true,
    });
    selectMineProtection(s, p0.id, 'timber_shoring', 'shallow');
    setCleanCameraMode(s, { hideHudForCapture: true, captureMode: 'photo' });
    recordCaptureSnapshot(s, 'Saved Snapshot');
    toggleHudMetricDisclosure(s, 'shelter');
    validateAndLoadContentPacks(s, [
      { packId: 'saved-pack', version: '1.0.0', schemaVersion: 2, materials: [{ id: 'amber', name: 'Amber', stackLimit: 50, baseValue: 20 }] },
    ]);

    // Direct JSON serialize/deserialize round-trip
    const serialized = serializeUxAndContent18State(s);
    const deserialized = deserializeUxAndContent18State(serialized);
    check(deserialized !== null && deserialized.stories.save_roundtrip_story?.completed === true, 'Serialization: JSON deserialize preserves story state');
    check(deserialized?.mineProtection[p0.id]?.profileId === 'timber_shoring', 'Serialization: JSON deserialize preserves mine protection');
    check(deserialized?.capture.hideHudForCapture === true && deserialized.capture.snapshots.length === 1, 'Serialization: JSON deserialize preserves clean-camera state');
    check(deserialized?.hudDisclosure.expandedMetricIds.includes('shelter') === true, 'Serialization: JSON deserialize preserves HUD disclosure');

    // Corrupt / malformed payload negative checks
    check(deserializeUxAndContent18State('') === null, 'Negative: empty string returns null');
    check(deserializeUxAndContent18State('{corrupt json') === null, 'Negative: corrupt JSON returns null');
    check(deserializeUxAndContent18State('{"version":999}') === null, 'Negative: unknown version returns null');

    const freshTarget = makeState();
    check(!restoreUxAndContent18State(freshTarget, '{bad'), 'Negative: restoreUxAndContent18State rejects corrupt payload');
    check(restoreUxAndContent18State(freshTarget, serialized), 'Serialization: restoreUxAndContent18State restores valid snapshot');
    check(ensureUxAndContent18(freshTarget).cargoGrantRegistry['save-silver-25']?.amount === 25, 'Serialization: restored cargo registry blocks replay grant');

    // Real storage saveCopy / loadSaveSlot round-trip (ensure localStorage exists when run standalone in Node)
    let installedMockStorage = false;
    if (typeof (globalThis as { localStorage?: unknown }).localStorage === 'undefined') {
      const store = new Map<string, string>();
      (globalThis as { localStorage?: Storage }).localStorage = {
        get length() {
          return store.size;
        },
        clear() {
          store.clear();
        },
        getItem(k: string) {
          return store.has(k) ? store.get(k)! : null;
        },
        key(i: number) {
          return Array.from(store.keys())[i] ?? null;
        },
        removeItem(k: string) {
          store.delete(k);
        },
        setItem(k: string, v: string) {
          store.set(k, String(v));
        },
      };
      installedMockStorage = true;
    }

    try {
      const saveRes = saveCopy(s);
      check(saveRes.result.ok, `Storage: saveCopy succeeds with uxContent18 attached (${saveRes.result.error ?? 'ok'})`);
      const savedId = saveRes.copy.colonyId!;
      const reloaded = loadSaveSlot(savedId);
      check(reloaded !== null, 'Storage: loadSaveSlot returns saved colony');
      if (reloaded) {
        const reloadedMod = ensureUxAndContent18(reloaded);
        check(reloadedMod.stories.save_roundtrip_story?.completed === true, 'Storage round-trip: unified story persists');
        check(reloadedMod.mineProtection[p0.id]?.profileId === 'timber_shoring', 'Storage round-trip: mine protection persists');
        check(reloadedMod.capture.hideHudForCapture === true, 'Storage round-trip: hideHudForCapture persists');
        check(reloadedMod.hudDisclosure.expandedMetricIds.includes('shelter'), 'Storage round-trip: HUD disclosure persists');
        check(reloadedMod.contentRegistry.activeSnapshot?.materials.amber?.name === 'Amber', 'Storage round-trip: content registry persists');
        const replay = resolveUnifiedStoryStep(reloaded, {
          storyId: 'save_roundtrip_story',
          stageId: 'done',
          outcomeId: 'ok',
          title: 'Saved Story',
          detail: 'Replay after reload',
          cargoGrants: [{ resource: 'silver', amount: 25, grantKey: 'save-silver-25' }],
        });
        check(!replay.ok && replay.duplicate, 'Storage round-trip: duplicate story dispatch still blocked after reload');
      }
      deleteSaveSlot(savedId);
    } finally {
      if (installedMockStorage) {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    }
  }

  return {
    assertions,
    detail: 'All 11 1.8.0 UX & Content Platform RFs (RF-045, RF-140, RF-204, RF-216, RF-245, RF-273, RF-275, RF-296, RF-314, RF-316, RF-318) + RF-315 TitleDashboard wiring + save/reload verified',
  };
}

export const runAllTests = runUxAndContent18Tests;

// Allow direct invocation via tsx
const isDirect = process.argv[1] && process.argv[1].includes('uxAndContent18.test');
if (isDirect) {
  const result = runUxAndContent18Tests();
  console.log(`PASS uxAndContent18: ${result.assertions} assertions — ${result.detail}`);
}
