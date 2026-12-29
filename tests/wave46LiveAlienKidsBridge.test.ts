import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  LIVE_ALIEN_ASCENSION_START_DAY,
  LIVE_CHILD_ADULT_GRADUATION_DAYS,
  ascendLiveColonistToAndroid,
  buildLiveAlienStructure,
  forgeLiveAlienGear,
  getLiveAiMindStream,
  getLiveAlienAscensionSnapshot,
  getLiveDynastyInnovSnapshot,
  startLiveXenoDecoding,
  stepLiveAlienTechDaily,
  stepLiveRuntimeBridge,
  triggerLiveRaidAlienSalvageDiscovery,
  type CompactLiveAlienAscensionSave,
  type CompactLiveDynastyInnovSave,
  type DynastyChildActivity,
  type DynastyChildGrowthPhase,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Structure, StructureType } from '../src/game/types';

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

function makeWave46Colony(
  seed = 460101,
  day = 12,
  hour = 10,
  crewOverride?: ReturnType<typeof generateStartingCrew>
): GameState {
  const s = runWithClock({ rng: seed, sequence: 46000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave46AlienKids-${seed}`,
      'temperate',
      'summer',
      'crashlanded',
      crewOverride ? structuredClone(crewOverride) : generateStartingCrew('crashlanded', false),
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
  clearArea(s, cx - 18, cy - 18, cx + 18, cy + 18);
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.groundItems = [];
  s.crashPods = [];
  s.projectiles = [];
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.pendingEvent = null;
  s.nextEventAt = 1e9;
  s.day = day;
  s.hour = hour;
  s.season = 'summer';
  s.gameTime = day * SECONDS_PER_DAY + (hour / 24) * SECONDS_PER_DAY;
  s.speed = 1;
  s.weather = { type: 'clear', endsAt: 1e9 };

  while (s.pawns.length < 5) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `w46-pawn-${idx}`,
      name: `Pioneer ${idx}`,
      thoughts: [],
      memories: [],
      skills: { ...base.skills, construction: 10, intellectual: 11 },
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
    p.mood = 84;
    p.targetMood = 84;
    p.mentalBreakUntil = 0;
    p.x = cx - 2 + i;
    p.y = cy + 2;
    p.skills.intellectual = Math.max(10, p.skills.intellectual);
    p.skills.construction = Math.max(9, p.skills.construction);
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
  placeBuilt(s, cx + 4, cy - 4, 'table');

  buildBoxRoom(s, cx - 7, cy + 4, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy + 5, 'hearth_cafe');
  placeBuilt(s, cx - 5, cy + 5, 'tavern_bar');
  placeBuilt(s, cx - 4, cy + 5, 'table');

  placeBuilt(s, cx - 10, cy - 1, 'solar_panel');
  placeBuilt(s, cx - 10, cy, 'geothermal_generator');
  placeBuilt(s, cx - 11, cy - 1, 'battery');
  s.batteryCharge = 240;

  s.resources.wood = 900;
  s.resources.stone = 800;
  s.resources.steel = 1500;
  s.resources.component = 90;
  s.resources.meal = 80;
  s.resources.raw_food = 80;
  s.resources.medicine = 25;
  s.resources.silver = 2500;
  s.resources.chemfuel = 120;

  startHandsFree(s);
  setPolicy(s, { mode: 'delegate', radius: 24, reserve: 30, woodTarget: 120 });
  activateAutopilot(s);
  if (s.autonomy) s.autonomy.nextCheck = 1e9;
  markGridDirty(s);
  return s;
}

function seedSalvagePoolForTest(
  s: GameState,
  counts: { xeno_core: number; phase_alloy: number; bio_circuit: number; zero_point_cell: number }
): void {
  const aug = s as unknown as {
    livingExpansion?: { alienAscension?: CompactLiveAlienAscensionSave };
    wave46AlienAscension?: CompactLiveAlienAscensionSave;
  };
  const saved = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;
  if (!saved || !saved.p) return;
  (saved.p as { sv?: number[] }).sv = [
    counts.xeno_core,
    counts.phase_alloy,
    counts.bio_circuit,
    counts.zero_point_cell,
  ];
}

export function runWave46LiveAlienKidsBridgeTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: boolean, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 46 Live Alien & Kids Bridge FAIL: ${msg}`);
    }
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  try {
    // ------------------------------------------------------------------------
    // 1. Strict Day 1-9 untouched & pure read-only getLiveAlienAscensionSnapshot
    // ------------------------------------------------------------------------
    check(
      LIVE_ALIEN_ASCENSION_START_DAY === 10,
      `LIVE_ALIEN_ASCENSION_START_DAY must be 10 (got ${LIVE_ALIEN_ASCENSION_START_DAY})`
    );
    check(
      LIVE_CHILD_ADULT_GRADUATION_DAYS === 8,
      `LIVE_CHILD_ADULT_GRADUATION_DAYS must be 8 (got ${LIVE_CHILD_ADULT_GRADUATION_DAYS})`
    );

    for (const earlyDay of [1, 5, 9]) {
      const early = makeWave46Colony(460000 + earlyDay, earlyDay, 10);
      const keysBefore = Object.keys(early).sort().join(',');

      const snapBefore = getLiveAlienAscensionSnapshot(early);
      check(
        !snapBefore.initialized &&
          !snapBefore.unlocked &&
          snapBefore.unlockDay === 10 &&
          snapBefore.saveBytes === 0 &&
          snapBefore.totalSalvageCount === 0 &&
          snapBefore.unlockedTechs.length === 0,
        `Day ${earlyDay} pure snapshot must report uninitialized/locked with 0 bytes`
      );
      check(
        Object.keys(early).sort().join(',') === keysBefore &&
          !(early as unknown as { livingExpansion?: { alienAscension?: unknown } }).livingExpansion
            ?.alienAscension &&
          !(early as unknown as { wave46AlienAscension?: unknown }).wave46AlienAscension,
        `Day ${earlyDay} getLiveAlienAscensionSnapshot must not mutate GameState`
      );

      stepLiveRuntimeBridge(early, 1 / 30);
      const steelBeforeAlien = early.resources.steel;
      const silverBeforeAlien = early.resources.silver;
      const dailyEarly = stepLiveAlienTechDaily(early);
      const raidEarly = triggerLiveRaidAlienSalvageDiscovery(early, {
        raidSucceeded: true,
        sourceFactionName: 'Iron Raiders',
        forceVaultBreach: true,
      });
      const decodeEarly = startLiveXenoDecoding(early, 'phase_lance_rifle');
      const forgeEarly = forgeLiveAlienGear(early, 'phase_lance_rifle');
      const androidEarly = ascendLiveColonistToAndroid(early, early.pawns[0].id);
      const structEarly = buildLiveAlienStructure(early, 'zero_point_generator');

      check(
        dailyEarly === null &&
          !raidEarly.discovered &&
          raidEarly.tooEarly === true &&
          !decodeEarly.ok &&
          !forgeEarly.ok &&
          !androidEarly.ok &&
          !structEarly.ok &&
          early.resources.steel === steelBeforeAlien &&
          early.resources.silver === silverBeforeAlien &&
          !(early as unknown as { livingExpansion?: { alienAscension?: unknown } }).livingExpansion
            ?.alienAscension &&
          !(early as unknown as { wave46AlienAscension?: unknown }).wave46AlienAscension,
        `Day ${earlyDay} must leave Alien Ascension 100% untouched with 0 mutations and 0 resource loss`
      );
      stopAutopilot(early);
    }

    // ------------------------------------------------------------------------
    // 2. Day 10+ Offensive Raid Salvage Discovery & Plain-English Storytelling
    // ------------------------------------------------------------------------
    const alienCol = makeWave46Colony(460010, 10, 10);
    const failedRaid = triggerLiveRaidAlienSalvageDiscovery(alienCol, {
      raidSucceeded: false,
      sourceFactionName: 'Crimson Raiders',
    });
    check(
      !failedRaid.discovered && failedRaid.artifactsAwarded.length === 0,
      'Failed offensive raid must never award Alien Salvage artifacts'
    );

    const breachRes = triggerLiveRaidAlienSalvageDiscovery(alienCol, {
      raidSucceeded: true,
      sourceFactionName: 'Obsidian Syndicate',
      rivalTechTier: 'spacer',
      forceVaultBreach: true,
    });
    const snapAfterBreach = getLiveAlienAscensionSnapshot(alienCol);
    check(
      breachRes.discovered &&
        breachRes.artifactsAwarded.length >= 1 &&
        breachRes.artifactsAwarded.length <= 2 &&
        Boolean(breachRes.chronicleLine && breachRes.chronicleLine.includes('Alien Crash Journey')) &&
        snapAfterBreach.initialized &&
        snapAfterBreach.totalSalvageCount === breachRes.artifactsAwarded.length &&
        snapAfterBreach.totalRaidsDiscovered === 1 &&
        snapAfterBreach.provenance.length === 1,
      `Day 10 offensive raid victory must award 1-2 rare Alien Salvage Artifacts with Alien Crash Journey storytelling (got ${JSON.stringify(breachRes)})`
    );

    const salvageNews = (alienCol.campNews?.entries ?? []).filter((e) =>
      e.title.includes('Alien Salvage Recovered')
    );
    const alienMind = getLiveAiMindStream(alienCol).thoughts.filter(
      (t) => t.actorId === 'xeno_decoding_director'
    );
    check(
      salvageNews.length >= 1 &&
        alienMind.length >= 1 &&
        salvageNews.every((e) => !e.title.includes('_') && !e.text.includes('_')),
      'Alien salvage discovery must emit vivid plain-English Chronicle & AI Mind entries with 0 snake_case'
    );

    // ------------------------------------------------------------------------
    // 3. Paid Xeno-Decoding Lab Reverse-Engineering, Daily Stepper & Zero Freebies
    // ------------------------------------------------------------------------
    // Broke colony check: zero freebies
    const brokeAlien = makeWave46Colony(460011, 10, 10);
    triggerLiveRaidAlienSalvageDiscovery(brokeAlien, {
      raidSucceeded: true,
      sourceFactionName: 'Broke Vault',
      forceVaultBreach: true,
    });
    seedSalvagePoolForTest(brokeAlien, {
      xeno_core: 2,
      phase_alloy: 2,
      bio_circuit: 2,
      zero_point_cell: 2,
    });
    brokeAlien.resources.steel = 10;
    brokeAlien.resources.silver = 10;
    brokeAlien.resources.component = 0;
    const brokeDecode = startLiveXenoDecoding(brokeAlien, 'phase_lance_rifle');
    check(
      !brokeDecode.ok &&
        brokeAlien.resources.steel === 10 &&
        brokeAlien.resources.silver === 10 &&
        brokeAlien.resources.component === 0 &&
        getLiveAlienAscensionSnapshot(brokeAlien).activeDecoding === null,
      'Zero freebies: broke colony must fail startLiveXenoDecoding with 0 material deduction'
    );
    stopAutopilot(brokeAlien);

    // Seed sufficient raid salvage into alienCol for full end-to-end decode -> craft -> ascend -> build
    seedSalvagePoolForTest(alienCol, {
      xeno_core: 10,
      phase_alloy: 10,
      bio_circuit: 10,
      zero_point_cell: 10,
    });
    alienCol.resources.steel = 3000;
    alienCol.resources.silver = 4000;
    alienCol.resources.component = 150;

    // Locked gear/structure must fail cleanly before decoding
    const lockedForge = forgeLiveAlienGear(alienCol, 'phase_lance_rifle');
    const lockedStruct = buildLiveAlienStructure(alienCol, 'zero_point_generator');
    const lockedAndroid = ascendLiveColonistToAndroid(alienCol, alienCol.pawns[0].id);
    check(
      !lockedForge.ok && !lockedStruct.ok && !lockedAndroid.ok,
      'Locked alien gear, structures, and android ascension must fail before Xeno-Decoding'
    );

    // Start decoding Phase-Lance Rifle (2 days, 60 steel, 120 silver, 4 component, 1 phase_alloy)
    const steelPre = alienCol.resources.steel;
    const silverPre = alienCol.resources.silver;
    const compPre = alienCol.resources.component ?? 0;
    const startRifle = startLiveXenoDecoding(alienCol, 'phase_lance_rifle');
    check(
      startRifle.ok &&
        alienCol.resources.steel === steelPre - 60 &&
        alienCol.resources.silver === silverPre - 120 &&
        (alienCol.resources.component ?? 0) === compPre - 4 &&
        getLiveAlienAscensionSnapshot(alienCol).activeDecoding?.blueprintId === 'phase_lance_rifle',
      `startLiveXenoDecoding must deduct exact real costs and queue phase_lance_rifle (${startRifle.reason})`
    );

    // Advance days through stepLiveRuntimeBridge until phase_lance_rifle unlocks
    let curDay = 10;
    for (let step = 0; step < 5; step++) {
      curDay += 1;
      alienCol.day = curDay;
      alienCol.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(alienCol, 1 / 30);
      if (getLiveAlienAscensionSnapshot(alienCol).unlockedTechs.includes('phase_lance_rifle')) {
        break;
      }
    }
    const snapAfterRifle = getLiveAlienAscensionSnapshot(alienCol);
    check(
      snapAfterRifle.unlockedTechs.includes('phase_lance_rifle') &&
        snapAfterRifle.activeDecoding === null &&
        snapAfterRifle.modifiers.civEra === 'alien',
      'stepLiveAlienTechDaily inside stepLiveRuntimeBridge must complete Xeno-Decoding and advance era to alien'
    );

    // Forge Phase-Lance Rifle
    const forgeRes = forgeLiveAlienGear(alienCol, 'phase_lance_rifle');
    const snapAfterForge = getLiveAlienAscensionSnapshot(alienCol);
    check(
      forgeRes.ok &&
        snapAfterForge.craftedEquipment.phase_lance_rifle === 1 &&
        snapAfterForge.modifiers.combatPowerBonusPct >= 12,
      `forgeLiveAlienGear must craft Phase-Lance Rifle and raise combatPowerBonusPct (${forgeRes.reason})`
    );

    // Decode & ascend colonist to Xeno-Android
    const startAndroid = startLiveXenoDecoding(alienCol, 'xeno_android_chassis');
    check(startAndroid.ok, `startLiveXenoDecoding(xeno_android_chassis) must succeed (${startAndroid.reason})`);
    for (let step = 0; step < 7; step++) {
      curDay += 1;
      alienCol.day = curDay;
      alienCol.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(alienCol, 1 / 30);
      if (getLiveAlienAscensionSnapshot(alienCol).unlockedTechs.includes('xeno_android_chassis')) {
        break;
      }
    }
    const targetPawn = alienCol.pawns[0];
    targetPawn.bleeding = 18;
    const ascRes = ascendLiveColonistToAndroid(alienCol, targetPawn.id);
    const snapAfterAsc = getLiveAlienAscensionSnapshot(alienCol);
    check(
      ascRes.ok &&
        Boolean(ascRes.android && ascRes.ideoligionReaction) &&
        targetPawn.bleeding === 0 &&
        targetPawn.epithet === 'Xeno-Android' &&
        snapAfterAsc.androids.length === 1 &&
        snapAfterAsc.modifiers.androidWorkEfficiencyBonusPct === 28,
      `ascendLiveColonistToAndroid must ascend colonist with bleeding immunity, +28% efficiency & Ideoligion reaction (${ascRes.reason})`
    );

    // Decode & build Zero-Point Generator (+5000W) and Bio-Alloy Wall (wall self-heal)
    for (const bpId of ['zero_point_generator', 'bio_alloy_wall', 'anti_grav_skimmer'] as const) {
      const sRes = startLiveXenoDecoding(alienCol, bpId);
      check(sRes.ok, `startLiveXenoDecoding(${bpId}) must succeed (${sRes.reason})`);
      for (let step = 0; step < 6; step++) {
        curDay += 1;
        alienCol.day = curDay;
        alienCol.gameTime += SECONDS_PER_DAY;
        stepLiveRuntimeBridge(alienCol, 1 / 30);
        if (getLiveAlienAscensionSnapshot(alienCol).unlockedTechs.includes(bpId)) {
          break;
        }
      }
      const bRes = buildLiveAlienStructure(alienCol, bpId);
      check(bRes.ok, `buildLiveAlienStructure(${bpId}) must succeed (${bRes.reason})`);
    }

    const snapAllBuilt = getLiveAlienAscensionSnapshot(alienCol);
    check(
      snapAllBuilt.builtCivics.zero_point_generator === 1 &&
        snapAllBuilt.builtCivics.bio_alloy_wall === 1 &&
        snapAllBuilt.builtTransports.anti_grav_skimmer === 1 &&
        snapAllBuilt.modifiers.cleanPowerWatts === 5000 &&
        snapAllBuilt.modifiers.wallSelfHealPerDayPct === 22 &&
        snapAllBuilt.modifiers.raidSpeedBonusPct >= 22,
      'Built alien structures must apply capped clean power, wall self-heal, and raid speed modifiers'
    );

    // Verify daily Bio-Alloy Wall self-heal & Zero-Point battery top-up on next day rollover
    const cx = Math.floor(alienCol.width / 2);
    const cy = Math.floor(alienCol.height / 2);
    const wallTile = alienCol.tiles[cy - 5][cx - 7];
    check(Boolean(wallTile.structure), 'Test colony wall tile must exist');
    wallTile.structure!.hp = 40;
    alienCol.batteryCharge = 100;
    curDay += 1;
    alienCol.day = curDay;
    alienCol.gameTime += SECONDS_PER_DAY;
    stepLiveRuntimeBridge(alienCol, 1 / 30);
    check(
      wallTile.structure!.hp > 40 && (alienCol.batteryCharge ?? 0) > 100,
      `Daily Alien Ascension modifiers must self-heal damaged walls (hp=${wallTile.structure!.hp}) and top up battery (${alienCol.batteryCharge})`
    );

    // Compact payload strictly < 1.2 KB
    const finalAlienSnap = getLiveAlienAscensionSnapshot(alienCol);
    check(
      finalAlienSnap.saveBytes > 0 && finalAlienSnap.saveBytes < 1200,
      `alienAscension compact save must stay strictly < 1.2 KB (got ${finalAlienSnap.saveBytes}B)`
    );
    stopAutopilot(alienCol);

    // ------------------------------------------------------------------------
    // 4. Wave 46 Living & Moving Dynasty Children + 8-Day Real Adult Graduation
    // ------------------------------------------------------------------------
    const kidsCol = makeWave46Colony(460012, 12, 10);
    stepLiveRuntimeBridge(kidsCol, 1 / 30);
    check(
      getLiveDynastyInnovSnapshot(kidsCol).marriages.length === 1,
      'Day 12 must establish first colony marriage'
    );

    // Day 13: newborn child arrives
    kidsCol.day = 13;
    kidsCol.gameTime += SECONDS_PER_DAY;
    stepLiveRuntimeBridge(kidsCol, 1 / 30);
    const kidSnap13 = getLiveDynastyInnovSnapshot(kidsCol);
    const child13 = kidSnap13.children[0];
    const validActivities: readonly DynastyChildActivity[] = [
      'playing_courtyard',
      'shadowing_mentor',
      'light_errands',
      'schooling_desk',
    ];
    check(
      Boolean(child13) &&
        child13.growthPhase === 'infant' &&
        child13.growthDaysRemaining === 8 &&
        !child13.graduatedToAdult &&
        child13.adultPawnId === null &&
        validActivities.includes(child13.activity) &&
        Number.isFinite(child13.x) &&
        Number.isFinite(child13.y),
      `Day 13 newborn must start as living infant with activity & roaming coords (${JSON.stringify(child13)})`
    );

    // Verify deterministic roaming movement across simulated seconds on Day 15
    kidsCol.day = 15;
    kidsCol.gameTime += 2 * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(kidsCol, 1 / 30);
    const visitedCoords = new Set<string>();
    const activitiesSeen = new Set<DynastyChildActivity>();
    for (let sec = 0; sec < 36; sec += 4) {
      kidsCol.gameTime += 4;
      stepLiveRuntimeBridge(kidsCol, 1 / 30);
      const cNow = getLiveDynastyInnovSnapshot(kidsCol).children.find((c) => c.id === child13.id)!;
      visitedCoords.add(`${cNow.x},${cNow.y}`);
      activitiesSeen.add(cNow.activity);
    }
    check(
      visitedCoords.size >= 2,
      `Living child must roam across multiple map coordinates over time (visited=${Array.from(visitedCoords).join(' ')})`
    );

    // Track explicit 8-day timeline: Infant (Day 0-2) -> Child (Day 2-5) -> Apprentice (Day 5-8) -> Real Adult Colonist on Day 8+
    const phasesSeen = new Set<DynastyChildGrowthPhase>(['infant']);
    const pawnsBeforeGrad = kidsCol.pawns.length;
    let graduatedDaySeen: number | null = null;

    for (let d = 15; d <= 21; d++) {
      kidsCol.day = d;
      kidsCol.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(kidsCol, 1 / 30);
      const cNow = getLiveDynastyInnovSnapshot(kidsCol).children.find((c) => c.id === child13.id)!;
      phasesSeen.add(cNow.growthPhase);
      activitiesSeen.add(cNow.activity);
      if (d < 21) {
        check(
          !cNow.graduatedToAdult && cNow.adultPawnId === null,
          `Child must not become a full adult pawn before Day 8 (day=${d}, age=${cNow.ageDays})`
        );
      } else {
        graduatedDaySeen = cNow.adultGraduationDay;
      }
    }

    const kidSnap21 = getLiveDynastyInnovSnapshot(kidsCol);
    const adultChild = kidSnap21.children.find((c) => c.id === child13.id)!;
    const spawnedPawn = kidsCol.pawns.find((p) => p.id === adultChild.adultPawnId);

    check(
      phasesSeen.has('infant') &&
        phasesSeen.has('child') &&
        phasesSeen.has('apprentice') &&
        phasesSeen.has('adult') &&
        adultChild.graduatedToAdult &&
        adultChild.growthPhase === 'adult' &&
        adultChild.growthDaysRemaining === 0 &&
        graduatedDaySeen === 21,
      `Child must traverse Infant(0-2)->Child(2-5)->Apprentice(5-8)->Adult(8+) timeline (seen=${Array.from(phasesSeen).join(',')})`
    );
    check(
      Boolean(spawnedPawn) &&
        kidsCol.pawns.length === pawnsBeforeGrad + 1 &&
        spawnedPawn!.faction === 'colony' &&
        spawnedPawn!.isYouth === false &&
        spawnedPawn!.age === 18 &&
        spawnedPawn!.name === adultChild.name &&
        spawnedPawn!.trait === adultChild.inheritedTrait &&
        spawnedPawn!.roles.builder === true &&
        spawnedPawn!.roles.hauler === true,
      `Day 8+ graduation must spawn a REAL working Adult Colonist Pawn with inherited trait & skills (pawn=${spawnedPawn?.id})`
    );
    check(
      activitiesSeen.size >= 2,
      `Living child must engage in multiple daily activities across childhood (seen=${Array.from(activitiesSeen).join(',')})`
    );

    const adultGradNews = (kidsCol.campNews?.entries ?? []).filter((e) =>
      e.title.includes('Adult Colonist Graduation')
    );
    check(
      adultGradNews.length >= 1 &&
        adultGradNews.every((e) => !e.title.includes('_') && !e.text.includes('_')),
      'Day 8+ Adult Colonist Graduation must log a plain-English Chronicle entry with 0 snake_case'
    );
    check(
      kidSnap21.saveBytes > 0 && kidSnap21.saveBytes < 1400,
      `dynastyInnov compact save with living/moving kids must stay strictly < 1.4 KB (got ${kidSnap21.saveBytes}B)`
    );
    stopAutopilot(kidsCol);

    // ------------------------------------------------------------------------
    // 5. Day-61 Save < 116 KB, Mirror Deduplication & Lossless Reload
    // ------------------------------------------------------------------------
    const day61 = makeWave46Colony(460061, 61, 10);
    stepLiveRuntimeBridge(day61, 1 / 30);
    triggerLiveRaidAlienSalvageDiscovery(day61, {
      raidSucceeded: true,
      sourceFactionName: 'Starfall Collective',
      rivalTechTier: 'ancient',
      forceVaultBreach: true,
    });
    seedSalvagePoolForTest(day61, {
      xeno_core: 2,
      phase_alloy: 2,
      bio_circuit: 2,
      zero_point_cell: 2,
    });
    startLiveXenoDecoding(day61, 'phase_lance_rifle');
    day61.day = 62;
    day61.gameTime += SECONDS_PER_DAY;
    stepLiveRuntimeBridge(day61, 1 / 30);

    const d61AlienBefore = getLiveAlienAscensionSnapshot(day61);
    const d61KidsBefore = getLiveDynastyInnovSnapshot(day61);
    check(
      d61AlienBefore.initialized && d61AlienBefore.saveBytes < 1200,
      `Day-61 alienAscension payload must stay < 1.2 KB (got ${d61AlienBefore.saveBytes}B)`
    );

    const saveRes = saveGame(day61);
    check(saveRes.ok, `Day-61 saveGame must succeed (${saveRes.error ?? ''})`);
    createdSlotIds.push(day61.colonyId);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      saveKb > 1 && saveKb < 116,
      `Full Day-61 Autopilot save with Alien Ascension & Living Kids must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    // Verify storage.ts deduplicated wave46AlienAscension top-level mirror
    const rawSaved = globalThis.localStorage.getItem(`rimfront_colony_v3_${day61.colonyId}`) ?? '';
    check(
      rawSaved.includes('"alienAscension"') && !rawSaved.includes('"wave46AlienAscension"'),
      'storage.ts compactRuntimeBridgeMetadata must preserve livingExpansion.alienAscension and deduplicate wave46AlienAscension'
    );

    const loaded = loadSaveSlot(day61.colonyId);
    check(loaded !== null, 'Day-61 save must load cleanly');
    const reloadedAlien = getLiveAlienAscensionSnapshot(loaded!);
    const reloadedKids = getLiveDynastyInnovSnapshot(loaded!);
    check(
      reloadedAlien.initialized &&
        reloadedAlien.totalRaidsDiscovered === d61AlienBefore.totalRaidsDiscovered &&
        reloadedAlien.activeDecoding?.blueprintId === d61AlienBefore.activeDecoding?.blueprintId &&
        reloadedKids.initialized &&
        reloadedKids.children.length === d61KidsBefore.children.length &&
        (reloadedKids.children[0]?.x ?? -1) === (d61KidsBefore.children[0]?.x ?? -1) &&
        (reloadedKids.children[0]?.activity ?? '') === (d61KidsBefore.children[0]?.activity ?? ''),
      'Save/load round-trip must losslessly preserve Alien Ascension and Living Moving Children state'
    );
    stopAutopilot(day61);

    // ------------------------------------------------------------------------
    // 6. 30Hz === 60Hz Deterministic Parity
    // ------------------------------------------------------------------------
    const crewTemplate = generateStartingCrew('crashlanded', false);
    const runParity = (hz: 30 | 60) => {
      const simCol = makeWave46Colony(460777, 14, 10, crewTemplate);
      triggerLiveRaidAlienSalvageDiscovery(simCol, {
        raidSucceeded: true,
        sourceFactionName: 'Void Marauders',
        forceVaultBreach: true,
      });
      const dt = 1 / hz;
      const totalTicks = 20 * hz;
      for (let i = 0; i < totalTicks; i++) {
        stepSimulation(simCol, dt);
      }
      const alienSnap = getLiveAlienAscensionSnapshot(simCol);
      const kidsSnap = getLiveDynastyInnovSnapshot(simCol);
      const rawAlien = (
        simCol as unknown as {
          livingExpansion?: { alienAscension?: CompactLiveAlienAscensionSave };
        }
      ).livingExpansion?.alienAscension;
      const rawKids = (
        simCol as unknown as {
          livingExpansion?: { dynastyInnov?: CompactLiveDynastyInnovSave };
        }
      ).livingExpansion?.dynastyInnov;
      stopAutopilot(simCol);
      return {
        alienWire: JSON.stringify(rawAlien),
        kidsWire: JSON.stringify(rawKids),
        alienSnap,
        kidsSnap,
      };
    };

    const r30 = runParity(30);
    const r60 = runParity(60);
    check(
      r30.alienSnap.initialized &&
        r30.kidsSnap.initialized &&
        r30.alienWire === r60.alienWire &&
        r30.kidsWire === r60.kidsWire,
      '30Hz === 60Hz deterministic parity must match bit-for-bit for Alien Ascension and Living Moving Children'
    );

    // ------------------------------------------------------------------------
    // 7. Static Audits (0 Math.random() & ESM circular TDZ literal-const guard)
    // ------------------------------------------------------------------------
    const bridgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
      'utf8'
    );
    const w46Idx = bridgeSrc.indexOf(
      'Wave 46 Track 4 — Live Alien Salvage, Xeno-Decoding Lab & Ascension Bridge'
    );
    const pubIdx = bridgeSrc.indexOf('// Public Entry Points', w46Idx);
    const w46Slice = w46Idx >= 0 && pubIdx > w46Idx ? bridgeSrc.slice(w46Idx, pubIdx) : '';

    check(
      w46Slice.length > 1000 && !w46Slice.includes('Math.random('),
      'Wave 46 live Alien Ascension bridge must contain 0 Math.random() calls'
    );
    check(
      w46Slice.includes('export const LIVE_ALIEN_ASCENSION_START_DAY = 10;') &&
        !w46Slice.includes('= MIN_RAID_DISCOVERY_DAY'),
      'Wave 46 top-level constants must use literal numbers (ESM circular TDZ guard)'
    );

    const summary = `Wave 46 Live Alien Salvage, Xeno-Decoding Lab & Living Moving Children Bridge verified (${assertions} assertions: Day 1-9 untouched, Day 10+ Offensive Raid discovery, multi-day Xeno-Decoding, paid gear/android/marvel actions, living roaming kids with 8-day real adult colonist graduation, alien payload=${finalAlienSnap.saveBytes}B < 1.2KB, Day-61 save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random()).`;

    return {
      passed: true,
      assertions,
      summary,
    };
  } finally {
    for (const id of createdSlotIds) {
      try {
        deleteSaveSlot(id);
      } catch {
        // ignore cleanup error
      }
    }
    restoreLs();
  }
}

if (process.argv[1]?.includes('wave46LiveAlienKidsBridge.test')) {
  const res = runWave46LiveAlienKidsBridgeTests();
  console.log(`PASS wave46LiveAlienKidsBridge (${res.assertions} assertions) — ${res.summary}`);
}
