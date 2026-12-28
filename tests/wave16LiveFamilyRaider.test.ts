import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import {
  getRaiderCommanderSummary,
  getTacticalMedicine17State,
  recordEnemyScoutObservation,
  recordFlankRaidExperience,
} from '../src/game/combat/tacticalMedicine17';
import { STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  getLiveColonyRuntimeSnapshot,
  stepLiveRuntimeBridge,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  getEverydayBonds16State,
  type PawnWithFamilyMeta,
} from '../src/game/social/everydayBonds16';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeWave16Colony(seed = 16012026): GameState {
  const s = runWithClock({ rng: seed, sequence: 96000, remainder: 0 }, () =>
    createInitialGameState(
      'Legacy Watch',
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

  for (const row of s.tiles) {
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

  s.groundItems = [];
  s.crashPods = [];
  s.projectiles = [];
  s.particles = [];
  s.decals = [];
  s.relationships = {};
  s.screenShake = 0;
  s.day = 5;
  s.hour = 16;
  s.gameTime = 600;
  s.speed = 1;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.nextEventAt = 1e9;
  s.gameOver = false;
  s.victory = false;
  s.autopilot = { enabled: true, invite: false, pace: 'steady', focus: 'balanced' };

  const baseCrew = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  const names = ['Kael', 'Mina', 'Bram'];
  const weapons: Pawn['weapon'][] = ['rifle', 'pistol', 'knife'];

  s.pawns = baseCrew.map((src, i) => ({
    ...structuredClone(src),
    id: `w16_col_${i + 1}`,
    name: names[i],
    faction: 'colony',
    age: i === 2 ? 58 : 29 + i,
    isYouth: false,
    x: 14.5 + i * 0.9,
    y: 14.5,
    hp: 100,
    maxHp: 100,
    bleeding: 0,
    downed: false,
    dead: false,
    drafted: false,
    food: 86,
    rest: 85,
    joy: 82,
    social: 84,
    mood: 84,
    targetMood: 84,
    mentalBreakUntil: 0,
    illness: undefined,
    scars: [],
    familyIds: [],
    mentorId: undefined,
    awayOnExpeditionId: undefined,
    speechBubble: null,
    path: [],
    job: { type: 'idle', label: 'Idle' },
    thoughts: [],
    memories: [],
    weapon: weapons[i],
    hasArmor: false,
    skills: {
      shooting: i === 0 ? 10 : 4,
      melee: i === 2 ? 8 : 4,
      construction: i === 0 ? 10 : 5,
      mining: 4,
      cooking: i === 1 ? 9 : 4,
      plants: i === 1 ? 8 : 4,
      medical: i === 2 ? 9 : 4,
      social: 6,
      intellectual: 5,
      crafting: i === 0 ? 8 : 4,
    },
  }));

  s.resources.meal = 34;
  s.resources.raw_food = 24;
  s.resources.wood = 120;
  s.resources.steel = 80;
  s.resources.silver = 180;
  s.resources.medicine = 10;

  return s;
}

function placeStructure(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const maxHp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  s.tiles[y][x].natural = 'none';
  s.tiles[y][x].blueprint = null;
}

function buildShelteredHearthHome(s: GameState, x0: number, y0: number, bedCount: number): void {
  const w = 7;
  const h = 6;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const isBorder = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const isDoor = dy === h - 1 && dx === 3;
      if (isDoor) {
        placeStructure(s, x0 + dx, y0 + dy, 'door');
      } else if (isBorder) {
        placeStructure(s, x0 + dx, y0 + dy, 'wood_wall');
      } else {
        s.tiles[y0 + dy][x0 + dx].structure = null;
      }
    }
  }
  placeStructure(s, x0 + 3, y0 + 2, 'campfire');
  for (let i = 0; i < bedCount; i++) {
    const bx = x0 + 1 + (i % 5);
    const by = y0 + (i < 5 ? 1 : 3);
    placeStructure(s, bx, by, 'bed');
  }
  markGridDirty(s);
}

function makeSpouses(s: GameState, a: Pawn, b: Pawn, opinion = 86): void {
  s.relationships[a.id] ??= {};
  s.relationships[b.id] ??= {};
  s.relationships[a.id][b.id] = { opinion, status: 'spouse', marriedDay: 2 };
  s.relationships[b.id][a.id] = { opinion, status: 'spouse', marriedDay: 2 };
}

function makeRaider(
  template: Pawn,
  id: string,
  name: string,
  x: number,
  y: number,
  weapon: Pawn['weapon'] = 'pistol',
  hp = 120
): Pawn {
  return {
    ...structuredClone(template),
    id,
    name,
    faction: 'raider',
    factionId: 'raiders',
    x,
    y,
    hp,
    maxHp: hp,
    bleeding: 0,
    downed: false,
    dead: false,
    drafted: false,
    fleeing: false,
    weapon,
    path: [],
    job: { type: 'idle', label: 'Advancing' },
    thoughts: [],
    memories: [],
    awayOnExpeditionId: undefined,
  };
}

export function runWave16LiveFamilyRaiderTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`[wave16LiveFamilyRaider] ${msg}`);
    assertions += 1;
  };

  if (typeof localStorage !== 'undefined') {
    localStorage.clear();
  }

  // =========================================================================
  // 1. Live Daily Family Legacy: Once-Per-Day Step, Closed-Gate Zero-Spawn Safety,
  //    Open-Gate Gen-2 Birth, Pure Read-Only Snapshot & Compact Highlights
  // =========================================================================
  {
    const s = makeWave16Colony(160101);
    buildShelteredHearthHome(s, 11, 12, 4); // 4 sheltered beds for 3 colonists (1 spare bed)
    const [kael, mina, bram] = s.pawns;
    makeSpouses(s, kael, mina, 88);
    // Position everyone inside the enclosed hearth shelter
    kael.x = 13.5;
    kael.y = 14.5;
    mina.x = 14.5;
    mina.y = 14.5;
    bram.x = 15.5;
    bram.y = 14.5;

    // Pure read-only snapshot check BEFORE any bridge step
    const snapBefore = getLiveColonyRuntimeSnapshot(s);
    check(
      (s as unknown as Record<string, unknown>).everydayBonds16 === undefined &&
        (s as unknown as Record<string, unknown>).tacticalMedicine17 === undefined,
      'getLiveColonyRuntimeSnapshot must stay pure read-only before bridge step'
    );
    check(
      snapBefore.familySummary.totalFamilies === 1 &&
        snapBefore.familySummary.gen2Count === 0 &&
        snapBefore.familySummary.heirloomCount === 0,
      'Pre-step read-only familySummary should reflect 1 bonded spouse house and 0 Gen-2 children'
    );

    // Day 5 rollover with CLOSED GATES (invite=false, optIn off)
    const mealsBeforeClosed = s.resources.meal;
    stepLiveRuntimeBridge(s);
    const eb = getEverydayBonds16State(s);
    check(
      eb.familyLegacy?.lastStepDay === 5,
      `Daily rollover must step family legacy on Day 5 (got ${eb.familyLegacy?.lastStepDay})`
    );
    check(
      s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length === 3,
      'Closed-gate safety: stepFamilyLegacyAndMentorship must NEVER spawn a pawn when gates are closed and opt-in is off'
    );
    check(
      (eb.familyLegacy?.heirlooms.length ?? 0) === 1,
      `Bonded high-affinity spouses should name a family heirloom on Day 5 (got ${eb.familyLegacy?.heirlooms.length})`
    );
    check(
      (eb.familyLegacy?.mentorshipPairs.length ?? 0) >= 1,
      'Hearth mentorship should run around the enclosed campfire on Day 5'
    );
    check(
      s.resources.meal === mealsBeforeClosed,
      'Family legacy step must never conjure or burn fake meals'
    );

    const sessionsAfterFirstDay5Tick = eb.familyLegacy!.mentorshipPairs.reduce(
      (sum, m) => sum + m.sessions,
      0
    );
    const milestonesAfterFirstDay5Tick = eb.familyLegacy!.familyLineage.length;

    // Extra coarse ticks on the SAME Day 5 must NOT re-step family legacy
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    const sessionsAfterExtraDay5Ticks = eb.familyLegacy!.mentorshipPairs.reduce(
      (sum, m) => sum + m.sessions,
      0
    );
    check(
      sessionsAfterExtraDay5Ticks === sessionsAfterFirstDay5Tick &&
        eb.familyLegacy!.familyLineage.length === milestonesAfterFirstDay5Tick,
      'Same-day bridge ticks must NOT double-step family legacy or mentorship'
    );

    // Snapshot after Day 5: compact heirloom highlight, pure read-only
    const stateJsonBeforeSnap = JSON.stringify({
      fl: eb.familyLegacy,
      pawns: s.pawns.length,
    });
    const snapDay5 = getLiveColonyRuntimeSnapshot(s);
    const stateJsonAfterSnap = JSON.stringify({
      fl: eb.familyLegacy,
      pawns: s.pawns.length,
    });
    check(
      stateJsonBeforeSnap === stateJsonAfterSnap,
      'getLiveColonyRuntimeSnapshot must not mutate familyLegacy state'
    );
    check(
      snapDay5.familySummary.heirloomCount === 1 &&
        Boolean(snapDay5.familySummary.latestHeirloomName) &&
        snapDay5.recentCivicHighlights.length <= 6 &&
        snapDay5.recentCivicHighlights.some((h) => h.includes('Family Heirloom:')),
      `Snapshot must expose named family heirloom in familySummary and recentCivicHighlights <= 6 (got ${JSON.stringify(snapDay5.recentCivicHighlights)})`
    );

    // Save/reload on the SAME Day 5 must STILL respect once-per-day guard (lastStepDay === 5)
    const saveResDay5 = saveGame(s);
    check(saveResDay5.ok, `saveGame on Day 5 should succeed (${saveResDay5.error ?? 'ok'})`);
    const reloadedDay5 = loadSaveSlot(s.colonyId!);
    check(Boolean(reloadedDay5), 'loadSaveSlot should reload Day 5 colony');
    reloadedDay5!.speed = 1;
    reloadedDay5!.gameTime += 25;
    stepLiveRuntimeBridge(reloadedDay5!);
    const ebReloaded = getEverydayBonds16State(reloadedDay5!);
    check(
      ebReloaded.familyLegacy?.lastStepDay === 5 &&
        ebReloaded.familyLegacy.mentorshipPairs.reduce((sum, m) => sum + m.sessions, 0) ===
          sessionsAfterFirstDay5Tick,
      'Reloaded Day 5 colony must NOT double-step family legacy on the same day'
    );
    if (s.colonyId) deleteSaveSlot(s.colonyId);

    // Now OPEN GATES (invite=true) with spare sheltered bed + surplus meals -> Day 6 rollover welcomes Gen-2 child!
    s.autopilot = { enabled: true, invite: true, pace: 'steady', focus: 'balanced' };
    s.day = 6;
    s.gameTime += 120;
    const resourcesBeforeBirth = { ...s.resources };
    stepLiveRuntimeBridge(s);

    const livingAfterDay6 = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const gen2Children = livingAfterDay6.filter(
      (p) => ((p as PawnWithFamilyMeta).generation ?? 1) >= 2
    );
    check(
      livingAfterDay6.length === 4 && gen2Children.length === 1,
      `Open-gate Day 6 rollover with spare sheltered bed & surplus meals must welcome 1 Gen-2 child (pop=${livingAfterDay6.length}, gen2=${gen2Children.length})`
    );
    const childMeta = gen2Children[0] as PawnWithFamilyMeta;
    check(
      childMeta.isYouth === true &&
        Array.isArray(childMeta.parentIds) &&
        childMeta.parentIds.includes(kael.id) &&
        childMeta.parentIds.includes(mina.id),
      'Gen-2 child must be linked to both bonded spouses as parents'
    );
    check(
      s.resources.meal === resourcesBeforeBirth.meal &&
        s.resources.silver === resourcesBeforeBirth.silver &&
        s.resources.steel === resourcesBeforeBirth.steel,
      'Welcoming Gen-2 child must never conjure free colony resources'
    );

    const snapDay6 = getLiveColonyRuntimeSnapshot(s);
    check(
      snapDay6.familySummary.gen2Count === 1 &&
        snapDay6.familySummary.highestGeneration === 2 &&
        snapDay6.recentCivicHighlights.length <= 6 &&
        snapDay6.recentCivicHighlights.some((h) => h.includes('Gen-2')),
      `Day 6 snapshot must surface Gen-2 count in familySummary & recentCivicHighlights <= 6 (got ${JSON.stringify(snapDay6.recentCivicHighlights)})`
    );

    // Day 7 rollover respects 10-day birth cooldown (no second child spam)
    s.day = 7;
    s.gameTime += 120;
    stepLiveRuntimeBridge(s);
    check(
      s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length === 4 &&
        eb.familyLegacy?.lastStepDay === 7,
      'Day 7 rollover must advance family legacy once without violating birth cooldown'
    );
  }

  // =========================================================================
  // 2. Live Raider Commander Tactical Intel: Once-Per-Wave Plan Deduplication,
  //    Morale/Wounded Extraction Callouts, Flank Adaptation, Era 2+ Parley &
  //    Zero Enemy Nerfs / Zero Fake Resources
  // =========================================================================
  {
    const s = makeWave16Colony(160202);
    buildShelteredHearthHome(s, 11, 12, 3);
    const template = s.pawns[0];
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);

    // Wave 1: 4 healthy raiders approach from East flank against fresh open camp
    const r1 = makeRaider(template, 'w16_r1', 'Krag', cx + 12.5, cy + 0.5, 'rifle', 130);
    const r2 = makeRaider(template, 'w16_r2', 'Vex', cx + 13.5, cy + 1.5, 'smg', 130);
    const r3 = makeRaider(template, 'w16_r3', 'Brute', cx + 12.5, cy + 2.5, 'pistol', 130);
    const r4 = makeRaider(template, 'w16_r4', 'Sable', cx + 11.5, cy + 1.5, 'pistol', 130);
    s.pawns.push(r1, r2, r3, r4);

    const resourcesBeforeRaid = { ...s.resources };
    const raiderHpBefore = [r1, r2, r3, r4].map((r) => ({ id: r.id, hp: r.hp, maxHp: r.maxHp, weapon: r.weapon }));

    // Step 3 coarse ticks during the SAME healthy Wave 1 -> planRaiderCommanderTactic fires ONCE!
    stepLiveRuntimeBridge(s);
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);

    const cmdAfterWave1 = getRaiderCommanderSummary(s);
    check(
      cmdAfterWave1.lastTactic === 'probe_weak_flank' && cmdAfterWave1.historyCount === 1,
      `Wave 1 against open camp must plan probe_weak_flank STRICTLY ONCE (tactic=${cmdAfterWave1.lastTactic}, count=${cmdAfterWave1.historyCount})`
    );
    check(
      (s.campNews?.entries ?? []).some(
        (e) => e.title === 'Raider Flank Probe' && e.text.toLowerCase().includes('probe')
      ),
      `Wave 1 must post crisp English commander flank probe callout to campNews (got ${JSON.stringify((s.campNews?.entries ?? []).map((e) => e.title))})`
    );
    for (const before of raiderHpBefore) {
      const now = s.pawns.find((p) => p.id === before.id)!;
      check(
        now.hp === before.hp &&
          now.maxHp === before.maxHp &&
          now.weapon === before.weapon &&
          !now.fleeing,
        `Commander planning must NEVER nerf raider stats or force premature retreat (${before.id})`
      );
    }
    check(
      JSON.stringify(s.resources) === JSON.stringify(resourcesBeforeRaid),
      'Commander planning must NEVER conjure or alter colony resources'
    );

    // Mid-wave real attrition: 1 dead, 1 downed & bleeding -> evaluateRaiderMoraleAndRetreat triggers buddy-carry extraction!
    r4.dead = true;
    r4.hp = 0;
    r3.downed = true;
    r3.hp = 12;
    r3.bleeding = 1.2;

    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    const cmdAfterExtraction1 = getRaiderCommanderSummary(s);
    check(
      cmdAfterExtraction1.lastTactic === 'rally_and_recover_wounded' &&
        cmdAfterExtraction1.woundedRecoveredTotal === 1 &&
        r1.fleeing === true &&
        r2.fleeing === true &&
        r1.maxHp === 130 &&
        r2.maxHp === 130,
      `Broken Wave 1 must trigger buddy-carry extraction without nerfing raider HP (tactic=${cmdAfterExtraction1.lastTactic}, recovered=${cmdAfterExtraction1.woundedRecoveredTotal})`
    );
    check(
      (s.campNews?.entries ?? []).some(
        (e) =>
          e.title === 'Raider Wounded Extraction' &&
          e.text.toLowerCase().includes('extracting wounded')
      ),
      `Wounded extraction must post crisp English callout to campNews (got ${JSON.stringify((s.campNews?.entries ?? []).map((e) => [e.title, e.text]))})`
    );

    // Additional coarse tick while Wave 1 survivors are still retreating must NOT double-count extraction!
    const histCountBeforeRepeat = cmdAfterExtraction1.historyCount;
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    const cmdAfterExtraction2 = getRaiderCommanderSummary(s);
    check(
      cmdAfterExtraction2.woundedRecoveredTotal === 1 &&
        cmdAfterExtraction2.historyCount === histCountBeforeRepeat,
      'Repeated ticks during same retreating wave must NOT double-record extraction memory'
    );

    // Wave 2: Clear Wave 1, harden South flank memory & scout intel -> new wave triggers feint_and_flank!
    s.pawns = s.pawns.filter((p) => p.faction !== 'raider');
    s.raidsDefeated += 1;
    s.gameTime += 25;
    stepLiveRuntimeBridge(s); // clears active raid tracking cleanly

    recordFlankRaidExperience(s, {
      flank: 'S',
      witnessId: s.pawns[0].id,
      enemyWeapon: 'pistol',
      breachX: cx,
      breachY: cy + 10,
      casualtiesOnFlank: 0,
    });
    const tm = getTacticalMedicine17State(s);
    tm.flankMemory.S.watchpostCoverBonus = 0.7;
    tm.flankMemory.S.currentExposure = 24;
    tm.flankMemory.S.safePatrolRouteActive = true;
    recordEnemyScoutObservation(s, {
      factionId: 'raiders',
      flank: 'S',
      observedProfile: 'sandbag_line',
      observedTurrets: 1,
      observedCoverScore: 0.75,
      casualtiesSufferedHere: 3,
      scoutEscaped: true,
    });

    s.day += 1;
    s.gameTime += 120;
    const r5 = makeRaider(template, 'w16_r5', 'Dax', cx + 0.5, cy + 12.5, 'rifle', 135);
    const r6 = makeRaider(template, 'w16_r6', 'Mora', cx + 1.5, cy + 12.5, 'smg', 135);
    s.pawns.push(r5, r6);

    stepLiveRuntimeBridge(s);
    const cmdAfterWave2 = getRaiderCommanderSummary(s);
    check(
      cmdAfterWave2.lastTactic === 'feint_and_flank' &&
        cmdAfterWave2.lastFeintFlank === 'S' &&
        cmdAfterWave2.lastPrimaryFlank !== 'S',
      `Wave 2 after hardened South flank must trigger feint_and_flank (tactic=${cmdAfterWave2.lastTactic}, feint=${cmdAfterWave2.lastFeintFlank}, primary=${cmdAfterWave2.lastPrimaryFlank})`
    );
    check(
      (s.campNews?.entries ?? []).some((e) => e.title === 'Raider Feint & Flank'),
      'Wave 2 feint tactic must post Raider Feint & Flank callout to campNews'
    );

    // Wave 3: Fortified Era 2+ settlement -> triggers parley_demand warning!
    const sFort = makeWave16Colony(160303);
    sFort.day = 14;
    sFort.research.unlocked.electricity = true;
    sFort.research.unlocked.armory = true;
    sFort.research.unlocked.precision_turrets = true;
    for (const p of sFort.pawns) p.weapon = 'rifle';
    const fx = Math.floor(sFort.width / 2);
    const fy = Math.floor(sFort.height / 2);
    placeStructure(sFort, fx - 3, fy - 3, 'turret');
    placeStructure(sFort, fx + 3, fy - 3, 'turret');
    for (let dx = -5; dx <= 5; dx++) {
      placeStructure(sFort, fx + dx, fy + 5, 'stone_wall');
    }
    for (let dx = -3; dx <= 3; dx++) {
      placeStructure(sFort, fx + dx, fy + 4, 'sandbag');
    }
    markGridDirty(sFort);

    const fRaiders = [
      makeRaider(sFort.pawns[0], 'w16_fr1', 'Garr', fx + 12.5, fy + 0.5, 'rifle', 140),
      makeRaider(sFort.pawns[0], 'w16_fr2', 'Tarn', fx + 13.5, fy + 1.5, 'smg', 140),
      makeRaider(sFort.pawns[0], 'w16_fr3', 'Rusk', fx + 12.5, fy + 2.5, 'pistol', 140),
    ];
    sFort.pawns.push(...fRaiders);

    const silverBeforeParley = sFort.resources.silver;
    stepLiveRuntimeBridge(sFort);
    sFort.gameTime += 25;
    stepLiveRuntimeBridge(sFort);

    const snapFort = getLiveColonyRuntimeSnapshot(sFort);
    check(
      snapFort.raiderCommanderSummary.lastTactic === 'parley_demand' &&
        snapFort.raiderCommanderSummary.parleysIssued === 1 &&
        snapFort.raiderCommanderSummary.historyCount === 1,
      `Fortified Era 2+ raid must issue parley_demand once per wave (got ${JSON.stringify(snapFort.raiderCommanderSummary)})`
    );
    check(
      (sFort.campNews?.entries ?? []).some(
        (e) => e.title === 'Raider Parley Warning' && e.text.includes('silver')
      ),
      'Fortified Era 2+ parley must post Raider Parley Warning with silver demand to campNews'
    );
    check(
      sFort.resources.silver === silverBeforeParley &&
        fRaiders.every((r) => r.hp === 140 && r.maxHp === 140),
      'Parley warning must not alter silver or nerf raider HP'
    );
  }

  // =========================================================================
  // 3. Multi-Day Live Autopilot Save Budget (< 120 KB) + Closed-Gate Safety
  // =========================================================================
  let autopilotSaveKb = 0;
  {
    const s = createInitialGameState(
      'Wave16 Watch',
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew(),
      [],
      false,
      false,
      true
    );
    s.nextEventAt = 1e9;
    activateAutopilot(s);
    s.speed = 3;

    const initialLiving = s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
    for (let i = 0; i < 1100; i++) {
      s.pendingEvent = null;
      s.pendingRaidNegotiation = null;
      if (s.speed === 0) s.speed = 3;
      stepSimulation(s, 0.09);
    }

    const eb = getEverydayBonds16State(s);
    check(
      s.day >= 3 && (eb.familyLegacy?.lastStepDay ?? 0) >= 3,
      `Live Autopilot multi-day simulation must step daily family legacy automatically (day=${s.day}, lastStepDay=${eb.familyLegacy?.lastStepDay})`
    );
    check(
      s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length <= initialLiving,
      'Closed-gate Autopilot must never silently spawn Gen-2 colonists'
    );

    const saveRes = saveGame(s);
    check(saveRes.ok, `Autopilot saveGame must succeed (${saveRes.error ?? 'ok'})`);
    autopilotSaveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      (saveRes.bytes ?? 0) < 120 * 1024,
      `Autopilot save with live family legacy & commander wiring must remain < 120 KB (got ${autopilotSaveKb.toFixed(1)} KB)`
    );

    stopAutopilot(s);
    if (s.colonyId) deleteSaveSlot(s.colonyId);
  }

  return {
    assertions,
    detail: `Wave 16 Live Family Legacy & Raider Commander Runtime Wiring verified (daily family step, closed-gate zero-spawn safety, open-gate Gen-2 welcome, once-per-wave commander tactic/feint/parley/extraction callouts, zero enemy nerfs, Autopilot save=${autopilotSaveKb.toFixed(1)}KB < 120KB).`,
  };
}
