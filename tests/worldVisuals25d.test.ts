import { markGridDirty } from '../src/game/colonyIndex';
import { TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  MAX_ON_MAP_RELATIONSHIP_CUES,
  MIN_RELATIONSHIP_CUE_SPACING_TILES,
  buildOnMapRelationshipCues,
  computeColonistVisualProfile,
  computeConstructionStage,
  computeNightDarkness,
  computeNightLightingMetrics,
  computePetVisualProfile,
  computeTreeWindSway,
  renderGame,
} from '../src/game/renderer';
import type { GameState, Pawn, RelationEdge } from '../src/game/types';

function makeTestCamp(colonistCount = 3, seed = 25025): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Frontier Watch',
    'temperate',
    'chill',
    'crashlanded',
    crew,
    [],
    false,
    false,
    false,
    false,
    seed
  );

  // Clear tiles to deterministic open grass for controlled visual tests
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

  state.groundItems = [];
  state.crashPods = [];
  state.projectiles = [];
  state.particles = [];
  state.decals = [];
  state.relationships = {};
  state.gameTime = 42.5;
  state.day = 3;
  state.hour = 13;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;

  const baseColonists = state.pawns.filter((p) => p.faction === 'colony');
  const template = baseColonists[0];
  const colonists: Pawn[] = [];

  for (let i = 0; i < colonistCount; i++) {
    const src = baseColonists[i] ?? template;
    const col = i % 5;
    const row = Math.floor(i / 5);
    const clone: Pawn = {
      ...src,
      id: `col_${i + 1}`,
      name: `Colonist ${i + 1}`,
      faction: 'colony',
      x: 10.5 + col * 5.2,
      y: 10.5 + row * 5.2,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 90,
      rest: 90,
      mood: 75,
      mentalBreakUntil: 0,
      illness: null,
      scars: [],
      worn: undefined,
      workGear: undefined,
      hasArmor: false,
      familyIds: [],
      owedLifeTo: undefined,
      awayOnExpeditionId: null,
      speechBubble: null,
      path: [],
      job: { type: 'idle', label: 'Idle' },
      skills: { ...src.skills },
      roles: { ...src.roles },
      thoughts: [],
    };
    colonists.push(clone);
  }

  state.pawns = colonists;
  markGridDirty(state);
  return state;
}

function setMutualRel(
  state: GameState,
  aId: string,
  bId: string,
  opinion: number,
  status: RelationEdge['status']
) {
  state.relationships ??= {};
  state.relationships[aId] ??= {};
  state.relationships[bId] ??= {};
  const edge: RelationEdge = { opinion, status, lastInteractAt: state.gameTime, sharedEvents: 3 };
  state.relationships[aId][bId] = { ...edge };
  state.relationships[bId][aId] = { ...edge };
}

function createStrictFiniteCanvasContext() {
  const nonFiniteCalls: string[] = [];
  let drawCalls = 0;

  const assertArgsFinite = (name: string, args: unknown[]) => {
    drawCalls++;
    for (let i = 0; i < args.length; i++) {
      const v = args[i];
      if (typeof v === 'number' && !Number.isFinite(v)) {
        nonFiniteCalls.push(`${name}(arg[${i}]=${String(v)})`);
      }
    }
  };

  const gradient = () => ({ addColorStop() {} });
  const target: Record<string, unknown> = {
    createLinearGradient: (...args: unknown[]) => {
      assertArgsFinite('createLinearGradient', args);
      return gradient();
    },
    createRadialGradient: (...args: unknown[]) => {
      assertArgsFinite('createRadialGradient', args);
      return gradient();
    },
    measureText: (text: string) => ({ width: String(text).length * 6 }),
    translate: (...args: unknown[]) => assertArgsFinite('translate', args),
    rotate: (...args: unknown[]) => assertArgsFinite('rotate', args),
    scale: (...args: unknown[]) => assertArgsFinite('scale', args),
    arc: (...args: unknown[]) => assertArgsFinite('arc', args),
    ellipse: (...args: unknown[]) => assertArgsFinite('ellipse', args),
    moveTo: (...args: unknown[]) => assertArgsFinite('moveTo', args),
    lineTo: (...args: unknown[]) => assertArgsFinite('lineTo', args),
    quadraticCurveTo: (...args: unknown[]) => assertArgsFinite('quadraticCurveTo', args),
    fillRect: (...args: unknown[]) => assertArgsFinite('fillRect', args),
    strokeRect: (...args: unknown[]) => assertArgsFinite('strokeRect', args),
    roundRect: (...args: unknown[]) => assertArgsFinite('roundRect', args),
    fillText: (...args: unknown[]) => assertArgsFinite('fillText', args),
    strokeText: (...args: unknown[]) => assertArgsFinite('strokeText', args),
  };

  const ctx = new Proxy(target, {
    get: (obj, key) => (key in obj ? obj[key as string] : () => {}),
  }) as unknown as CanvasRenderingContext2D;

  return { ctx, nonFiniteCalls, getDrawCalls: () => drawCalls };
}

