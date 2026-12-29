import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  compactLivingExpansionMetadata,
  getLiveAiMindStream,
  getLiveAlienAscensionSnapshot,
  getLiveDomesticEconomy,
  getLiveGrandWorld,
  getLiveIdeoligion,
  LIVE_MAJOR_RAID_SALVAGE_COOLDOWN_DAYS,
  LIVE_MAJOR_RAID_SALVAGE_MIN_DEFEATED_RAIDERS,
  LIVE_MAJOR_RAID_SALVAGE_START_DAY,
  stepLiveAlienAscension,
  stepLiveAlienTechDaily,
  stepLiveRuntimeBridge,
  type LivingExpansionStorage,
} from '../src/game/liveRuntimeBridge';
import {
  createExoplanetNewWorldState,
  createInitialGameState,
  generateStartingCrew,
} from '../src/game/mapGen';
import {
  deleteSaveSlot,
  deserializeGameState,
  loadSaveSlot,
  saveGame,
  serializeGameState,
} from '../src/game/storage';
import { ALIEN_SALVAGE_IDS } from '../src/game/systems/alienTechAscension';
import type { GameState, Pawn } from '../src/game/types';

export interface Wave56LiveAlienDietFixReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const RAW_SNAKE_PROSE_RE =
  /\b(?:xeno_core|phase_alloy|bio_circuit|zero_point_cell|phase_lance_rifle|adaptive_phase_exo_armor|xeno_android_chassis|zero_point_generator|empathic_resonance_spire|raider_warband)\b/;

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
  };
}

