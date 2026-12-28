import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TILE_SIZE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  MAX_FAMILY_HEARTH_PAIR_DIST,
  MIN_ZOOM_IN_LIFE_ZOOM,
  findBondedFamilyHearthPairs,
  getLifeStageBodyScale,
  renderGame,
  resolvePawnVisualLifeStage,
} from '../src/game/renderer';
import { runWithClock } from '../src/game/simulation';
import { canPair, normalizeBonds } from '../src/game/social/bonds';
import {
  FAMILY_BIRTH_COOLDOWN_DAYS,
  HEIRLOOM_MIN_AFFINITY,
  deserializeEverydayBonds16,
  getEverydayBonds16State,
  getFamilyTreeSummary,
  resolveFamilyLifeStage,
  restoreEverydayBonds16,
  serializeEverydayBonds16,
  stepFamilyLegacyAndMentorship,
  type PawnWithFamilyMeta,
} from '../src/game/social/everydayBonds16';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeFamilyTestColony(seed = 15022026): GameState {
  const state = runWithClock({ rng: seed, sequence: 95000, remainder: 0 }, () =>
    createInitialGameState(
      'Hearthkin Watch',
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      false,
      false,
      seed
    )
  );

  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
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
  state.screenShake = 0;
  state.gameTime = 1440;
  state.day = 12;
  state.hour = 18;
  state.season = 'spring';
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.gameOver = false;
  state.victory = false;
  state.autopilot = { enabled: true, invite: false, pace: 'steady', focus: 'balanced' };

  const baseCrew = state.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  const names = ['Kael', 'Mina', 'Bram'];
  const traits = ['Kind', 'Industrious', 'Steadfast'];
  const weapons: Pawn['weapon'][] = ['rifle', 'pistol', 'knife'];

  const colonists: Pawn[] = baseCrew.map((src, i) => ({
    ...structuredClone(src),
    id: `w15_col_${i + 1}`,
    name: names[i],
    faction: 'colony',
    age: i === 2 ? 62 : 28 + i * 2,
    isYouth: false,
    x: 12.5 + i * 1.1,
    y: 12.5,
    hp: 100,
    maxHp: 100,
    bleeding: 0,
    downed: false,
    dead: false,
    drafted: false,
    food: 86,
    rest: 84,
    joy: 80,
    social: 82,
    mood: 84,
    targetMood: 84,
    mentalBreakUntil: 0,
    illness: null,
    scars: [],
    familyIds: [],
    mentorId: undefined,
    awayOnExpeditionId: null,
    speechBubble: null,
    path: [],
    job: { type: 'idle', label: 'Idle' },
    thoughts: [],
    memories: [],
    trait: traits[i],
    traitDesc: `${traits[i]} frontier spirit`,
    weapon: weapons[i],
    hasArmor: false,
    skills: {
      shooting: i === 0 ? 9 : 4,
      melee: i === 2 ? 8 : 4,
      construction: i === 0 ? 10 : 5,
      mining: 5,
      growing: i === 1 ? 9 : 4,
      cooking: i === 1 ? 10 : 4,
      medical: i === 2 ? 11 : 4,
      intellectual: 5,
    },
  }));

  state.pawns = colonists;
  state.resources.meal = 30;
  state.resources.wood = 120;
  state.resources.steel = 60;
  state.resources.silver = 150;
  markGridDirty(state);
  return state;
}

function putStruct(state: GameState, x: number, y: number, type: StructureType): void {
  const maxHp = STRUCTURES[type].maxHp;
  state.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  state.tiles[y][x].designation = 'none';
  state.tiles[y][x].blueprint = null;
}

function buildEnclosedShelter(
  state: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  bedCount: number
): void {
  const doorX = x0 + Math.floor(w / 2);
  const doorY = y0 + h - 1;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const border = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      if (border) {
        putStruct(state, x, y, x === doorX && y === doorY ? 'door' : 'wood_wall');
      } else {
        state.tiles[y][x].terrain = 'wood_floor';
        state.tiles[y][x].structure = null;
      }
    }
  }
  let placed = 0;
  for (let y = y0 + 1; y < y0 + h - 1 && placed < bedCount; y++) {
    for (let x = x0 + 1; x < x0 + w - 1 && placed < bedCount; x += 2) {
      putStruct(state, x, y, 'bed');
      placed += 1;
    }
  }
  markGridDirty(state);
}