export async function runWorldVisuals25dTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`worldVisuals25d failed: ${label}`);
    assertions++;
  };

  // ---------------------------------------------------------------------------
  // 1. Expressive Colonist Visual Profiles (Coat, Parka, Vest, WorkGear, Injured, Working, Idle)
  // ---------------------------------------------------------------------------
  {
    const s = makeTestCamp(7);
    const [pIdle, pCoat, pParka, pVest, pMiner, pInjured, pWorker] = s.pawns;

    pCoat.worn = {
      id: 'coat_1',
      maker: 'col_1',
      madeFor: pCoat.id,
      tint: '#6b4c35',
      condition: 100,
      pattern: 'coat',
    };
    pParka.worn = {
      id: 'parka_1',
      maker: 'col_1',
      madeFor: pParka.id,
      tint: '#355c7d',
      condition: 100,
      pattern: 'parka',
    };
    pVest.hasArmor = true;
    pMiner.workGear = {
      id: 'wg_1',
      kind: 'mining',
      maker: 'col_1',
      madeFor: pMiner.id,
    };
    pInjured.hp = 48;
    pInjured.bleeding = 0.4;
    pInjured.scars = ['Wolf slash'];
    pWorker.job = { type: 'chop', label: 'Chopping tree' };
    pWorker.path = [];

    const profIdle = computeColonistVisualProfile(pIdle, 18, 2.0);
    const profCoat = computeColonistVisualProfile(pCoat, 18, 2.0);
    const profParka = computeColonistVisualProfile(pParka, 0, 2.0);
    const profColdBare = computeColonistVisualProfile(pIdle, 0, 2.0);
    const profVest = computeColonistVisualProfile(pVest, 18, 2.0);
    const profMiner = computeColonistVisualProfile(pMiner, 18, 2.0);
    const profInjured = computeColonistVisualProfile(pInjured, 18, 2.0);
    const profWorkerT1 = computeColonistVisualProfile(pWorker, 18, 1.0);
    const profWorkerT2 = computeColonistVisualProfile(pWorker, 18, 1.25);

    check(profIdle.apparelLayer === 'none' && !profIdle.hasColdGear && !profIdle.isWorking, 'Idle pawn baseline profile');
    check(profIdle.workSwing === 0 && Number.isFinite(profIdle.idleBreath), 'Idle pawn has zero workSwing and finite breath');

    check(profCoat.apparelLayer === 'coat' && profCoat.hasColdGear && !profCoat.hasParkaCollar, 'Winter coat profile distinct');
    check(profParka.apparelLayer === 'parka' && profParka.hasColdGear && profParka.hasParkaCollar, 'Winter parka collar & silhouette distinct');
    check(!profParka.isColdShivering && profParka.effectiveTempC === 13, 'Parka keeps colonist warm at 0°C');
    check(profColdBare.isColdShivering && profColdBare.microStatus === 'cold' && Number.isFinite(profColdBare.shiverOffsetX), 'Unclad pawn shivers at 0°C');

    check(profVest.hasArmorVest && !profIdle.hasArmorVest, 'Flak vest torso plate flag active');
    check(profMiner.hasWorkGearBadge && profMiner.workGearKind === 'mining', 'Miner workGear badge active');
    check(
      profInjured.isInjured &&
        profInjured.isBleeding &&
        profInjured.hasBandageAccent &&
        profInjured.hasScarMark &&
        profInjured.microStatus === 'wounded',
      'Injured/bleeding/scarred pawn activates bandage, scar, and wounded micro-status'
    );

    check(
      profWorkerT1.isWorking &&
        profWorkerT1.workAnimKind === 'chop' &&
        Number.isFinite(profWorkerT1.workSwing) &&
        Number.isFinite(profWorkerT2.workSwing) &&
        profWorkerT1.workSwing !== profWorkerT2.workSwing,
      'Working chopper animates rhythmic finite workSwing across time'
    );

    // Verify all 7 distinct visual signatures differ from each other
    const sigs = new Set([
      profIdle.visualSignature,
      profCoat.visualSignature,
      profParka.visualSignature,
      profVest.visualSignature,
      profMiner.visualSignature,
      profInjured.visualSignature,
      profWorkerT1.visualSignature,
    ]);
    check(sigs.size === 7, `Expected 7 distinct visual signatures, got ${sigs.size}`);

    // Verify sleeping micro-status and NaN resilience
    pIdle.job = { type: 'sleep', label: 'Sleeping' };
    const profSleep = computeColonistVisualProfile(pIdle, -5, Number.NaN);
    check(profSleep.isSleeping && profSleep.microStatus === 'sleeping', 'Sleeping pawn reports sleeping microStatus');
    check(
      Number.isFinite(profSleep.workSwing) &&
        Number.isFinite(profSleep.shiverOffsetX) &&
        Number.isFinite(profSleep.idleBreath),
      'NaN timeSec produces strictly finite profile metrics'
    );

    // Verify cooking / mining / building / tending job animation kinds
    for (const [jobType, expectedKind] of [
      ['mine', 'mine'],
      ['build', 'build'],
      ['cook', 'cook'],
      ['tend', 'tend'],
    ] as const) {
      pWorker.job = { type: jobType, label: jobType };
      const wp = computeColonistVisualProfile(pWorker, 18, 3.1);
      check(wp.isWorking && wp.workAnimKind === expectedKind && Number.isFinite(wp.workSwing), `Work kind ${jobType} maps to ${expectedKind}`);
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Progressive Construction Stage Thresholds (0% / 50% / 85%)
  // ---------------------------------------------------------------------------
  {
    const s0 = computeConstructionStage(0, 100);
    const s32 = computeConstructionStage(32, 100);
    const s33 = computeConstructionStage(33, 100);
    const s50 = computeConstructionStage(50, 100);
    const s69 = computeConstructionStage(69, 100);
    const s70 = computeConstructionStage(70, 100);
    const s85 = computeConstructionStage(85, 100);
    const s100 = computeConstructionStage(100, 100);
    const sBad = computeConstructionStage(Number.NaN, 0);

    check(s0.stage === 'foundation' && s0.stageIndex === 1, '0% is stage 1 foundation');
    check(s32.stage === 'foundation' && s32.stageIndex === 1, '32% stays stage 1 foundation');
    check(s33.stage === 'framing' && s33.stageIndex === 2, '33% enters stage 2 framing');
    check(s50.stage === 'framing' && s50.stageIndex === 2, '50% is stage 2 framing');
    check(s69.stage === 'framing' && s69.stageIndex === 2, '69% stays stage 2 framing');
    check(s70.stage === 'finishing' && s70.stageIndex === 3, '70% enters stage 3 finishing');
    check(s85.stage === 'finishing' && s85.stageIndex === 3, '85% is stage 3 finishing');
    check(s100.stage === 'finishing' && s100.ratio === 1, '100% clamps cleanly at stage 3 finishing');
    check(Number.isFinite(sBad.ratio) && sBad.stage === 'foundation', 'NaN/0 workRequired falls back safely to foundation');
  }

  // ---------------------------------------------------------------------------
  // 3. Tree Wind Sway Finiteness (0 NaN) & Deterministic Formula
  // ---------------------------------------------------------------------------
  {
    const expected = Math.sin(3.5 + 12 * 0.7 + 7 * 1.1) * 1.65;
    const actual = computeTreeWindSway(12, 7, 3.5, false, 1.65);
    check(Math.abs(actual - expected) < 1e-9, 'computeTreeWindSway matches deterministic Math.sin(t + x*0.7 + y*1.1)');
    check(computeTreeWindSway(12, 7, 3.5, true, 1.65) === 0, 'reducedMotion freezes tree wind sway to 0');

    let allFinite = true;
    for (const [x, y, t] of [
      [0, 0, 0],
      [-10, 42, 99999.7],
      [Number.NaN, 5, 1.2],
      [4, Number.POSITIVE_INFINITY, Number.NaN],
    ]) {
      const val = computeTreeWindSway(x, y, t);
      if (!Number.isFinite(val)) allFinite = false;
    }
    check(allFinite, 'computeTreeWindSway produces 0 NaN across normal and corrupted inputs');
  }

  // ---------------------------------------------------------------------------
  // 4. Night Warmth Lighting Readability (Never Muddy Black)
  // ---------------------------------------------------------------------------
  {
    const s = makeTestCamp(3);
    s.tiles[12][12].structure = { type: 'campfire', hp: 100, maxHp: 100 };
    s.tiles[12][15].structure = { type: 'torch', hp: 60, maxHp: 60 };
    s.tiles[12][18].structure = { type: 'forge', hp: 140, maxHp: 140 };
    s.tiles[12][21].structure = { type: 'stove', hp: 120, maxHp: 120 };
    s.tiles[12][24].structure = { type: 'lamp', hp: 60, maxHp: 60 };
    markGridDirty(s);

    s.hour = 13;
    check(computeNightDarkness(s) === 0, 'Midday darkness is 0');

    s.hour = 19;
    const duskDark = computeNightDarkness(s);
    check(duskDark > 0.15 && duskDark < 0.54, 'Dusk smoothly ramps darkness');

    s.hour = 23;
    const nightMetrics = computeNightLightingMetrics(s, true, 10.5);
    check(
      nightMetrics.darkness <= 0.56 && nightMetrics.readabilityFloor >= 0.44,
      `Night darkness stays readable (darkness=${nightMetrics.darkness}, floor=${nightMetrics.readabilityFloor})`
    );
    check(
      nightMetrics.warmLightCount >= 5 &&
        nightMetrics.maxPoolRadiusTiles >= 7 &&
        nightMetrics.hasCampLegibility,
      `Warm hearth/lantern/forge/stove light pools keep camp legible (warmLights=${nightMetrics.warmLightCount}, maxR=${nightMetrics.maxPoolRadiusTiles})`
    );

    s.weather = { type: 'eclipse', endsAt: 1e6 };
    const eclipseMetrics = computeNightLightingMetrics(s, true, 10.5);
    check(
      eclipseMetrics.darkness <= 0.6 && eclipseMetrics.readabilityFloor >= 0.4,
      'Eclipse darkness remains capped and legible'
    );
  }

  // ---------------------------------------------------------------------------
  // 5. Expressive Pet Rex Visual Details Near Bonded Colonists
  // ---------------------------------------------------------------------------
  {
    const s = makeTestCamp(2);
    const owner = s.pawns[0];
    const rex: Pawn = {
      ...owner,
      id: 'pet_rex',
      name: 'Rex',
      faction: 'pet',
      bondedPetId: owner.id,
      x: owner.x + 1.2,
      y: owner.y,
      job: { type: 'idle', label: 'Following' },
    };
    owner.bondedPetId = rex.id;
    s.pawns.push(rex);

    const nearProfile = computePetVisualProfile(s, rex, 2.3);
    check(
      nearProfile.nearBondedColonist &&
        nearProfile.earPerkLift > 1.5 &&
        nearProfile.tailWagSpeed >= 20 &&
        nearProfile.happyExpression &&
        Number.isFinite(nearProfile.tailWagOffset),
      'Rex perks ears, wags faster, and shows happy expression near bonded colonist'
    );

    rex.x = owner.x + 15;
    const farProfile = computePetVisualProfile(s, rex, 2.3);
    check(
      !farProfile.nearBondedColonist &&
        farProfile.earPerkLift < nearProfile.earPerkLift &&
        farProfile.tailWagSpeed < nearProfile.tailWagSpeed,
      'Rex relaxes ear perk and tail wag speed when away from bonded colonist'
    );
  }

  // ---------------------------------------------------------------------------
  // 6. Observable On-Map Relationship Cues (RF-309) at 3, 8, and 20 Colonists
  // ---------------------------------------------------------------------------
  {
    // A. Verify all 4 cue kinds individually
    const s4 = makeTestCamp(8);
    // Cluster 1 (x ~ 8): Bedside vigil (kin injured)
    s4.pawns[0].x = 8.0; s4.pawns[0].y = 8.0;
    s4.pawns[1].x = 9.2; s4.pawns[1].y = 8.0;
    s4.pawns[0].familyIds = [s4.pawns[1].id];
    s4.pawns[1].hp = 40;
    s4.pawns[1].bleeding = 0.5;

    // Cluster 2 (x ~ 22): Rival spark
    s4.pawns[2].x = 22.0; s4.pawns[2].y = 8.0;
    s4.pawns[3].x = 23.4; s4.pawns[3].y = 8.0;
    setMutualRel(s4, s4.pawns[2].id, s4.pawns[3].id, -45, 'rival');

    // Cluster 3 (x ~ 8, y ~ 22): Shared hearth
    s4.tiles[22][8].structure = { type: 'campfire', hp: 100, maxHp: 100 };
    s4.pawns[4].x = 7.5; s4.pawns[4].y = 22.2;
    s4.pawns[5].x = 9.2; s4.pawns[5].y = 22.2;
    setMutualRel(s4, s4.pawns[4].id, s4.pawns[5].id, 40, 'friend');

    // Cluster 4 (x ~ 24, y ~ 22): Warm chat
    s4.pawns[6].x = 24.0; s4.pawns[6].y = 22.0;
    s4.pawns[7].x = 25.5; s4.pawns[7].y = 22.0;
    setMutualRel(s4, s4.pawns[6].id, s4.pawns[7].id, 55, 'friend');
    markGridDirty(s4);

    const cuesTop3 = buildOnMapRelationshipCues(s4);
    check(cuesTop3.length === 3, `Expected tight cap of 3 cues across 4 spaced clusters, got ${cuesTop3.length}`);
    check(cuesTop3[0].kind === 'bedside_vigil', 'Highest priority cue is bedside_vigil');
    check(cuesTop3.some((c) => c.kind === 'rival_spark'), 'Rival spark detected');
    check(cuesTop3.some((c) => c.kind === 'shared_hearth'), 'Shared hearth detected');

    // Test warm_chat when isolated
    const sChat = makeTestCamp(2);
    sChat.pawns[0].x = 12.0; sChat.pawns[0].y = 12.0;
    sChat.pawns[1].x = 13.5; sChat.pawns[1].y = 12.0;
    setMutualRel(sChat, sChat.pawns[0].id, sChat.pawns[1].id, 45, 'friend');
    const chatCues = buildOnMapRelationshipCues(sChat);
    check(chatCues.length === 1 && chatCues[0].kind === 'warm_chat', 'Warm chat cue detected for nearby friends away from hearth');

    // B. Strict cap & non-overlap spacing across 3, 8, and 20 colonists
    for (const count of [3, 8, 20] as const) {
      const sPop = makeTestCamp(count, 7700 + count);
      // Place pairs tightly together across multiple clusters + crowded huddle to stress anti-overlap
      sPop.tiles[12][12].structure = { type: 'campfire', hp: 100, maxHp: 100 };
      for (let i = 0; i < sPop.pawns.length; i++) {
        const pairIdx = Math.floor(i / 2);
        const side = i % 2;
        // First 4 pairs tightly huddled within 2 tiles, rest spread across camp
        if (pairIdx < 4) {
          sPop.pawns[i].x = 12.0 + (pairIdx % 2) * 1.4 + side * 0.9;
          sPop.pawns[i].y = 12.0 + Math.floor(pairIdx / 2) * 1.3;
        } else {
          sPop.pawns[i].x = 8.0 + ((pairIdx - 4) % 4) * 7.5 + side * 1.2;
          sPop.pawns[i].y = 22.0 + Math.floor((pairIdx - 4) / 4) * 6.5;
        }
      }
      for (let i = 0; i + 1 < sPop.pawns.length; i += 2) {
        if (i % 4 === 0) {
          setMutualRel(sPop, sPop.pawns[i].id, sPop.pawns[i + 1].id, 60, 'friend');
        } else {
          setMutualRel(sPop, sPop.pawns[i].id, sPop.pawns[i + 1].id, -50, 'rival');
        }
      }
      markGridDirty(sPop);

      const cues = buildOnMapRelationshipCues(sPop);
      check(
        cues.length <= MAX_ON_MAP_RELATIONSHIP_CUES,
        `Colonists=${count}: cue count (${cues.length}) strictly <= ${MAX_ON_MAP_RELATIONSHIP_CUES}`
      );
      check(cues.length >= 1, `Colonists=${count}: at least 1 observable cue surfaced`);

      const seenPawns = new Set<string>();
      for (let a = 0; a < cues.length; a++) {
        check(
          Number.isFinite(cues[a].x) && Number.isFinite(cues[a].y),
          `Colonists=${count}: cue ${a} coordinates finite`
        );
        check(!seenPawns.has(cues[a].actorId) && !seenPawns.has(cues[a].targetId), `Colonists=${count}: no duplicate pawn in cues`);
        seenPawns.add(cues[a].actorId);
        seenPawns.add(cues[a].targetId);
        for (let b = a + 1; b < cues.length; b++) {
          const d = Math.hypot(cues[a].x - cues[b].x, cues[a].y - cues[b].y);
          check(
            d >= MIN_RELATIONSHIP_CUE_SPACING_TILES - 1e-6,
            `Colonists=${count}: cues ${a} & ${b} spacing ${d.toFixed(2)} >= ${MIN_RELATIONSHIP_CUE_SPACING_TILES}`
          );
        }
      }

      // Explicit cap override check
      const cap1 = buildOnMapRelationshipCues(sPop, 1);
      const cap0 = buildOnMapRelationshipCues(sPop, 0);
      const cap99 = buildOnMapRelationshipCues(sPop, 99);
      check(cap1.length <= 1 && cap0.length === 0 && cap99.length <= MAX_ON_MAP_RELATIONSHIP_CUES, `Colonists=${count}: maxCues bounds enforced`);
    }
  }

  // ---------------------------------------------------------------------------
  // 7. Full Headless renderGame Smoke Test (Day & Night, Mobile 360px & Desktop 860px, 0 NaNs)
  // ---------------------------------------------------------------------------
  {
    const s = makeTestCamp(8, 9901);
    s.tiles[10][10].natural = 'tree';
    s.tiles[10][11].natural = 'tree';
    s.tiles[12][12].structure = { type: 'campfire', hp: 100, maxHp: 100 };
    s.tiles[12][14].structure = { type: 'stove', hp: 100, maxHp: 100 };
    s.tiles[12][16].structure = { type: 'mill', hp: 100, maxHp: 100 };
    s.tiles[12][18].structure = { type: 'forge', hp: 100, maxHp: 100 };
    s.tiles[14][12].blueprint = { structure: 'wood_wall', progress: 0, workRequired: 100 };
    s.tiles[14][14].blueprint = { structure: 'stone_wall', progress: 50, workRequired: 100 };
    s.tiles[14][16].blueprint = { structure: 'wood_wall', progress: 85, workRequired: 100 };

    s.pawns[0].worn = { id: 'p1', maker: 'col_1', madeFor: 'col_1', tint: '#355c7d', condition: 100, pattern: 'parka' };
    s.pawns[1].workGear = { id: 'g1', kind: 'mining', maker: 'col_1', madeFor: 'col_2' };
    s.pawns[1].job = { type: 'mine', label: 'Mining' };
    s.pawns[2].hasArmor = true;
    s.pawns[2].hp = 45;
    s.pawns[2].bleeding = 0.3;
    s.pawns[2].scars = ['Frostbite'];
    s.pawns[3].job = { type: 'sleep', label: 'Sleeping' };
    s.pawns[4].job = { type: 'cook', label: 'Cooking', targetX: 14, targetY: 12 };
    s.pawns[5].job = { type: 'tailor', label: 'Sewing' };
    setMutualRel(s, s.pawns[0].id, s.pawns[2].id, 65, 'friend');
    setMutualRel(s, s.pawns[4].id, s.pawns[5].id, -45, 'rival');

    const rex: Pawn = {
      ...s.pawns[0],
      id: 'pet_rex',
      name: 'Rex',
      faction: 'pet',
      bondedPetId: s.pawns[0].id,
      x: s.pawns[0].x + 1.1,
      y: s.pawns[0].y + 0.4,
      job: { type: 'idle', label: 'Following' },
    };
    s.pawns.push(rex);
    markGridDirty(s);

    for (const [hour, width, height, zoom] of [
      [13, 360, 640, 1.1],
      [23, 360, 640, 1.1],
      [23, 860, 640, 0.95],
    ] as const) {
      s.hour = hour;
      const { ctx, nonFiniteCalls, getDrawCalls } = createStrictFiniteCanvasContext();
      const camera = { x: 13 * TILE_SIZE, y: 12 * TILE_SIZE, zoom };
      renderGame(ctx, width, height, s, camera, [s.pawns[0].id], { category: 'select' }, null);
      check(
        nonFiniteCalls.length === 0,
        `renderGame(hour=${hour}, ${width}x${height}) produced 0 NaN coordinates (found: ${nonFiniteCalls.slice(0, 3).join(', ')})`
      );
      check(getDrawCalls() > 100, `renderGame(hour=${hour}, ${width}x${height}) emitted active 2.5D draw calls (${getDrawCalls()})`);
    }
  }

  return {
    assertions,
    detail:
      '2.5D colonist apparel/wound/work profiles, 0/50/85% construction stages, deterministic wind sway, night warmth legibility, Rex expressions, RF-309 relationship cues (3/8/20 colonists), and 0-NaN headless render frames',
  };
}