function makeTestColony(seed: number, day = 1): GameState {
  const crew = generateStartingCrew('crashlanded', false);
  const s = createInitialGameState(
    `Wave56Test-${seed}`,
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
  s.day = day;
  s.hour = 10;
  s.gameTime = Math.max(1, (day - 1) * SECONDS_PER_DAY + 10 * (SECONDS_PER_DAY / 24));
  s.speed = 3;
  return s;
}

function makeNonColonyPawn(
  id: string,
  name: string,
  faction: Pawn['faction'],
  x: number,
  y: number,
  opts: {
    dead?: boolean;
    downed?: boolean;
    weapon?: Pawn['weapon'];
    hasArmor?: boolean;
    leavingTribute?: boolean;
  } = {}
): Pawn {
  const p: Pawn = {
    id,
    name,
    faction,
    x,
    y,
    hp: opts.dead ? 0 : opts.downed ? 12 : 95,
    maxHp: 100,
    food: 80,
    rest: 80,
    mood: 65,
    targetMood: 65,
    joy: 60,
    social: 60,
    comfort: 60,
    bleeding: 0,
    downed: Boolean(opts.downed),
    dead: Boolean(opts.dead),
    drafted: false,
    inCover: false,
    fleeing: false,
    facing: 1,
    bobPhase: 0,
    mentalBreakUntil: 0,
    attackCooldown: 0,
    skinColor: '#e0b896',
    shirtColor: '#8b2635',
    hairColor: '#2c1e16',
    trait: 'Steadfast',
    traitDesc: 'Calm under fire',
    weapon: opts.weapon ?? 'rifle',
    hasArmor: opts.hasArmor ?? true,
    carrying: null,
    path: [{ x: x + 1, y }],
    job: {
      type: 'idle',
      label: opts.leavingTribute ? 'Leaving with tribute' : 'Patrolling',
    },
    skills: {
      shooting: 8,
      melee: 6,
      construction: 4,
      mining: 3,
      growing: 2,
      cooking: 2,
      medical: 3,
      intellectual: 4,
    },
    roles: {
      doctor: false,
      cook: false,
      builder: false,
      grower: false,
      miner: false,
      researcher: false,
      hauler: false,
    },
    thoughts: Array.from({ length: 10 }, (_, idx) => ({
      id: `nc_thought_${idx}`,
      label: `Verbose transient thought #${idx} carried by ${name} during patrol`,
      moodDelta: idx % 2 === 0 ? 5 : -4,
      expiresAt: 9999999,
    })),
    memories: Array.from({ length: 10 }, (_, idx) => ({
      id: `nc_mem_${idx}`,
      kind: 'raid_survived',
      day: 10 + idx,
      hour: 12,
      moodDelta: 3,
      opinionDelta: 1,
      summary: `Long transient memory narrative #${idx} for non-colony unit ${name} that bloats saves.`,
    })),
    scars: [],
    lifeStats: {
      joinedDay: 1,
      structuresBuilt: 0,
      mealsCooked: 0,
      raidersDowned: 2,
      alliesRescued: 0,
      patientsTended: 0,
      cropsHarvested: 0,
      tilesMined: 0,
      researchPoints: 0,
      expeditionsReturned: 0,
    },
    lastWorkReason: 'Verbose transient non-colony AI work rationale string taking up save space',
    ...(faction === 'raider'
      ? {
          bodyParts: {
            head: { hp: 30, maxHp: 30, injured: false, scar: false, bionic: false },
            torso: { hp: 40, maxHp: 40, injured: false, scar: false, bionic: false },
            leftArm: { hp: 25, maxHp: 25, injured: false, scar: false, bionic: false },
            rightArm: { hp: 25, maxHp: 25, injured: false, scar: false, bionic: false },
            leftLeg: { hp: 25, maxHp: 25, injured: false, scar: false, bionic: false },
            rightLeg: { hp: 25, maxHp: 25, injured: false, scar: false, bionic: false },
          },
        }
      : {}),
  };
  const ext = p as unknown as Record<string, unknown>;
  ext.psych = {
    stress: 22,
    focus: 74,
    shortTermMemories: [{ id: 'st1', summary: 'Transient short-term psych trace for non-colony unit' }],
    coreMemories: [{ id: 'cm1', summary: 'Transient core psych trace for non-colony unit' }],
  };
  ext.psychology = {
    shortTermMemories: [{ id: 'ps1', summary: 'Legacy psychology payload for non-colony unit' }],
  };
  ext.practice = {
    skills: { shooting: { day: 12, attempts: 8, lastGain: 450 } },
    mentorUntil: {},
  };
  ext.inspiration = {
    kind: 'frenzy',
    label: 'Transient inspiration payload',
    expiresAt: 999999,
  };
  return p;
}

function inflateAll20SubsystemsForStress(s: GameState, day: number): void {
  const exp = (s as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion;
  if (!exp) return;

  // Rich multi-colonist ideoligion & domesticEconomy (10+ colonists + dead residue + specialist + rival creed)
  const faith = getLiveIdeoligion(s);
  const econ = getLiveDomesticEconomy(s);
  const living = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  for (let i = 0; i < 10; i++) {
    const id = living[i]?.id ?? `extra_col_${i}`;
    faith.colonists[id] = {
      creedId: i === 1 ? 'iron_vanguard' : faith.colonyCreed,
      certainty: 74.35,
      worshipNeed: 41.75,
      lastWorshipDay: day,
      ...(i === 0 ? { role: 'moral_guide' as const } : {}),
    };
    econ.wallets[id] = 45 + i * 7;
  }
  faith.colonists['dead_colonist_legacy_1'] = {
    creedId: faith.colonyCreed,
    certainty: 50,
    worshipNeed: 20,
    lastWorshipDay: 5,
  };
  econ.wallets['dead_colonist_legacy_1'] = 88;
  exp.ideoligion = faith;
  exp.domesticEconomy = econ;

  // Rich dynastyInnov (3 marriages, 3 children incl. graduated + active, 3 innovations)
  exp.dynastyInnov = {
    v: 1,
    d: day,
    lb: day * 24,
    tw: 3,
    tg: 2,
    tb: 3,
    m: [
      { id: 'w1', a: 'c1', an: 'Elena Vance', b: 'c2', bn: 'Marcus Cole', d: 14, h: 'House Starborn', v: 'Grand Hearth Hall' },
      { id: 'w2', a: 'c3', an: 'Sora Takahashi', b: 'c4', bn: 'Bram Holt', d: 22, h: 'House Ironwood', v: 'Town Chapel' },
      { id: 'w3', a: 'c5', an: 'Lina Orlov', b: 'c6', bn: 'Dax Mercer', d: 31, h: 'House Frontier', v: 'Civic Courtyard' },
    ],
    c: [
      { id: 'kid1', n: 'Aria', pa: 'Elena', pb: 'Marcus', bd: Math.max(1, day - 12), st: 3, sc: 100, tr: 'Steadfast', gd: Math.max(2, day - 4) },
      { id: 'kid2', n: 'Kael', pa: 'Sora', pb: 'Bram', bd: Math.max(1, day - 3), st: 2, sc: 68, tr: 'Quick Learner', x: 18, y: 20, ac: 1 },
      { id: 'kid3', n: 'Mira', pa: 'Lina', pb: 'Dax', bd: Math.max(1, day - 1), st: 1, sc: 32, tr: 'Curious', x: 19, y: 21, ac: 2 },
    ],
    i: [
      { id: 'solar_optics', pid: 'c1', pn: 'Elena Vance', d: 18, st: 2, pr: 100, fc: 80, bd: 22 },
      { id: 'deep_metallurgy', pid: 'c2', pn: 'Marcus Cole', d: 28, st: 2, pr: 100, fc: 120, bd: 34 },
      { id: 'civic_hydroponics', pid: 'c3', pn: 'Sora Takahashi', d: 42, st: 1, pr: 65, fc: 140 },
    ],
  };
}

export async function runWave56LiveAlienDietFixTests(): Promise<Wave56LiveAlienDietFixReport> {
  const origStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();

  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) failures.push(msg);
  };

  let world1Day63LeBytes = 0;
  let exoDay63LeBytes = 0;
  let day61SaveKb = 0;
  let day300SaveKb = 0;

  try {
    // =========================================================================
    // 1. Strict Day 1-9 Isolation (Zero-Op Guard)
    // =========================================================================
    {
      const early = makeTestColony(56101, 1);
      for (let d = 1; d <= 9; d++) {
        early.day = d;
        early.gameTime = d * SECONDS_PER_DAY;
        if (d === 6) {
          early.raidsDefeated += 1;
          early.stats.raidersDefeated += 5;
        }
        stepLiveRuntimeBridge(early, 0.1);
        const directRes = stepLiveAlienAscension(early);
        check(
          directRes === null,
          `Day ${d} stepLiveAlienAscension must return null on World #1`
        );
        const exp = (early as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion;
        check(
          exp?.alienAscension === undefined,
          `Day ${d} livingExpansion.alienAscension must stay strictly undefined`
        );
      }
      const snapEarly = getLiveAlienAscensionSnapshot(early);
      check(
        !snapEarly.initialized && snapEarly.totalSalvageCount === 0,
        'Day 1-9 must never initialize alienAscension or award freebie salvage'
      );
    }

    // =========================================================================
    // 2. Hard < 10 KB (< 9.6 KB) 20-Subsystem livingExpansion Diet
    //    (Day 30, Day 63, Day 300 & World #2+ Exoplanet; live aiMind untouched!)
    // =========================================================================
    {
      const col = makeTestColony(56201, 1);
      activateAutopilot(col);
      col.speed = 3;
      for (let i = 0; i < 360; i++) {
        col.pendingEvent = null;
        col.pendingRaidNegotiation = null;
        if ((col.speed as number) === 0) col.speed = 3;
        stepSimulation(col, 0.1);
      }

      for (let d = col.day + 1; d <= 63; d++) {
        col.day = d;
        col.gameTime = d * SECONDS_PER_DAY;
        if (d === 30 || d === 62) {
          inflateAll20SubsystemsForStress(col, d);
        }
        stepLiveRuntimeBridge(col, 0.1);
        if (d === 30 || d === 63) {
          const le = (col as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion!;
          const bytes = utf8Bytes(JSON.stringify(le));
          if (d === 63) world1Day63LeBytes = bytes;
          check(
            bytes < 9600,
            `World #1 Day ${d} live livingExpansion must stay strictly < 9.6 KB (got ${bytes} B / ${(bytes / 1024).toFixed(2)} KB)`
          );
        }
      }

      // Verify live aiMind thoughts & dialogues were NEVER trimmed by automatic threshold pass
      const aiMindDay63 = getLiveAiMindStream(col);
      check(
        aiMindDay63.thoughts.length >= 2 && aiMindDay63.dialogues.length >= 4,
        `Automatic livingExpansion diet must NEVER trim live aiMind thoughts/dialogues (got thoughts=${aiMindDay63.thoughts.length}, dialogues=${aiMindDay63.dialogues.length})`
      );

      // Verify core gameplay state remained 100% intact after diet
      const gw63 = getLiveGrandWorld(col);
      const faith63 = getLiveIdeoligion(col);
      const le63 = (col as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion!;
      check(
        gw63.turnCount >= 1 && gw63.factions.length >= 4,
        'GrandWorld core state (turnCount, factions) must remain 100% intact after diet'
      );
      check(
        Boolean(faith63.colonyCreed) &&
          Object.values(faith63.colonists).some((c) => c.role === 'moral_guide') &&
          Object.values(faith63.colonists).some((c) => c.creedId === 'iron_vanguard'),
        'Ideoligion diet must preserve colonyCreed, specialist roles, and rival-creed colonists'
      );
      check(
        !('dead_colonist_legacy_1' in faith63.colonists),
        'Ideoligion diet must prune dead colonist residue'
      );
      check(
        Boolean(le63.dynastyInnov) &&
          le63.dynastyInnov!.tw >= 3 &&
          le63.dynastyInnov!.tg >= 2 &&
          le63.dynastyInnov!.tb >= 3 &&
          le63.dynastyInnov!.c.some((ch) => ch.st < 3),
        'DynastyInnov diet must preserve active non-graduated children and total wedding/graduation/breakthrough counters'
      );

      // Verify compactLivingExpansionMetadata(col, false) and (col, true)
      const compNormal = compactLivingExpansionMetadata(col, false)!;
      const compAgg = compactLivingExpansionMetadata(col, true)!;
      const liveLen = JSON.stringify(le63).length;
      check(
        utf8Bytes(JSON.stringify(compNormal)) < 9600 &&
          utf8Bytes(JSON.stringify(compAgg)) < 9600 &&
          JSON.stringify(compAgg).length <= liveLen,
        `compactLivingExpansionMetadata must stay < 9.6 KB and aggressive <= live (normal=${utf8Bytes(JSON.stringify(compNormal))}B, agg=${utf8Bytes(JSON.stringify(compAgg))}B, live=${liveLen}B)`
      );

      // Advance to Day 300 with full re-inflation and confirm diet holds at Day 300!
      for (let d = 64; d <= 300; d++) {
        col.day = d;
        col.gameTime = d * SECONDS_PER_DAY;
        if (d === 299) inflateAll20SubsystemsForStress(col, d);
        stepLiveRuntimeBridge(col, 0.1);
      }
      const le300Bytes = utf8Bytes(
        JSON.stringify((col as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion ?? {})
      );
      check(
        le300Bytes < 9600,
        `World #1 Day 300 live livingExpansion must stay strictly < 9.6 KB (got ${le300Bytes} B)`
      );
      stopAutopilot(col);
    }

    // 2B. World #2+ Exoplanet Archon Prime with ALL 20+ subsystems + activeExoplanet + carryover on Day 63 & Day 300
    {
      const exo = createExoplanetNewWorldState(
        {
          exoplanetId: 'archon_relic_world',
          seed: 56202,
          worldNumber: 2,
          originWorldNumber: 1,
          originColonyName: 'Origin Hearth',
          dynastyName: 'Starborn Vanguard',
          vesselMode: 'dual_fleet',
          heirloomFounders: [
            { id: 'f1', name: 'Elena Vance', dynastyRole: 'Founder', generation: 2, specialty: 'builder' },
            { id: 'f2', name: 'Marcus Cole', dynastyRole: 'Heir', generation: 2, specialty: 'researcher' },
            { id: 'f3', name: 'Sora Takahashi', dynastyRole: 'Pioneer', generation: 2, specialty: 'doctor' },
          ],
          carriedAndroids: [],
          carriedBooks: ['Frontier Metallurgy'],
          decodedAlienBlueprints: ['phase_lance_rifle', 'adaptive_phase_exo_armor', 'zero_point_generator'],
          legacyPrestige: 220,
        },
        { difficulty: 'classic' }
      );
      activateAutopilot(exo);
      exo.speed = 3;
      for (let d = 1; d <= 63; d++) {
        exo.day = d;
        exo.gameTime = d * SECONDS_PER_DAY;
        if (d === 62) inflateAll20SubsystemsForStress(exo, d);
        stepLiveRuntimeBridge(exo, 0.1);
      }
      const exoLe63 = (exo as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion!;
      exoDay63LeBytes = utf8Bytes(JSON.stringify(exoLe63));
      check(
        exoDay63LeBytes < 9600,
        `World #2 Exoplanet Day 63 live livingExpansion with 20+ subsystems must stay strictly < 9.6 KB (got ${exoDay63LeBytes} B / ${(exoDay63LeBytes / 1024).toFixed(2)} KB)`
      );
      check(
        Boolean(exoLe63.activeExoplanet) &&
          exoLe63.activeExoplanet!.worldNumber === 2 &&
          getLiveAlienAscensionSnapshot(exo).unlockedTechs.includes('phase_lance_rifle'),
        'Exoplanet diet must preserve activeExoplanet identity and carried unlocked alien blueprints'
      );

      for (let d = 64; d <= 300; d++) {
        exo.day = d;
        exo.gameTime = d * SECONDS_PER_DAY;
        if (d === 299) inflateAll20SubsystemsForStress(exo, d);
        stepLiveRuntimeBridge(exo, 0.1);
      }
      const exoLe300Bytes = utf8Bytes(
        JSON.stringify((exo as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion ?? {})
      );
      check(
        exoLe300Bytes < 9600,
        `World #2 Exoplanet Day 300 live livingExpansion must stay strictly < 9.6 KB (got ${exoLe300Bytes} B)`
      );
      stopAutopilot(exo);
    }

    // =========================================================================
    // 3. Exoplanet `exoplanetCarryover.decodedBlueprints` Hydration
    //    (Idempotent, Alias-Normalized, Zero Freebie Salvage, World #1 Isolated)
    // =========================================================================
    {
      const exoCarry = makeTestColony(56301, 10);
      const augCarry = exoCarry as GameState & { livingExpansion?: LivingExpansionStorage };
      augCarry.livingExpansion = {
        version: 1,
        lastExpansionDay: 10,
        activeExoplanet: {
          id: 'archon_relic_world',
          name: 'Archon Prime',
          worldNumber: 2,
          dynastyName: 'Starborn',
          vesselMode: 'xeno_drive_gravship',
          originColonyName: 'Origin',
          booksCarried: 1,
          blueprintsCarried: 5,
          foundersCarried: 3,
          androidsCarried: 0,
        },
        exoplanetCarryover: {
          decodedBlueprints: [
            'plasma_lance',
            'phase_exo_armor',
            'zero_point_reactor',
            'android_chassis',
            'xeno_lab',
            'phase_lance_rifle', // duplicate of plasma_lance
            'nonexistent_bogus_blueprint',
          ],
        },
      };

      stepLiveAlienAscension(exoCarry);
      const snap1 = getLiveAlienAscensionSnapshot(exoCarry);
      const expectedBps = [
        'phase_lance_rifle',
        'adaptive_phase_exo_armor',
        'zero_point_generator',
        'xeno_android_chassis',
        'empathic_resonance_spire',
      ];
      check(
        snap1.initialized &&
          snap1.unlockedTechs.length === expectedBps.length &&
          expectedBps.every((bp) => snap1.unlockedTechs.includes(bp as typeof snap1.unlockedTechs[number])),
        `World #2 exoplanetCarryover.decodedBlueprints must hydrate exact canonical blueprints (got ${JSON.stringify(snap1.unlockedTechs)})`
      );
      check(
        snap1.totalSalvageCount === 0 &&
          ALIEN_SALVAGE_IDS.every((id) => snap1.salvage[id] === 0),
        `Exoplanet blueprint hydration must grant ZERO freebie salvage (got total=${snap1.totalSalvageCount})`
      );

      // Idempotency check (same day + next day)
      stepLiveAlienTechDaily(exoCarry);
      exoCarry.day = 11;
      exoCarry.gameTime += SECONDS_PER_DAY;
      stepLiveAlienAscension(exoCarry);
      const snap2 = getLiveAlienAscensionSnapshot(exoCarry);
      check(
        snap2.unlockedTechs.length === expectedBps.length && snap2.totalSalvageCount === 0,
        'Repeated stepLiveAlienAscension calls must remain 100% idempotent with zero freebie salvage'
      );

      // World #1 must ignore stray exoplanetCarryover
      const w1Stray = makeTestColony(56302, 10);
      (w1Stray as GameState & { livingExpansion?: LivingExpansionStorage }).livingExpansion = {
        version: 1,
        lastExpansionDay: 10,
        exoplanetCarryover: { decodedBlueprints: ['phase_lance_rifle'] },
      };
      stepLiveAlienAscension(w1Stray);
      check(
        getLiveAlienAscensionSnapshot(w1Stray).unlockedTechs.length === 0,
        'World #1 without World #2+ activeExoplanet must NOT hydrate exoplanetCarryover blueprints'
      );
    }

    // =========================================================================
    // 4. Earned Alien Salvage from Day 14+ Major Raid Victories
    //    (>= 4 defeated raiders, 4-day cooldown, real combat only, ZERO freebies,
    //     plain English, exact 30Hz === 60Hz parity)
    // =========================================================================
    {
      const raidCol = makeTestColony(56401, 10);
      stepLiveRuntimeBridge(raidCol, 0.1);

      // 4A. Day 12 major raid victory (before Day 14) -> ZERO salvage
      raidCol.day = 12;
      raidCol.gameTime = 12 * SECONDS_PER_DAY;
      raidCol.raidsDefeated += 1;
      raidCol.stats.raidersDefeated += 5;
      stepLiveRuntimeBridge(raidCol, 0.1);
      check(
        getLiveAlienAscensionSnapshot(raidCol).totalSalvageCount === 0,
        `Day 12 raid victory (< Day ${LIVE_MAJOR_RAID_SALVAGE_START_DAY}) must grant 0 salvage`
      );

      // 4B. Day 14 small skirmish (3 defeated raiders < 4) -> ZERO salvage
      raidCol.day = 14;
      raidCol.gameTime = 14 * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(raidCol, 0.1);
      raidCol.gameTime += 25;
      raidCol.raidsDefeated += 1;
      raidCol.stats.raidersDefeated += 3;
      stepLiveRuntimeBridge(raidCol, 0.1);
      check(
        getLiveAlienAscensionSnapshot(raidCol).totalSalvageCount === 0,
        `Day 14 raid with only 3 defeated raiders (< ${LIVE_MAJOR_RAID_SALVAGE_MIN_DEFEATED_RAIDERS}) must grant 0 salvage`
      );

      // 4C. Day 14 tribute withdrawal (no raidsDefeated increment) -> ZERO salvage
      raidCol.gameTime += 25;
      const tributeRaider = makeNonColonyPawn('trib_1', 'Tribute Raider', 'raider', 10, 10, {
        leavingTribute: true,
      });
      raidCol.pawns.push(tributeRaider);
      stepLiveRuntimeBridge(raidCol, 0.1);
      raidCol.pawns = raidCol.pawns.filter((p) => p.id !== 'trib_1');
      raidCol.gameTime += 25;
      stepLiveRuntimeBridge(raidCol, 0.1);
      check(
        getLiveAlienAscensionSnapshot(raidCol).totalSalvageCount === 0,
        'Tribute withdrawal without real combat victory must grant 0 salvage'
      );

      // 4D. Day 15 genuine major raid victory (5 defeated raiders >= 4) -> +1 earned Alien Salvage!
      raidCol.day = 15;
      raidCol.gameTime = 15 * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(raidCol, 0.1);
      const wave1Raiders = Array.from({ length: 5 }, (_, idx) =>
        makeNonColonyPawn(`w56_r1_${idx}`, `Corsair ${idx + 1}`, 'raider', 12 + idx, 12)
      );
      raidCol.pawns.push(...wave1Raiders);
      raidCol.gameTime += 25;
      stepLiveRuntimeBridge(raidCol, 0.1);
      check(
        getLiveAlienAscensionSnapshot(raidCol).totalSalvageCount === 0,
        'Active ongoing raid must NOT award salvage mid-combat'
      );
      for (const r of wave1Raiders) {
        r.dead = true;
        r.hp = 0;
      }
      raidCol.raidsDefeated += 1;
      raidCol.stats.raidersDefeated += 5;
      raidCol.gameTime += 25;
      stepLiveRuntimeBridge(raidCol, 0.1);

      const snapAfterWin1 = getLiveAlienAscensionSnapshot(raidCol);
      check(
        snapAfterWin1.totalSalvageCount === 1,
        `Day 15 major raid victory (5 defeated raiders) must recover exactly +1 earned Alien Salvage (got ${snapAfterWin1.totalSalvageCount})`
      );
      const majorRaidNews = (raidCol.campNews?.entries ?? []).filter((e) =>
        e.plan?.startsWith('w56_major_raid_salvage_')
      );
      const majorRaidThoughts = getLiveAiMindStream(raidCol).thoughts.filter(
        (t) => t.actorId === 'xeno_decoding_director' && /major|wreckage|raiders/i.test(t.actionTaken)
      );
      check(
        majorRaidNews.length >= 1 && majorRaidThoughts.length >= 1,
        `Day 15 major raid salvage must post both Chronicle (${majorRaidNews.length}) and AI Mind (${majorRaidThoughts.length}) entries`
      );
      for (const text of [
        ...majorRaidNews.flatMap((n) => [n.title, n.text]),
        ...majorRaidThoughts.flatMap((t) => [t.situation, t.decision, t.actionTaken, t.outcome]),
      ]) {
        check(
          !RAW_SNAKE_PROSE_RE.test(text),
          `Major raid salvage prose must be 100% plain English without snake_case (got: ${text})`
        );
      }

      // 4E. Cooldown guard: Day 17 (only 2 days elapsed < 4-day cooldown) -> ZERO salvage
      raidCol.day = 17;
      raidCol.gameTime = 17 * SECONDS_PER_DAY;
      raidCol.raidsDefeated += 1;
      raidCol.stats.raidersDefeated += 5;
      stepLiveRuntimeBridge(raidCol, 0.1);
      check(
        getLiveAlienAscensionSnapshot(raidCol).totalSalvageCount === 1,
        `Day 17 raid victory inside ${LIVE_MAJOR_RAID_SALVAGE_COOLDOWN_DAYS}-day cooldown must NOT award salvage (got ${getLiveAlienAscensionSnapshot(raidCol).totalSalvageCount})`
      );

      // 4F. Day 19 (19 - 15 = 4 days elapsed) with 4 defeated raiders -> +1 earned Alien Salvage (total 2)!
      raidCol.day = 19;
      raidCol.gameTime = 19 * SECONDS_PER_DAY;
      raidCol.raidsDefeated += 1;
      raidCol.stats.raidersDefeated += 4;
      stepLiveRuntimeBridge(raidCol, 0.1);
      check(
        getLiveAlienAscensionSnapshot(raidCol).totalSalvageCount === 2,
        `Day 19 major raid victory after 4-day cooldown (4 defeated raiders) must award +1 salvage (got ${getLiveAlienAscensionSnapshot(raidCol).totalSalvageCount})`
      );

      // 4G. Peaceful rollover days -> ZERO freebie salvage
      for (let d = 20; d <= 26; d++) {
        raidCol.day = d;
        raidCol.gameTime = d * SECONDS_PER_DAY;
        stepLiveRuntimeBridge(raidCol, 0.1);
      }
      check(
        getLiveAlienAscensionSnapshot(raidCol).totalSalvageCount === 2,
        'Peaceful days without combat raid victories must NEVER fabricate freebie salvage'
      );

      // 4H. Exact 30Hz === 60Hz deterministic parity (zero Math.random() sensitivity)
      const baseP = makeTestColony(56402, 15);
      stepLiveRuntimeBridge(baseP, 0.1);
      const clone30 = structuredClone(baseP);
      const clone60 = structuredClone(baseP);

      const stepWindow = (st: GameState, hz: number) => {
        const dt = 1 / hz;
        for (let i = 0; i < 10 * hz; i++) {
          st.gameTime += dt;
          if (hz === 60) Math.random();
          stepLiveRuntimeBridge(st, dt);
        }
        st.raidsDefeated += 1;
        st.stats.raidersDefeated += 5;
        for (let i = 0; i < 25 * hz; i++) {
          st.gameTime += dt;
          if (hz === 60) Math.random();
          stepLiveRuntimeBridge(st, dt);
        }
        return JSON.stringify(
          (st as GameState & { livingExpansion?: LivingExpansionStorage }).livingExpansion?.alienAscension
        );
      };

      const sig30 = stepWindow(clone30, 30);
      const sig60 = stepWindow(clone60, 60);
      check(
        sig30 === sig60 && getLiveAlienAscensionSnapshot(clone30).totalSalvageCount === 1,
        'Day 15 major raid Alien Salvage recovery must achieve exact 30Hz === 60Hz deterministic parity'
      );
    }

    // =========================================================================
    // 5. Lean Non-Colony Pawn Serialization & Day-61 / Day-300 Save Budget
    //    (< 115 KB < 120 KB, livingExpansion < 10 KB, 100% lossless reload)
    // =========================================================================
    {
      const saveCol = makeTestColony(56501, 61);
      activateAutopilot(saveCol);
      saveCol.speed = 3;

      for (let d = 58; d <= 61; d++) {
        saveCol.day = d;
        saveCol.gameTime = d * SECONDS_PER_DAY;
        if (d === 60) inflateAll20SubsystemsForStress(saveCol, d);
        stepLiveRuntimeBridge(saveCol, 0.1);
      }

      const colPawns = saveCol.pawns.filter((p) => p.faction === 'colony' && !p.dead);
      for (const cp of colPawns) {
        cp.weapon = 'rifle';
        cp.hasArmor = true;
        cp.thoughts = Array.from({ length: 12 }, (_, idx) => ({
          id: `col_t_${idx}`,
          label: `Active colony thought ${idx}`,
          moodDelta: idx < 6 ? 12 - idx : 1,
          expiresAt: saveCol.gameTime + 500 + idx * 10,
        }));
        cp.memories = Array.from({ length: 12 }, (_, idx) => ({
          id: `col_m_${idx}`,
          kind: 'feast',
          day: 40 + idx,
          hour: 18,
          moodDelta: 4,
          opinionDelta: 2,
          summary: `Colony memory #${idx} recorded during autumn harvest.`,
        }));
      }

      // Add 40 bloated non-colony pawns (wildlife, raider, trader, visitor, animal)
      const factions: Pawn['faction'][] = ['wildlife', 'raider', 'trader', 'visitor', 'animal'];
      for (let i = 0; i < 40; i++) {
        const fac = factions[i % factions.length];
        saveCol.pawns.push(
          makeNonColonyPawn(`nc_bloat_${i}`, `Outlander ${i}`, fac, 5 + (i % 20), 6 + Math.floor(i / 20), {
            weapon: fac === 'raider' ? 'rifle' : fac === 'trader' ? 'pistol' : 'fists',
            hasArmor: fac === 'raider',
          })
        );
      }

      const ser61 = serializeGameState(saveCol);
      const ser61Bytes = utf8Bytes(ser61);
      day61SaveKb = ser61Bytes / 1024;
      const parsed61 = JSON.parse(ser61) as {
        livingExpansion?: Record<string, unknown>;
        pawns: Array<Record<string, unknown>>;
      };
      const savedLe61Bytes = utf8Bytes(JSON.stringify(parsed61.livingExpansion ?? {}));

      check(
        ser61Bytes < 115 * 1024,
        `Day-61 save with 40 bloated non-colony pawns must stay strictly < 115 KB < 120 KB (got ${day61SaveKb.toFixed(2)} KB)`
      );
      check(
        savedLe61Bytes < 10 * 1024,
        `Day-61 saved livingExpansion must stay strictly < 10 KB (got ${(savedLe61Bytes / 1024).toFixed(2)} KB)`
      );

      const sampleSerializedRaider = parsed61.pawns.find((p) => p.id === 'nc_bloat_1')!;
      check(
        Boolean(sampleSerializedRaider) &&
          Array.isArray(sampleSerializedRaider.thoughts) &&
          sampleSerializedRaider.thoughts.length === 0 &&
          Array.isArray(sampleSerializedRaider.memories) &&
          sampleSerializedRaider.memories.length === 0 &&
          sampleSerializedRaider.psych === undefined &&
          sampleSerializedRaider.psychology === undefined &&
          sampleSerializedRaider.practice === undefined &&
          sampleSerializedRaider.lifeStats === undefined &&
          sampleSerializedRaider.lastWorkReason === undefined &&
          sampleSerializedRaider.inspiration === undefined,
        'Non-colony pawns must omit verbose thoughts/memories/psych/psychology/practice/lifeStats/lastWorkReason/inspiration in serialization'
      );
      check(
        sampleSerializedRaider.x === 6 &&
          sampleSerializedRaider.y === 6 &&
          sampleSerializedRaider.hp === 95 &&
          sampleSerializedRaider.faction === 'raider' &&
          sampleSerializedRaider.weapon === 'rifle' &&
          sampleSerializedRaider.hasArmor === true &&
          Boolean(sampleSerializedRaider.bodyParts) &&
          Boolean(sampleSerializedRaider.skills),
        'Non-colony pawn serialization must preserve 100% of position, HP, faction, weapon, armor, bodyParts, and skills'
      );

      const ser61Agg = JSON.parse(serializeGameState(saveCol, true)) as {
        pawns: Array<{
          faction: string;
          thoughts: Array<{ id: string; moodDelta: number }>;
          memories: Array<{ id: string }>;
          weapon: string;
          hasArmor: boolean;
        }>;
      };
      const aggColPawn = ser61Agg.pawns.find((p) => p.faction === 'colony')!;
      check(
        aggColPawn.thoughts.length === 6 &&
          aggColPawn.thoughts.every((t) => t.moodDelta >= 7) &&
          aggColPawn.memories.length === 4 &&
          aggColPawn.memories[3].id === 'col_m_11' &&
          aggColPawn.weapon === 'rifle' &&
          aggColPawn.hasArmor === true,
        `aggressivePrune colony pawns must keep top 6 highest-impact non-expired thoughts and last 4 memories while preserving gear (got thoughts=${aggColPawn.thoughts.length}, memories=${aggColPawn.memories.length})`
      );

      const deser61 = deserializeGameState(ser61);
      check(
        Boolean(deser61) && deser61!.pawns.length === saveCol.pawns.length,
        `deserializeGameState must losslessly reload all ${saveCol.pawns.length} pawns`
      );
      const reloadedRaider = deser61!.pawns.find((p) => p.id === 'nc_bloat_1')!;
      check(
        Boolean(reloadedRaider) &&
          reloadedRaider.hp === 95 &&
          reloadedRaider.weapon === 'rifle' &&
          reloadedRaider.hasArmor === true &&
          reloadedRaider.skills.shooting === 8 &&
          Boolean(reloadedRaider.bodyParts?.head),
        'Reloaded non-colony pawn must preserve exact HP, weapon, armor, skills, and bodyParts'
      );

      const slotRes = saveGame(saveCol);
      const reloadedSlot = slotRes.ok ? loadSaveSlot(saveCol.colonyId) : null;
      check(
        slotRes.ok && Boolean(reloadedSlot) && (slotRes.bytes ?? 0) < 115 * 1024,
        `Day-61 saveGame + loadSaveSlot must succeed strictly < 115 KB (got ${((slotRes.bytes ?? 0) / 1024).toFixed(2)} KB)`
      );

      // Day-300 save budget verification
      saveCol.day = 300;
      saveCol.gameTime = 300 * SECONDS_PER_DAY;
      inflateAll20SubsystemsForStress(saveCol, 300);
      stepLiveRuntimeBridge(saveCol, 0.1);
      const ser300 = serializeGameState(saveCol);
      const ser300Bytes = utf8Bytes(ser300);
      day300SaveKb = ser300Bytes / 1024;
      const parsed300 = JSON.parse(ser300) as { livingExpansion?: Record<string, unknown> };
      const savedLe300Bytes = utf8Bytes(JSON.stringify(parsed300.livingExpansion ?? {}));
      check(
        ser300Bytes < 115 * 1024 && savedLe300Bytes < 10 * 1024 && Boolean(deserializeGameState(ser300)),
        `Day-300 save must stay strictly < 115 KB (got ${day300SaveKb.toFixed(2)} KB) with livingExpansion < 10 KB (got ${(savedLe300Bytes / 1024).toFixed(2)} KB)`
      );

      stopAutopilot(saveCol);
      if (saveCol.colonyId) deleteSaveSlot(saveCol.colonyId);
    }

    const passed = failures.length === 0;
    const summary = passed
      ? `Wave 56 Live Alien Salvage, 20-Subsystem <10KB Diet & Lean Pawn Save verified (${assertions} assertions: Day 1-9 isolated, World1 Day63 le=${(world1Day63LeBytes / 1024).toFixed(2)}KB < 9.6KB, Exoplanet Day63 le=${(exoDay63LeBytes / 1024).toFixed(2)}KB < 9.6KB, live aiMind intact, World2 exoplanetCarryover blueprints hydrated idempotently with 0 freebies, Day 14+ >=4-raider major raid salvage + 4d cooldown + 30Hz===60Hz parity, Day-61 save=${day61SaveKb.toFixed(1)}KB & Day-300 save=${day300SaveKb.toFixed(1)}KB < 115KB, lossless reload)`
      : `Wave 56 Live Alien Diet Fix failed (${failures.length}): ${failures.slice(0, 5).join(' | ')}`;

    return { passed, assertions, summary };
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = origStorage;
  }
}