function marrySpouses(state: GameState, a: Pawn, b: Pawn, opinion = 84): void {
  if (!state.relationships) state.relationships = {};
  if (!state.relationships[a.id]) state.relationships[a.id] = {};
  if (!state.relationships[b.id]) state.relationships[b.id] = {};
  state.relationships[a.id][b.id] = {
    opinion,
    status: 'spouse',
    archetype: 'lovers',
    bondLevel: 3,
    lastInteractAt: state.gameTime,
    sharedEvents: 14,
  };
  state.relationships[b.id][a.id] = {
    opinion,
    status: 'spouse',
    archetype: 'lovers',
    bondLevel: 3,
    lastInteractAt: state.gameTime,
    sharedEvents: 14,
  };
}

function createRecordingCanvasContext() {
  const nonFiniteCalls: string[] = [];
  const opTrace: string[] = [];
  const scaleCalls: Array<[number, number]> = [];
  const fillStylesUsed = new Set<string>();
  let drawCalls = 0;
  let radialGradients = 0;
  let quadraticCurves = 0;

  let currentFillStyle = '';

  const record = (name: string, args: unknown[]) => {
    drawCalls++;
    const formatted: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const v = args[i];
      if (typeof v === 'number') {
        if (!Number.isFinite(v)) {
          nonFiniteCalls.push(`${name}(arg[${i}]=${String(v)})`);
        }
        formatted.push(v.toFixed(3));
      } else if (typeof v === 'string') {
        formatted.push(v);
      }
    }
    opTrace.push(`${name}(${formatted.join(',')})`);
  };

  const gradient = () => ({ addColorStop() {} });
  const target: Record<string, unknown> = {
    createLinearGradient: (...args: unknown[]) => {
      record('createLinearGradient', args);
      return gradient();
    },
    createRadialGradient: (...args: unknown[]) => {
      radialGradients++;
      record('createRadialGradient', args);
      return gradient();
    },
    measureText: (text: string) => ({ width: String(text).length * 5.8 }),
    translate: (...args: unknown[]) => record('translate', args),
    rotate: (...args: unknown[]) => record('rotate', args),
    scale: (...args: unknown[]) => {
      if (typeof args[0] === 'number' && typeof args[1] === 'number') {
        scaleCalls.push([args[0], args[1]]);
      }
      record('scale', args);
    },
    arc: (...args: unknown[]) => record('arc', args),
    ellipse: (...args: unknown[]) => record('ellipse', args),
    moveTo: (...args: unknown[]) => record('moveTo', args),
    lineTo: (...args: unknown[]) => record('lineTo', args),
    quadraticCurveTo: (...args: unknown[]) => {
      quadraticCurves++;
      record('quadraticCurveTo', args);
    },
    fillRect: (...args: unknown[]) => record('fillRect', args),
    strokeRect: (...args: unknown[]) => record('strokeRect', args),
    roundRect: (...args: unknown[]) => record('roundRect', args),
    fillText: (...args: unknown[]) => record('fillText', args),
    strokeText: (...args: unknown[]) => record('strokeText', args),
  };

  const ctx = new Proxy(target, {
    get: (obj, key) => {
      if (key === 'fillStyle') return currentFillStyle;
      return key in obj ? obj[key as string] : () => {};
    },
    set: (obj, key, value) => {
      if (key === 'fillStyle' && typeof value === 'string') {
        currentFillStyle = value;
        fillStylesUsed.add(value);
      } else {
        obj[key as string] = value;
      }
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    nonFiniteCalls,
    opTrace,
    scaleCalls,
    fillStylesUsed,
    getDrawCalls: () => drawCalls,
    getRadialGradients: () => radialGradients,
    getQuadraticCurves: () => quadraticCurves,
  };
}

export function runWave15FamilyGenerationsTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`wave15FamilyGenerations failed: ${label}`);
    assertions++;
  };

  // =========================================================================
  // 1. Closed-Gate 3-Colonist Camp: Zero Silent Spawns + Mentorship & Heirloom
  // =========================================================================
  {
    const s = makeFamilyTestColony(1501);
    buildEnclosedShelter(s, 9, 9, 8, 7, 5); // 5 sheltered beds for 3 colonists
    putStruct(s, 13, 13, 'campfire');
    markGridDirty(s);

    const [kael, mina, bram] = s.pawns;
    kael.x = 12.6;
    kael.y = 12.6;
    mina.x = 13.7;
    mina.y = 12.6;
    bram.x = 14.5;
    bram.y = 12.9;

    // Gates strictly closed
    s.autopilot = { enabled: true, invite: false, pace: 'steady', focus: 'balanced' };
    s.resources.meal = 40; // Huge surplus (well above 3 * 3 + 4 = 13)
    marrySpouses(s, kael, mina, 85);

    const beforeResources = JSON.stringify(s.resources);
    const beforeMinaConstruction = mina.skills.construction;
    const beforeKaelCooking = kael.skills.cooking;

    // Pure summary before stepping should not mutate everydayBonds16
    const preRaw = (s as GameState & { everydayBonds16?: unknown }).everydayBonds16;
    const preSummary = getFamilyTreeSummary(s);
    check(
      (s as GameState & { everydayBonds16?: unknown }).everydayBonds16 === preRaw,
      'getFamilyTreeSummary(state) is strictly pure and does not mutate GameState'
    );
    check(preSummary.totalFamilies === 1, 'pure summary detects bonded spouse house even before stepping');
    check(preSummary.lifeStageCounts.elder === 1, 'pure summary classifies 62-year-old Bram as elder');

    const res1 = stepFamilyLegacyAndMentorship(s);
    check(s.pawns.length === 3, `closed-gate camp NEVER spawns extra colonists (got ${s.pawns.length})`);
    check(res1.childBornId === undefined, 'closed-gate step returns no childBornId');
    check(
      res1.birthBlockedReason === 'gates_closed',
      `closed-gate birthBlockedReason is gates_closed (got ${res1.birthBlockedReason})`
    );
    check(res1.kinshipOathsRecorded === 1, 'closed-gate camp records kinship oath for bonded spouses');
    check(res1.mentorshipSessions >= 1, `hearth mentorship runs in 3-colonist closed-gate camp (sessions=${res1.mentorshipSessions})`);
    check(res1.heirloomsNamed === 1, 'bonded spouse pair with affinity >= 70 names a cherished heirloom');
    check(
      JSON.stringify(s.resources) === beforeResources,
      'kinship oaths, mentorship & heirloom naming grant ZERO free resources'
    );

    const anyMentoredMem = s.pawns.some((p) =>
      p.memories?.some((m) => m.kind === 'mentored' && m.summary.includes('mentored me in'))
    );
    check(anyMentoredMem, 'hearth mentorship records authentic mentored memory');
    check(
      mina.skills.construction > beforeMinaConstruction ||
        kael.skills.cooking > beforeKaelCooking ||
        (getEverydayBonds16State(s).familyLegacy?.mentorshipPairs[0]?.totalXpShared ?? 0) >= 20,
      'hearth mentorship grants modest real XP / skill gain'
    );

    const fl = getEverydayBonds16State(s).familyLegacy!;
    check(fl.heirlooms.length === 1, 'exactly 1 heirloom recorded');
    check(
      fl.heirlooms[0].affinityAtNaming >= HEIRLOOM_MIN_AFFINITY &&
        fl.heirlooms[0].itemName.includes(mina.name),
      `heirloom named after partner/house (${fl.heirlooms[0].itemName})`
    );
    check(
      (kael as PawnWithFamilyMeta).heirloomWeaponName === fl.heirlooms[0].itemName,
      'owner pawn carries named heirloom weapon metadata'
    );
    check(
      fl.familyLineage.some((m) => m.kind === 'kinship_oath') &&
        fl.familyLineage.some((m) => m.kind === 'hearth_mentorship') &&
        fl.familyLineage.some((m) => m.kind === 'heirloom_named'),
      'familyLineage records compact kinship_oath, hearth_mentorship, and heirloom_named milestones'
    );

    // Repeating step on the same day must remain idempotent and NEVER spawn in closed-gate camp
    const res1Repeat = stepFamilyLegacyAndMentorship(s);
    check(s.pawns.length === 3, 'repeated closed-gate step still never adds colonists');
    check(res1Repeat.kinshipOathsRecorded === 0, 'kinship oath is not duplicated on repeat step');
    check(res1Repeat.heirloomsNamed === 0, 'heirloom naming is not duplicated on repeat step');
    check(res1Repeat.mentorshipSessions === 0, 'same-day mentorship cooldown prevents duplicate same-day spam');

    const summary = getFamilyTreeSummary(s);
    check(summary.totalFamilies === 1 && summary.highestGeneration === 1, 'summary reports 1 Gen-1 family house');
    check(summary.mentorshipPairs.length >= 1, 'summary exposes mentorshipPairs');
    check(summary.heirlooms.length === 1, 'summary exposes named heirlooms');
    check(summary.headline.includes('family house'), `summary headline is clean English (${summary.headline})`);
  }

  // =========================================================================
  // 2. Open-Gate Safe Multi-Generation Frontier Birth, Guardrails & Cooldown
  // =========================================================================
  {
    const s = makeFamilyTestColony(1502);
    buildEnclosedShelter(s, 8, 8, 9, 8, 3); // Exactly 3 sheltered beds (= pop, NO spare bed yet)
    putStruct(s, 12, 12, 'campfire');
    markGridDirty(s);

    const [kael, mina] = s.pawns;
    kael.x = 11.5;
    kael.y = 11.5;
    mina.x = 12.6;
    mina.y = 11.5;
    marrySpouses(s, kael, mina, 86);
    s.autopilot = { enabled: true, invite: true, pace: 'steady', focus: 'balanced' };

    // (a) Guardrail: Active emergency (fire) blocks birth
    s.resources.meal = 30;
    s.tiles[14][14].fire = 1.5;
    const fireBlocked = stepFamilyLegacyAndMentorship(s);
    check(
      fireBlocked.birthBlockedReason === 'active_emergency' && s.pawns.length === 3,
      `active fire blocks frontier birth (reason=${fireBlocked.birthBlockedReason})`
    );
    s.tiles[14][14].fire = 0;

    // (b) Guardrail: Insufficient meals (< pop * 3 + 4 = 13) blocks birth
    s.resources.meal = 12;
    const mealBlocked = stepFamilyLegacyAndMentorship(s);
    check(
      mealBlocked.birthBlockedReason === 'insufficient_meals' && s.pawns.length === 3,
      `meals < pop*3+4 blocks birth (reason=${mealBlocked.birthBlockedReason})`
    );

    // (c) Guardrail: No spare sheltered bed blocks birth
    s.resources.meal = 20;
    const bedBlocked = stepFamilyLegacyAndMentorship(s);
    check(
      bedBlocked.birthBlockedReason === 'no_spare_sheltered_bed' && s.pawns.length === 3,
      `lack of spare sheltered bed blocks birth (reason=${bedBlocked.birthBlockedReason})`
    );

    // (d) All gates satisfied -> welcome Generation-2 frontier child!
    putStruct(s, 15, 13, 'bed'); // 4th sheltered bed inside enclosed shelter
    markGridDirty(s);
    const resourcesBeforeBirth = JSON.stringify(s.resources);

    const birthRes = stepFamilyLegacyAndMentorship(s);
    check(
      Boolean(birthRes.childBornId) && Boolean(birthRes.childBornName),
      `open-gate sheltered spouse pair with surplus beds & meals welcomes Gen-2 child (${birthRes.childBornName})`
    );
    check(s.pawns.length === 4, `colony pop incremented cleanly from 3 to 4 (got ${s.pawns.length})`);
    check(
      JSON.stringify(s.resources) === resourcesBeforeBirth,
      'frontier birth grants ZERO free resources'
    );

    const child = s.pawns.find((p) => p.id === birthRes.childBornId) as PawnWithFamilyMeta | undefined;
    check(Boolean(child), 'newborn Gen-2 child exists in state.pawns');
    check(child!.generation === 2, `child generation === 2 (got ${child!.generation})`);
    check(child!.lifeStage === 'child', `child lifeStage === 'child' (got ${child!.lifeStage})`);
    check(resolveFamilyLifeStage(child!) === 'child', 'resolveFamilyLifeStage identifies child');
    check(
      Array.isArray(child!.parentIds) &&
        child!.parentIds.includes(kael.id) &&
        child!.parentIds.includes(mina.id),
      'child carries real parentIds for both parents'
    );
    check(
      child!.traitDesc.includes(kael.trait) && child!.traitDesc.includes(mina.trait),
      `child inherits trait blend from both parents (${child!.traitDesc})`
    );
    check(
      child!.weapon === 'fists' && !child!.hasArmor && child!.food > 0 && child!.rest > 0,
      'child has real hunger/rest needs and zero free weapons or armor'
    );

    // CRITICAL: verify normalizeBonds() preserves the parents' marriage while blocking parent-child pairing!
    normalizeBonds(s);
    check(
      s.relationships?.[kael.id]?.[mina.id]?.status === 'spouse' &&
        s.relationships?.[mina.id]?.[kael.id]?.status === 'spouse',
      'normalizeBonds preserves parents marriage after Gen-2 birth'
    );
    check(canPair(kael, mina) === true, 'canPair(parentA, parentB) remains true after birth');
    check(
      canPair(child!, kael) === false && canPair(child!, mina) === false,
      'kinship guardrail forbids parent-child pairing for both parents'
    );

    const summary2 = getFamilyTreeSummary(s);
    check(
      summary2.highestGeneration === 2 &&
        summary2.generationCounts[2] === 1 &&
        summary2.lifeStageCounts.child === 1,
      'getFamilyTreeSummary reports Generation 2 child & life-stage counts accurately'
    );
    check(
      summary2.families[0].childIds.includes(child!.id) &&
        summary2.families[0].heirId === child!.id,
      'family group tracks Gen-2 child and promotes child to house heir'
    );

    // (e) Generous cooldown enforcement (>= 10 days)
    putStruct(s, 13, 13, 'bed'); // 5th sheltered bed (spare for pop=4)
    markGridDirty(s);
    s.resources.meal = 40; // >= 4*3 + 4 = 16
    s.day += FAMILY_BIRTH_COOLDOWN_DAYS - 3; // Day + 7 (< 10 days)
    const cooldownBlocked = stepFamilyLegacyAndMentorship(s);
    check(
      cooldownBlocked.birthBlockedReason === 'birth_cooldown' && s.pawns.length === 4,
      `birth cooldown strictly blocks births before ${FAMILY_BIRTH_COOLDOWN_DAYS} days (reason=${cooldownBlocked.birthBlockedReason})`
    );

    // After full >= 10 day cooldown, a second child can arrive cleanly
    s.day += 3; // Now exactly +10 days since first birth
    const secondBirth = stepFamilyLegacyAndMentorship(s);
    check(
      Boolean(secondBirth.childBornId) && s.pawns.length === 5,
      `after ${FAMILY_BIRTH_COOLDOWN_DAYS}-day cooldown, second Gen-2 child can be welcomed (pop=${s.pawns.length})`
    );

    // (f) Compact save/reload serialization & corrupt payload safety
    const serialized = serializeEverydayBonds16(s);
    check(
      serialized.length < 16_000,
      `serialized everydayBonds16 stays compact (${serialized.length} bytes << 120 KB budget)`
    );
    const restored = deserializeEverydayBonds16(serialized);
    check(
      restored.familyLegacy?.lastBirthDay === s.day &&
        (restored.familyLegacy?.familyLineage.length ?? 0) >= 2 &&
        (restored.familyLegacy?.heirlooms.length ?? 0) === 1,
      'familyLegacy survives serialize/deserialize round-trip intact'
    );
    const corruptRestored = restoreEverydayBonds16(s, '{invalid json');
    check(
      corruptRestored.version === 1 && Array.isArray(corruptRestored.familyLegacy?.familyLineage),
      'corrupt payload deserializes safely without throwing'
    );
  }

  // =========================================================================
  // 3. Renderer 2.5D Life-Stage Visuals & Bonded-Couple Hearth Sparks
  // =========================================================================
  {
    const s = makeFamilyTestColony(1503);
    buildEnclosedShelter(s, 8, 8, 9, 8, 4);
    putStruct(s, 12, 12, 'campfire');
    putStruct(s, 14, 12, 'table');
    markGridDirty(s);

    const [kael, mina, bram] = s.pawns;
    // Kael & Mina: bonded spouses seated together near campfire (dist = 1.2 <= 2.2)
    kael.x = 11.8;
    kael.y = 12.2;
    mina.x = 13.0;
    mina.y = 12.2;
    marrySpouses(s, kael, mina, 88);

    // Bram: Elder (age 62) standing nearby
    bram.age = 62;
    bram.x = 15.2;
    bram.y = 13.2;

    // Add a Generation-2 child shadowing Kael near the hearth
    s.autopilot = { enabled: true, invite: true, pace: 'steady', focus: 'balanced' };
    s.resources.meal = 35;
    const birth = stepFamilyLegacyAndMentorship(s);
    const child = s.pawns.find((p) => p.id === birth.childBornId)!;
    child.x = 11.4;
    child.y = 12.8;

    // Pure life-stage & scale assertions
    check(resolvePawnVisualLifeStage(child) === 'child', 'renderer resolves Gen-2 pawn as child');
    check(resolvePawnVisualLifeStage(bram) === 'elder', 'renderer resolves 62yo pawn as elder');
    check(resolvePawnVisualLifeStage(kael) === 'adult', 'renderer resolves 28yo pawn as adult');
    check(
      getLifeStageBodyScale('child') < getLifeStageBodyScale('youth') &&
        getLifeStageBodyScale('youth') < getLifeStageBodyScale('adult'),
      'child < youth < adult proportional silhouette scale ordering'
    );

    // Bonded couple & family hearth spark detection (distance <= 2.2 tiles)
    const pairs = findBondedFamilyHearthPairs(s);
    check(
      pairs.some((p) => p.relation === 'spouse' && p.distance <= MAX_FAMILY_HEARTH_PAIR_DIST),
      `findBondedFamilyHearthPairs detects bonded spouses near hearth (count=${pairs.length})`
    );
    check(
      pairs.some((p) => p.relation === 'family' && p.distance <= MAX_FAMILY_HEARTH_PAIR_DIST),
      'findBondedFamilyHearthPairs detects parent-child family bond near hearth'
    );

    // Separate them > 2.2 tiles apart to verify spark turns off cleanly when apart
    const separatedState = structuredClone(s);
    separatedState.pawns[0].x = 4.5;
    separatedState.pawns[0].y = 4.5;
    separatedState.pawns[1].x = 20.5;
    separatedState.pawns[1].y = 20.5;
    separatedState.pawns[3].x = 25.5;
    separatedState.pawns[3].y = 25.5;
    markGridDirty(separatedState);
    check(
      findBondedFamilyHearthPairs(separatedState).length === 0,
      'findBondedFamilyHearthPairs emits 0 pairs when spouses/family are separated > 2.2 tiles'
    );

    // Zero Math.random() + 0 NaN + deterministic parity + unmistakable child/elder/hearth draws
    const origRandom = Math.random;
    const origNow = performance.now.bind(performance);
    let randomCalls = 0;
    Math.random = () => {
      randomCalls++;
      throw new Error('Math.random() is strictly forbidden in Wave 15 renderer');
    };
    performance.now = () => 24680.0;

    try {
      s.hudPrefs = { reducedMotion: false, lowPerf: false, noShake: true };
      s.screenShake = 0;

      const camZoomIn = { x: 12.5 * TILE_SIZE, y: 12.5 * TILE_SIZE, zoom: Math.max(1.25, MIN_ZOOM_IN_LIFE_ZOOM) };
      const r1 = createRecordingCanvasContext();
      const r2 = createRecordingCanvasContext();
      renderGame(r1.ctx, 840, 560, s, camZoomIn, [], { category: 'select' }, null);
      renderGame(r2.ctx, 840, 560, s, camZoomIn, [], { category: 'select' }, null);

      check(r1.nonFiniteCalls.length === 0, `zoomed-in family render has 0 NaN/Infinity calls (got ${r1.nonFiniteCalls.slice(0, 3).join(', ')})`);
      check(
        r1.opTrace.length === r2.opTrace.length && r1.opTrace.join('|') === r2.opTrace.join('|'),
        `byte-for-byte deterministic render parity across frames (${r1.opTrace.length} ops)`
      );
      check(
        r1.scaleCalls.some(([sx, sy]) => Math.abs(sx - 0.78) < 0.001 && Math.abs(sy - 0.78) < 0.001),
        'child colonist renders with smaller 0.78 proportional silhouette scale'
      );
      check(
        r1.scaleCalls.some(([sx, sy]) => Math.abs(sx - 0.97) < 0.001 && Math.abs(sy - 0.97) < 0.001),
        'elder colonist renders with distinguished 0.97 life-stage scale'
      );
      check(
        r1.fillStylesUsed.has('#ea580c') && r1.fillStylesUsed.has('#d97706'),
        'child renders with warm frontier neckerchief & cap accent colors'
      );
      check(
        r1.fillStylesUsed.has('#e2e8f0'),
        'elder renders with distinguished silver-white hair accent'
      );
      check(
        r1.getQuadraticCurves() > 0 && r1.getRadialGradients() > 0,
        `bonded couple near hearth emits warm vector heart & radial ember glow (curves=${r1.getQuadraticCurves()}, glows=${r1.getRadialGradients()})`
      );

      // Compare against separated state: hearth sparks add active warm radial glows & heart curves
      const rSep = createRecordingCanvasContext();
      renderGame(rSep.ctx, 840, 560, separatedState, camZoomIn, [], { category: 'select' }, null);
      check(rSep.nonFiniteCalls.length === 0, 'separated render has 0 NaN calls');
      check(
        r1.getQuadraticCurves() > rSep.getQuadraticCurves(),
        `hearth-bonded spouses emit extra vector heart curves (${r1.getQuadraticCurves()} > ${rSep.getQuadraticCurves()})`
      );

      // Night + reducedMotion deterministic parity & 0 NaN
      s.hour = 22;
      s.hudPrefs = { reducedMotion: true, lowPerf: false, noShake: true };
      const rn1 = createRecordingCanvasContext();
      const rn2 = createRecordingCanvasContext();
      renderGame(rn1.ctx, 840, 560, s, camZoomIn, [], { category: 'select' }, null);
      renderGame(rn2.ctx, 840, 560, s, camZoomIn, [], { category: 'select' }, null);
      check(rn1.nonFiniteCalls.length === 0, 'night reducedMotion family render has 0 NaN calls');
      check(
        rn1.opTrace.join('|') === rn2.opTrace.join('|'),
        'night reducedMotion family render has identical deterministic command stream'
      );
    } finally {
      Math.random = origRandom;
      performance.now = origNow;
    }

    check(randomCalls === 0, `0 Math.random() calls invoked during family/life-stage render (got ${randomCalls})`);
  }

  return {
    assertions,
    detail:
      'Wave 15 Multi-Generation Family Legacy, Mentorship & 2.5D Life-Stage Visuals: closed-gate zero-spawn safety with kinship oaths/mentorship/heirloom naming, open-gate sheltered Gen-2 birth with parent lineage & 10-day cooldown, marriage-safe familyIds, compact save round-trip, child/elder 2.5D silhouettes, bonded-couple hearth sparks, 0 NaN, 0 Math.random(), and deterministic parity',
  };
}
