import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import {
  LIVE_CROSS_DLC_SYNERGY_MAX_SAVE_BYTES,
  LIVE_CROSS_DLC_SYNERGY_START_DAY,
  LIVE_FREE_SIM_MINDS_MAX_SAVE_BYTES,
  LIVE_FREE_SIM_MINDS_START_DAY,
  advanceLiveRelicInvestigation,
  assignLiveMechanitor,
  assignLiveMoralGuide,
  awardLiveImperialHonor,
  compactLivingExpansionMetadata,
  conductLiveBestowingCeremony,
  configureLiveColonyCreed,
  deliberateLiveSimProposal,
  deployLiveBossTacticalPsycast,
  engageLiveMechanoidBossAssault,
  generateLiveAutonomousSimProposal,
  gestateLiveCombatMech,
  getLiveAiMindStream,
  getLiveCrossDlcSynergySnapshot,
  getLiveFreeThinkingSimMindsSnapshot,
  getLiveIdeologyPreceptsSnapshot,
  getLiveRoyaltyPsycastsSnapshot,
  meditateLiveForPsyfocus,
  performLivePsychicWardConsecration,
  recoverLiveSacredRelic,
  registerLiveBiotechColonist,
  registerLiveIdeologyColonist,
  resolveLiveCourtSchismCrisis,
  resolveLiveSimProposal,
  salvageLiveBossWreckage,
  stepLiveCrossDlcSynergyDaily,
  stepLiveFreeThinkingSimMindsDaily,
  stepLiveRuntimeBridge,
  strikeLiveBossWithEmp,
  summonLiveMechanoidBoss,
  syncLiveSimLifeAmbitions,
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
import {
  awakenVoidMonolith,
  createInitialAnomalyOdysseyState,
  serializeAnomalyOdysseyState,
} from '../src/game/systems/anomalyOdysseyFrontier';
import {
  APOCRITON_PSYCHIC_HATE_MOOD_PENALTY,
  MECHANOID_BOSS_CATALOG,
  SCHISM_RESOLUTION_CATALOG,
  VOID_WARD_BIOFERRITE_COST,
  VOID_WARD_DURATION_DAYS,
  VOID_WARD_SILVER_COST,
  createCrossDlcSynergyState,
  registerCourtSchismCrisis,
  serializeCrossDlcSynergyForSave,
  summonMechanoidBoss,
} from '../src/game/systems/rimworldCrossDlcSynergy';
import {
  SIM_CIVIC_FACTION_IDS,
  SIM_LIFE_GOAL_IDS,
  SIM_PROPOSAL_CATALOG,
  UNMET_AMBITION_DRIFT_DAYS,
  assignOrEvolveColonistLifeGoal,
  createFreeThinkingSimMindsState,
  generateAutonomousSimProposal,
  serializeFreeThinkingSimMindsForSave,
} from '../src/game/systems/freeThinkingSimMinds';
import type { GameState, Structure, StructureType } from '../src/game/types';

export interface Wave68LiveSynergySimMindsBridgeReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const RAW_SNAKE_PROSE_RE =
  /\b(?:diabolus_boss|warqueen_boss|apocriton_boss|signal_chip|powerfocus_chip|nano_structuring_chip|emp_shell|emp_launcher|emp_grenade|centipede_blaster|war_urchin|succession_intrigue|heretic_schism|succession_heresy_schism|moral_inquisition|throne_edict|honor_duel|champion_victory|pyrrhic_victory|champion_defeated|void_dread|eldritch_fascination|ward_calmed|flesh_purity|void_worship|tree_connection|high_life|master_architect|grand_artisan|imperial_diplomat|biotech_pioneer|void_scholar|frontier_marshal|dynasty_founder|star_voyager|expand_hydroponics_wing|commission_alien_xeno_forge|host_lantern_festival|summon_diabolus_boss|found_daughter_colony|build_dyson_collector|fund_schoolhouse_expansion|reinforce_bastion_defenses)\b/;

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

function getLe(s: GameState): LivingExpansionStorage | undefined {
  return (s as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion;
}

function setBioferrite(s: GameState, amount: number): void {
  (s.resources as unknown as Record<string, number>).bioferrite = amount;
}

function getBioferrite(s: GameState): number {
  return Number((s.resources as unknown as Record<string, number>).bioferrite ?? 0);
}

function getPlasteel(s: GameState): number {
  return Number((s.resources as unknown as Record<string, number>).plasteel ?? 0);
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
        t.filth = 0;
      }
    }
  }
}

function placeBuilt(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>,
  quality?: 'normal' | 'masterwork'
): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp, ...(quality ? { quality } : {}) };
}

function makeWave68Colony(
  seed: number,
  day = 1,
  opts?: {
    crewCount?: number;
    withXenoLab?: boolean;
    withAltarHall?: boolean;
    armedEliteSquad?: boolean;
    powerKind?: 'none' | 'geothermal';
  }
): { state: GameState; cx: number; cy: number; longIds: string[] } {
  const crew = generateStartingCrew('crashlanded', false);
  const s = createInitialGameState(
    `Wave68Test-${seed}`,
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
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  clearArea(s, cx - 18, cy - 18, cx + 18, cy + 18);
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.groundItems = [];
  s.defense = undefined;
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.nextEventAt = 1e9;
  s.day = day;
  s.hour = 12;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.gameTime = Math.max(1, (day - 1) * SECONDS_PER_DAY + 12 * (SECONDS_PER_DAY / 24));
  s.speed = 3;

  const targetCount = opts?.crewCount ?? 6;
  while (s.pawns.length < targetCount) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `col_17000000000${idx}_w68unit0${idx}`,
      name: `Settler ${idx}`,
      thoughts: [],
      memories: [],
    });
  }

  const traits = ['Industrious', 'Brave', 'Kind', 'Night Owl', 'Socialite', 'Fast Walker'];
  const longIds: string[] = [];
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    // Authentic 28-char uid('col') IDs to guarantee zero truncation!
    const fullId = `col_1700000000${String(10 + i)}_w68col${String(i + 1).padStart(2, '0')}`;
    p.id = fullId;
    longIds.push(fullId);
    p.dead = false;
    p.downed = false;
    p.hp = 100;
    p.maxHp = 100;
    p.bleeding = 0;
    p.mood = 74;
    p.targetMood = 74;
    p.food = 88;
    p.rest = 88;
    p.x = cx - 2 + i;
    p.y = cy;
    p.age = 30;
    p.isYouth = false;
    p.illness = null;
    p.mentalBreakUntil = 0;
    p.mentalBreakType = null;
    p.thoughts = [];
    p.trait = traits[i % traits.length];
    p.isMayor = i === 0;
    p.job = { type: 'idle' };
    p.origin = {
      version: 1,
      profession: 'Frontier Pioneer',
      ambition: 'Build a thriving town',
      limitation: 'None',
      reason: 'Colony charter',
      socialSkill: 10 + (i % 5),
    };
    p.skills.construction = 6 + ((i * 3) % 10);
    p.skills.mining = 5 + ((i * 2) % 9);
    p.skills.growing = 5 + ((i * 4) % 10);
    p.skills.cooking = 5 + ((i * 3) % 8);
    p.skills.medical = 6 + ((i * 5) % 10);
    p.skills.intellectual = 7 + ((i * 4) % 10);
    if (opts?.armedEliteSquad) {
      p.skills.shooting = 16;
      p.skills.melee = 14;
      p.weapon = 'rifle';
      p.hasArmor = true;
      p.hasBionic = true;
      p.helmet = { id: `hlm_w68_${i}`, kind: 'flak_helmet', quality: 'masterwork', condition: 100 };
    } else {
      p.skills.shooting = 7 + (i % 6);
      p.skills.melee = 6 + (i % 5);
      p.weapon = 'bow';
      p.hasArmor = false;
      p.hasBionic = false;
    }
  }

  s.resources.wood = 700;
  s.resources.steel = 1800;
  s.resources.stone = 300;
  s.resources.raw_food = 180;
  s.resources.meal = 180;
  s.resources.medicine = 30;
  s.resources.silver = 4500;
  s.resources.component = 60;
  s.resources.chemfuel = 80;
  setBioferrite(s, 40);

  if (opts?.powerKind !== 'none') {
    placeBuilt(s, cx - 10, cy - 10, 'geothermal_generator');
  }
  if (opts?.withXenoLab) {
    placeBuilt(s, cx + 6, cy - 6, 'xeno_lab');
  }
  if (opts?.withAltarHall) {
    buildBoxRoom(s, cx - 5, cy - 5, 8, 8, 'stone_wall', 'stone_floor');
    placeBuilt(s, cx - 1, cy - 2, 'dream_dome', 'masterwork');
    placeBuilt(s, cx - 3, cy - 2, 'table', 'masterwork');
    placeBuilt(s, cx + 1, cy - 2, 'lamp');
    s.sculptures = [
      {
        id: 'sc_w68_1',
        title: 'Sanctuary Pillar',
        artist: s.pawns[0].name,
        quality: 'masterwork',
        beauty: 88,
        silverValue: 500,
        createdDay: Math.max(1, day - 1),
      },
    ];
  }

  markGridDirty(s);
  return { state: s, cx, cy, longIds };
}

function injectAwakenedVoidMonolith(s: GameState, level: 0 | 1 | 2 | 3, day: number): void {
  let ao = createInitialAnomalyOdysseyState({ seed: 6899, day });
  ao = {
    ...ao,
    monolith: {
      ...ao.monolith,
      darkResearch: 500,
      totalStudiesCompleted: 10,
    },
  };
  for (let lv = 1; lv <= level; lv++) {
    const res = awakenVoidMonolith(ao, {
      resources: { stone: 200, steel: 500, plasteel: 100, component: 50, silver: 1000, bioferrite: 200 },
      researcherName: s.pawns[0]?.name ?? 'Scholar',
    });
    if (res.ok) ao = res.state;
  }
  const exp = ((s as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion ??= {
    version: 1,
    lastExpansionDay: day,
  });
  exp.anomalyOdyssey = serializeAnomalyOdysseyState(ao);
}

function injectNorlandSchemer(s: GameState, pawnId: string, pawnName: string, day: number): void {
  const exp = ((s as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion ??= {
    version: 1,
    lastExpansionDay: day,
  });
  exp.norlandCourt = {
    v: 1,
    d: day,
    sd: 6811,
    m: [],
    n: [
      {
        i: pawnId,
        n: pawnName,
        l: 22,
        a: 86,
        j: 60,
        cl: 40,
        ps: 0,
        sc: 1,
      },
    ],
    b: [],
  };
}

export async function runWave68LiveSynergySimMindsBridgeTests(): Promise<Wave68LiveSynergySimMindsBridgeReport> {
  const origStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();

  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: boolean, msg: string): void => {
    assertions += 1;
    if (!cond) failures.push(msg);
  };

  let idleSynergyBytes = 0;
  let idleSimMindsBytes = 0;
  let maxSynergyBytes = 0;
  let maxSimMindsBytes = 0;
  let world1Day63LeBytes = 0;
  let exoDay63LeBytes = 0;
  let day300LeBytes = 0;
  let day300SaveKb = 0;

  try {
    // =========================================================================
    // 1. Strict Day 1-9 Zero-Touch Isolation, Suite 61 Care Guard & Idle <= 60B
    // =========================================================================
    {
      const { state: s, longIds } = makeWave68Colony(68001, 1, {
        withXenoLab: true,
        withAltarHall: true,
        armedEliteSquad: true,
      });

      for (let d = 1; d <= 9; d++) {
        s.day = d;
        s.gameTime = d * SECONDS_PER_DAY;
        stepLiveRuntimeBridge(s, 0.1);
      }

      check(
        getLe(s)?.crossDlcSynergy === undefined,
        'Day 1-9 MUST NOT lazily initialize livingExpansion.crossDlcSynergy'
      );
      check(
        getLe(s)?.freeSimMinds === undefined,
        'Day 1-9 MUST NOT lazily initialize livingExpansion.freeSimMinds'
      );

      const snapBeforeD9 = JSON.stringify(s);
      const synSnapD9 = getLiveCrossDlcSynergySnapshot(s);
      const mindSnapD9 = getLiveFreeThinkingSimMindsSnapshot(s);
      check(
        !synSnapD9.initialized &&
          !synSnapD9.unlocked &&
          synSnapD9.unlockDay === LIVE_CROSS_DLC_SYNERGY_START_DAY &&
          synSnapD9.saveBytes === 0,
        'Day 9 crossDlcSynergy snapshot must report locked/uninitialized with 0 bytes'
      );
      check(
        !mindSnapD9.initialized &&
          !mindSnapD9.unlocked &&
          mindSnapD9.unlockDay === LIVE_FREE_SIM_MINDS_START_DAY &&
          mindSnapD9.saveBytes === 0,
        'Day 9 freeSimMinds snapshot must report locked/uninitialized with 0 bytes'
      );
      check(JSON.stringify(s) === snapBeforeD9, 'Day 9 read-only snapshots must perform ZERO state mutation');

      // Every live Day 10+ mutation API must reject with locked_early_days on Day 9
      const r1 = summonLiveMechanoidBoss(s, { bossId: 'diabolus_boss' });
      const r2 = strikeLiveBossWithEmp(s, { deliveryMode: 'emp_shell' });
      const r3 = deployLiveBossTacticalPsycast(s, { psycastId: 'waterskip' });
      const r4 = engageLiveMechanoidBossAssault(s, { colonistIds: [longIds[0]] });
      const r5 = salvageLiveBossWreckage(s);
      const r6 = resolveLiveCourtSchismCrisis(s, { resolution: 'throne_edict' });
      const r7 = performLivePsychicWardConsecration(s);
      const r8 = syncLiveSimLifeAmbitions(s);
      const r9 = generateLiveAutonomousSimProposal(s);
      const r10 = deliberateLiveSimProposal(s);
      const r11 = resolveLiveSimProposal(s);

      check(
        [r1, r2, r3, r4, r5, r6, r7, r8, r9, r10, r11].every(
          (r) => !r.ok && r.reason === 'locked_early_days'
        ),
        'All 11 Day 10+ Wave 68 live APIs must reject with locked_early_days on Day 9'
      );
      check(
        getLe(s)?.crossDlcSynergy === undefined && getLe(s)?.freeSimMinds === undefined,
        'Rejected Day 9 API calls must leave livingExpansion untouched'
      );
      check(
        stepLiveCrossDlcSynergyDaily(s) === null && stepLiveFreeThinkingSimMindsDaily(s) === null,
        'Daily steppers must return null on Day 9'
      );

      // Suite 61 active care silence on Day 10
      s.day = 10;
      s.gameTime = 10 * SECONDS_PER_DAY;
      (s as unknown as { care?: { active?: unknown } }).care = { active: { kind: 'doctor' } };
      check(
        stepLiveCrossDlcSynergyDaily(s) === null,
        'stepLiveCrossDlcSynergyDaily must stay silent while Suite 61 s.care.active is set'
      );
      check(
        stepLiveFreeThinkingSimMindsDaily(s) === null,
        'stepLiveFreeThinkingSimMindsDaily must stay silent while Suite 61 s.care.active is set'
      );
      (s as unknown as { care?: { active?: unknown } }).care = undefined;

      // Idle Day-10 serialization MUST stay tiny (<= 60 B each!)
      const idleSyn = stepLiveCrossDlcSynergyDaily(s)!;
      const idleMinds = stepLiveFreeThinkingSimMindsDaily(s)!;
      idleSynergyBytes = idleSyn.saveBytes;
      idleSimMindsBytes = idleMinds.saveBytes;
      check(
        Boolean(idleSyn) && idleSynergyBytes > 0 && idleSynergyBytes <= 60,
        `Idle crossDlcSynergy payload must stay <= 60 B (got ${idleSynergyBytes}B)`
      );
      check(
        Boolean(idleMinds) && idleSimMindsBytes > 0 && idleSimMindsBytes <= 60,
        `Idle freeSimMinds payload must stay <= 60 B (got ${idleSimMindsBytes}B)`
      );
    }

    // =========================================================================
    // 2. Day 10+ Cross-DLC 3-Tier Unnerfed Mechanoid Boss Chain
    //    (Diabolus -> Signal Chip -> Warqueen -> Powerfocus Chip -> Apocriton
    //     -> Nano Structuring Chip), EMP Adaptation Anti-Cheese, Waterskip/Stun
    //     Psycasts Spending Real Psyfocus/Heat, Live Squad + Combat Mechs &
    //     Zero-Arbitrage Paid Wreckage Salvage
    // =========================================================================
    {
      // Without Comms Console or Xeno Lab, boss summoning must reject atomically!
      const { state: noRelay } = makeWave68Colony(68002, 12, { withXenoLab: false });
      const steelPreNoRelay = noRelay.resources.steel;
      const compPreNoRelay = noRelay.resources.component ?? 0;
      const failRelay = summonLiveMechanoidBoss(noRelay, { bossId: 'diabolus_boss' });
      check(
        !failRelay.ok &&
          failRelay.rolledBack &&
          noRelay.resources.steel === steelPreNoRelay &&
          (noRelay.resources.component ?? 0) === compPreNoRelay,
        'Summoning Diabolus without Comms Console or Xeno Lab must reject with strict atomic rollback'
      );

      // Full combat colony with Xeno Lab, Biotech Genes + Combat Mech, & Royalty Psycaster!
      const { state: bossCol, cx, cy, longIds } = makeWave68Colony(68003, 14, {
        withXenoLab: true,
        withAltarHall: true,
        armedEliteSquad: true,
      });

      // Set up live Biotech Genes + Mechanitor + Militor mech
      registerLiveBiotechColonist(bossCol, {
        colonistId: longIds[0],
        xenotypeName: 'Vanguard Hussar',
        endogenes: ['robust', 'great_shooting', 'heat_super_tolerance'],
      });
      assignLiveMechanitor(bossCol, { colonistId: longIds[1] });
      const mechGest = gestateLiveCombatMech(bossCol, {
        mechanitorId: longIds[1],
        mechType: 'militor',
        mechName: 'Aegis One',
      });
      check(mechGest.ok, 'Biotech Militor gestation for boss assault must succeed');

      // Set up live Royalty Level-4+ Psycaster via real paid Silver tribute & Bestowing Ceremonies!
      bossCol.resources.silver += 15000;
      awardLiveImperialHonor(bossCol, { colonistId: longIds[2], source: 'tribute_silver', amount: 12000 });
      for (let rankStep = 0; rankStep < 5; rankStep++) {
        conductLiveBestowingCeremony(bossCol, { colonistId: longIds[2] });
      }
      meditateLiveForPsyfocus(bossCol, { colonistId: longIds[2], hours: 10 });
      const casterBefore = getLiveRoyaltyPsycastsSnapshot(bossCol).nobles.find((c) => c.id === longIds[2])!;
      check(
        casterBefore.psylinkLevel >= 4 && casterBefore.psyfocus >= 60,
        `Live Royalty psycaster must be ready (lv=${casterBefore.psylinkLevel}, psyfocus=${casterBefore.psyfocus})`
      );

      // Strict progression gate: attempting Tier 2 Warqueen without Signal Chip MUST reject atomically!
      const steelPreGate = bossCol.resources.steel;
      const badWq = summonLiveMechanoidBoss(bossCol, { bossId: 'warqueen_boss' });
      check(
        !badWq.ok && badWq.rolledBack && bossCol.resources.steel === steelPreGate,
        'Summoning Warqueen without Signal Chip must reject with atomic rollback'
      );

      // Shortfall atomic rollback on Diabolus steel cost
      const savedSteel = bossCol.resources.steel;
      bossCol.resources.steel = 10;
      const poorDiab = summonLiveMechanoidBoss(bossCol, { bossId: 'diabolus_boss' });
      check(
        !poorDiab.ok && poorDiab.rolledBack && bossCol.resources.steel === 10,
        'Diabolus summon on steel shortfall must perform 100% atomic rollback'
      );
      bossCol.resources.steel = savedSteel;

      // 1) TIER 1: Summon Diabolus Command Strider (25 steel, 2 components)
      const steelPreDiab = bossCol.resources.steel;
      const compPreDiab = bossCol.resources.component ?? 0;
      const sumDiab = summonLiveMechanoidBoss(bossCol, {
        bossId: 'diabolus_boss',
        mechanitorId: longIds[1],
      });
      check(
        sumDiab.ok &&
          sumDiab.bossId === 'diabolus_boss' &&
          sumDiab.escortCount === 3 &&
          sumDiab.steelDeducted === MECHANOID_BOSS_CATALOG.diabolus_boss.summonCost.steel &&
          sumDiab.componentsDeducted === MECHANOID_BOSS_CATALOG.diabolus_boss.summonCost.component &&
          bossCol.resources.steel === steelPreDiab - sumDiab.steelDeducted &&
          (bossCol.resources.component ?? 0) === compPreDiab - sumDiab.componentsDeducted,
        'Summoning Tier 1 Diabolus must deduct exact 25 steel & 2 components and spawn 3 escorts'
      );

      // Opening un-stunned assault round: verify genuine unnerfed Hellfire Cannon + escort wound damage on live colonists!
      const hpSumPreUnstunned = bossCol.pawns.reduce((sum, p) => sum + p.hp, 0);
      const openingAssault = engageLiveMechanoidBossAssault(bossCol, {
        colonistIds: longIds.slice(0, 4),
        rounds: 1,
        includeBiotechCombatMechs: false,
      });
      const hpSumPostUnstunned = bossCol.pawns.reduce((sum, p) => sum + p.hp, 0);
      check(
        openingAssault.ok && openingAssault.hellfireFired && hpSumPostUnstunned < hpSumPreUnstunned,
        'Un-stunned Diabolus Hellfire Cannon & escorts must inflict genuine wound damage on live colonists'
      );

      // EMP Strike #1 stuns Diabolus & deducts real ordnance; EMP Strike #2 demonstrates EMP Adaptation anti-cheese!
      const steelPreEmp = bossCol.resources.steel;
      const silverPreEmp = bossCol.resources.silver;
      const emp1 = strikeLiveBossWithEmp(bossCol, { deliveryMode: 'emp_shell', operatorId: longIds[0] });
      check(
        emp1.ok &&
          emp1.bossStunned &&
          !emp1.bossResistedByAdaptation &&
          emp1.bossEmpAdaptedUntilDay > bossCol.day &&
          bossCol.resources.steel === steelPreEmp - emp1.steelDeducted &&
          bossCol.resources.silver === silverPreEmp - emp1.silverDeducted,
        'First EMP mortar strike must stun Diabolus, deduct real steel/silver, and activate EMP adaptation window'
      );
      const emp2 = strikeLiveBossWithEmp(bossCol, { deliveryMode: 'emp_grenade', operatorId: longIds[0] });
      check(
        emp2.ok && !emp2.bossStunned && emp2.bossResistedByAdaptation,
        'Immediate repeat EMP strike must be resisted by authentic RimWorld EMP Adaptation anti-cheese'
      );

      // Deploy live Waterskip psycast from Royalty psycaster: spends real Psyfocus/Heat & extinguishes map fire!
      bossCol.tiles[cy][cx].fire = 1.0;
      const psyBeforeWs = getLiveRoyaltyPsycastsSnapshot(bossCol).nobles.find((c) => c.id === longIds[2])!.psyfocus;
      const heatBeforeWs = getLiveRoyaltyPsycastsSnapshot(bossCol).nobles.find((c) => c.id === longIds[2])!.neuralHeat;
      const wsRes = deployLiveBossTacticalPsycast(bossCol, {
        psycastId: 'waterskip',
        casterId: longIds[2],
      });
      const casterAfterWs = getLiveRoyaltyPsycastsSnapshot(bossCol).nobles.find((c) => c.id === longIds[2])!;
      check(
        wsRes.ok &&
          wsRes.hellfireDoused &&
          wsRes.psyfocusSpent > 0 &&
          wsRes.neuralHeatAdded > 0 &&
          casterAfterWs.psyfocus < psyBeforeWs &&
          casterAfterWs.neuralHeat > heatBeforeWs &&
          bossCol.tiles[cy][cx].fire === 0,
        'Waterskip counter-psycast must deduct live Royalty Psyfocus, add Neural Heat, douse Hellfire, and extinguish map fire'
      );

      // Finish defeating Diabolus with squad + Biotech Combat Mech -> Signal Chip drop & Tier 2 unlock!
      let diabDefeated = false;
      let diabWreckId: string | null = null;
      let sawColonistWound = hpSumPostUnstunned < hpSumPreUnstunned;
      for (let attempt = 0; attempt < 6 && !diabDefeated; attempt++) {
        const hpSumBefore = bossCol.pawns.reduce((sum, p) => sum + p.hp, 0);
        const aslt = engageLiveMechanoidBossAssault(bossCol, {
          colonistIds: longIds.slice(0, 5),
          rounds: 2,
          includeBiotechCombatMechs: true,
        });
        check(aslt.ok, `Diabolus assault round ${attempt + 1} must succeed`);
        const hpSumAfter = bossCol.pawns.reduce((sum, p) => sum + p.hp, 0);
        if (hpSumAfter < hpSumBefore) sawColonistWound = true;
        if (aslt.bossDefeated) {
          diabDefeated = true;
          diabWreckId = aslt.wreckageIdCreated;
          check(
            aslt.droppedChip === 'signal_chip' &&
              getLiveCrossDlcSynergySnapshot(bossCol).chips.signal_chip === 1 &&
              getLiveCrossDlcSynergySnapshot(bossCol).unlocks.warqueenTier,
            'Defeating Diabolus must drop Signal Chip and unlock Tier 2 Warqueen Relay'
          );
        } else {
          // Heal squad slightly between tactical volleys so they can keep fighting
          for (const p of bossCol.pawns) {
            if (p.downed) {
              p.downed = false;
              p.hp = 85;
            }
          }
        }
      }
      check(diabDefeated && Boolean(diabWreckId), 'Elite squad + Biotech mech must defeat Diabolus and leave salvageable wreckage');
      check(sawColonistWound, 'Unnerfed Diabolus boss encounter must inflict genuine wound damage on live colonists');

      // Paid Zero-Arbitrage Boss Wreckage Salvage: shortfall atomic rollback -> paid salvage crediting real steel/comp/plasteel!
      const savedSilverSalv = bossCol.resources.silver;
      bossCol.resources.silver = 10;
      const poorSalv = salvageLiveBossWreckage(bossCol, { wreckageId: diabWreckId! });
      check(
        !poorSalv.ok && poorSalv.rolledBack && bossCol.resources.silver === 10,
        'Wreckage salvage on silver shortfall must perform strict atomic rollback'
      );
      bossCol.resources.silver = savedSilverSalv;

      const steelPreSalv = bossCol.resources.steel;
      const compPreSalv = bossCol.resources.component ?? 0;
      const plasteelPreSalv = getPlasteel(bossCol);
      const okSalv = salvageLiveBossWreckage(bossCol, {
        wreckageId: diabWreckId!,
        crafterId: longIds[0],
      });
      check(
        okSalv.ok &&
          okSalv.silverDeducted === MECHANOID_BOSS_CATALOG.diabolus_boss.salvage.toolingSilverCost &&
          okSalv.steelCredited > 0 &&
          okSalv.plasteelCredited > 0 &&
          bossCol.resources.silver === savedSilverSalv - okSalv.silverDeducted &&
          bossCol.resources.steel === steelPreSalv + okSalv.steelCredited &&
          (bossCol.resources.component ?? 0) === compPreSalv + okSalv.componentsCredited &&
          getPlasteel(bossCol) === plasteelPreSalv + okSalv.plasteelCredited &&
          Boolean(okSalv.arbitrageAudit?.isZeroArbitrage),
        'Paid boss wreckage salvage must deduct tooling silver, credit real steel/components/plasteel, and verify zero-arbitrage'
      );

      // Heal squad for Tier 2 & Tier 3
      for (const p of bossCol.pawns) {
        p.hp = 100;
        p.downed = false;
        p.bleeding = 0;
      }

      // 2) TIER 2: Summon Warqueen Siege Carrier -> War Urchins -> Defeat -> Powerfocus Chip!
      const sumWq = summonLiveMechanoidBoss(bossCol, { bossId: 'warqueen_boss' });
      check(sumWq.ok && sumWq.bossId === 'warqueen_boss', 'Signal Chip must unlock summoning Tier 2 Warqueen');

      // Step 1 day while Warqueen is unsuppressed -> spawns War Urchin wave!
      bossCol.day = 15;
      bossCol.gameTime = 15 * SECONDS_PER_DAY;
      const wqTick = stepLiveCrossDlcSynergyDaily(bossCol)!;
      check(
        Boolean(wqTick) && wqTick.warUrchinsSpawnedDaily > 0,
        'Unsuppressed Warqueen Siege Carrier must spawn War Urchin swarm wave on daily tick'
      );

      let wqDefeated = false;
      for (let attempt = 0; attempt < 8 && !wqDefeated; attempt++) {
        for (const p of bossCol.pawns) {
          p.hp = 100;
          p.downed = false;
        }
        const aslt = engageLiveMechanoidBossAssault(bossCol, {
          colonistIds: longIds.slice(0, 6),
          rounds: 2,
        });
        if (aslt.bossDefeated) {
          wqDefeated = true;
          check(
            aslt.droppedChip === 'powerfocus_chip' &&
              getLiveCrossDlcSynergySnapshot(bossCol).chips.powerfocus_chip === 1 &&
              getLiveCrossDlcSynergySnapshot(bossCol).unlocks.apocritonTier,
            'Defeating Warqueen must drop Powerfocus Chip and unlock Tier 3 Apocriton'
          );
        }
      }
      check(wqDefeated, 'Colony squad must defeat Tier 2 Warqueen Siege Carrier');

      // 3) TIER 3: Summon Apocriton Psychic Dreadnought -> Live -14 Psychic Hate thought -> Defeat -> Nano Structuring Chip!
      const sumApo = summonLiveMechanoidBoss(bossCol, { bossId: 'apocriton_boss' });
      check(
        sumApo.ok && sumApo.bossId === 'apocriton_boss' && sumApo.silverDeducted === 150,
        'Powerfocus Chip must unlock Tier 3 Apocriton summon spending 150 silver, 60 steel, 4 components'
      );
      const hateThought = bossCol.pawns[0].thoughts.find((t) => t.id === 'rw_boss_psychic_hate');
      check(
        hateThought?.moodDelta === APOCRITON_PSYCHIC_HATE_MOOD_PENALTY,
        `Active Apocriton must inflict live ${APOCRITON_PSYCHIC_HATE_MOOD_PENALTY} Psychic Hate mood thought (got ${hateThought?.moodDelta})`
      );

      let apoDefeated = false;
      for (let attempt = 0; attempt < 12 && !apoDefeated; attempt++) {
        for (const p of bossCol.pawns) {
          p.hp = 100;
          p.downed = false;
        }
        const aslt = engageLiveMechanoidBossAssault(bossCol, {
          colonistIds: longIds.slice(0, 6),
          rounds: 2,
        });
        if (aslt.bossDefeated) {
          apoDefeated = true;
          check(
            aslt.droppedChip === 'nano_structuring_chip' &&
              getLiveCrossDlcSynergySnapshot(bossCol).chips.nano_structuring_chip === 1 &&
              getLiveCrossDlcSynergySnapshot(bossCol).unlocks.apexArchotechOverclock &&
              getLiveCrossDlcSynergySnapshot(bossCol).unlocks.atomizerOverclock,
            'Defeating Apocriton must drop Nano Structuring Chip and unlock Apex Archotech & Atomizer Overclock'
          );
        }
      }
      check(apoDefeated, 'Colony squad must defeat Tier 3 Apocriton Psychic Dreadnought');
      check(
        !bossCol.pawns[0].thoughts.some((t) => t.id === 'rw_boss_psychic_hate'),
        'Defeating Apocriton must clear rw_boss_psychic_hate mood thought from live colonists'
      );
      const synBytesAfterChain = getLiveCrossDlcSynergySnapshot(bossCol).saveBytes;
      maxSynergyBytes = Math.max(maxSynergyBytes, synBytesAfterChain);
      check(
        synBytesAfterChain <= LIVE_CROSS_DLC_SYNERGY_MAX_SAVE_BYTES,
        `Stressed crossDlcSynergy after 3-boss chain must stay <= 850 B (got ${synBytesAfterChain}B)`
      );
    }

    // =========================================================================
    // 3. Day 10+ Norland Court x Royalty x Ideology Schisms (All 3 Paid Paths)
    //    + Void Monolith x Ideology Resonance & 4-Day Psychic Ward Consecration
    // =========================================================================
    {
      const { state: courtCol, longIds } = makeWave68Colony(68004, 15, {
        withXenoLab: true,
        withAltarHall: true,
        armedEliteSquad: true,
      });

      // Configure Flesh Purity creed, Moral Guide, Enshrined Relic & Low-Certainty Schemer!
      configureLiveColonyCreed(courtCol, {
        creedName: 'Pure Hearth Covenant',
        memes: ['flesh_purity', 'collectivist'],
      });
      assignLiveMoralGuide(courtCol, longIds[0]);
      registerLiveIdeologyColonist(courtCol, {
        colonistId: longIds[4],
        creedId: 'creed_frontier_charter',
        creedName: 'Pure Hearth Covenant',
        certaintyPct: 28,
      });
      // Enshrine 1 Sacred Relic (solar_chalice) for Psychic Ward Consecration
      advanceLiveRelicInvestigation(courtCol, { relicId: 'solar_chalice', source: 'completed_quest', sourceRefId: 'w68_q1' });
      advanceLiveRelicInvestigation(courtCol, { relicId: 'solar_chalice', source: 'ancient_vault', sourceRefId: 'w68_v2' });
      advanceLiveRelicInvestigation(courtCol, { relicId: 'solar_chalice', source: 'raid_intel', sourceRefId: 'w68_r3' });
      const recRelic = recoverLiveSacredRelic(courtCol, {
        relicId: 'solar_chalice',
        colonistIds: longIds.slice(0, 4),
        autoEnshrine: true,
      });
      check(recRelic.ok && recRelic.enshrined, 'Sacred Relic must be recovered and enshrined for Psychic Ward test');

      // Bestow Imperial Title + Honor on longIds[1] via real paid Silver tribute
      courtCol.resources.silver += 6000;
      awardLiveImperialHonor(courtCol, { colonistId: longIds[1], source: 'tribute_silver', amount: 5000 });
      conductLiveBestowingCeremony(courtCol, { colonistId: longIds[1] });
      conductLiveBestowingCeremony(courtCol, { colonistId: longIds[1] });

      // Inject live Norland Court Schemer on longIds[4] & Awakened Tier-2 Void Monolith!
      injectNorlandSchemer(courtCol, longIds[4], courtCol.pawns[4].name, 15);
      injectAwakenedVoidMonolith(courtCol, 2, 15);

      // Step Day 15: MUST open Heretic Schism (preserving FULL 28-char instigatorId!) AND apply rw_void_dread!
      const courtStep = stepLiveCrossDlcSynergyDaily(courtCol)!;
      check(
        Boolean(courtStep) &&
          courtStep.schismOpened &&
          getLiveCrossDlcSynergySnapshot(courtCol).activeSchism?.instigatorId === longIds[4],
        'Daily synergy step must open Court Schism from live Norland Schemer preserving full 28-char ID'
      );
      const dreadThought = courtCol.pawns[0].thoughts.find((t) => t.id === 'rw_void_dread');
      check(
        Boolean(dreadThought) && dreadThought!.moodDelta <= -3 && dreadThought!.moodDelta >= -8,
        `Tier-2 Void Monolith with Flesh Purity must inflict live rw_void_dread (-3..-8 mood, got ${dreadThought?.moodDelta})`
      );

      // Shortfall atomic rollback on Psychic Ward (bioferrite < 12)
      const prevSilverWard = courtCol.resources.silver;
      const prevBioWard = getBioferrite(courtCol);
      setBioferrite(courtCol, 4);
      const poorWard = performLivePsychicWardConsecration(courtCol);
      check(
        !poorWard.ok &&
          poorWard.rolledBack &&
          courtCol.resources.silver === prevSilverWard &&
          getBioferrite(courtCol) === 4,
        'Psychic Ward Consecration on bioferrite shortfall must perform strict atomic rollback'
      );
      setBioferrite(courtCol, prevBioWard);

      // Paid 4-day Psychic Ward Consecration: deducts 75 silver + 12 bioferrite, calms rw_void_dread, applies rw_psychic_ward!
      const wardOk = performLivePsychicWardConsecration(courtCol);
      check(
        wardOk.ok &&
          wardOk.silverDeducted === VOID_WARD_SILVER_COST &&
          wardOk.bioferriteDeducted === VOID_WARD_BIOFERRITE_COST &&
          wardOk.durationDays === VOID_WARD_DURATION_DAYS &&
          wardOk.voidDreadCalmed &&
          wardOk.moralGuideId === longIds[0] &&
          courtCol.resources.silver === prevSilverWard - VOID_WARD_SILVER_COST &&
          getBioferrite(courtCol) === prevBioWard - VOID_WARD_BIOFERRITE_COST,
        'Paid Psychic Ward Consecration must deduct 75 silver + 12 bioferrite and preserve full 28-char Moral Guide ID'
      );
      check(
        !courtCol.pawns[0].thoughts.some((t) => t.id === 'rw_void_dread') &&
          courtCol.pawns[0].thoughts.some((t) => t.id === 'rw_psychic_ward'),
        'Active Psychic Ward must clear rw_void_dread and apply rw_psychic_ward onto live colonists'
      );

      // Test Eldritch Fascination (+3..+6) under Void Worship + Transhumanist!
      const { state: fascCol } = makeWave68Colony(68005, 16, { withAltarHall: true });
      configureLiveColonyCreed(fascCol, {
        creedName: 'Void Ascendants',
        memes: ['void_worship', 'transhumanist'],
      });
      injectAwakenedVoidMonolith(fascCol, 2, 16);
      stepLiveCrossDlcSynergyDaily(fascCol);
      const fascThought = fascCol.pawns[0].thoughts.find((t) => t.id === 'rw_void_fascination');
      check(
        Boolean(fascThought) && fascThought!.moodDelta >= 3 && fascThought!.moodDelta <= 6,
        `Tier-2 Void Monolith with Void Worship must apply live rw_void_fascination (+3..+6 mood, got ${fascThought?.moodDelta})`
      );

      // Test ALL 3 Paid Court Schism Resolutions + atomic rollback!
      // 1) Moral Inquisition: shortfall atomic rollback -> paid resolution deducting 80 silver + 1 honor & boosting certainty!
      const savedSilverSchism = courtCol.resources.silver;
      const honorBeforeInq = getLiveRoyaltyPsycastsSnapshot(courtCol).nobles.find((c) => c.id === longIds[1])!.honor;
      courtCol.resources.silver = 10;
      const poorInq = resolveLiveCourtSchismCrisis(courtCol, {
        resolution: 'moral_inquisition',
        issuerColonistId: longIds[1],
      });
      check(
        !poorInq.ok &&
          poorInq.rolledBack &&
          courtCol.resources.silver === 10 &&
          getLiveRoyaltyPsycastsSnapshot(courtCol).nobles.find((c) => c.id === longIds[1])!.honor === honorBeforeInq,
        'Moral Inquisition silver shortfall must roll back both silver and Imperial Honor atomically'
      );
      courtCol.resources.silver = savedSilverSchism;

      const inqOk = resolveLiveCourtSchismCrisis(courtCol, {
        resolution: 'moral_inquisition',
        issuerColonistId: longIds[1],
      });
      const honorAfterInq = getLiveRoyaltyPsycastsSnapshot(courtCol).nobles.find((c) => c.id === longIds[1])!.honor;
      const instCertAfter = getLiveIdeologyPreceptsSnapshot(courtCol).colonists.find((c) => c.id === longIds[4])?.certaintyPct ?? 0;
      check(
        inqOk.ok &&
          inqOk.crisisCleared &&
          inqOk.silverDeducted === SCHISM_RESOLUTION_CATALOG.moral_inquisition.silverCost &&
          inqOk.honorDeducted === SCHISM_RESOLUTION_CATALOG.moral_inquisition.honorCost &&
          honorAfterInq === honorBeforeInq - 1 &&
          instCertAfter >= 55,
        'Moral Inquisition must deduct 80 silver + 1 live Honor, end schism, and raise instigator certainty in ideologyPrecepts'
      );

      // 2) Imperial Throne Edict (120 silver, 2 honor) on a fresh schism
      const { state: edictCol, longIds: edIds } = makeWave68Colony(68006, 16, { withAltarHall: true });
      edictCol.resources.silver += 4000;
      awardLiveImperialHonor(edictCol, { colonistId: edIds[0], source: 'tribute_silver', amount: 3000 });
      conductLiveBestowingCeremony(edictCol, { colonistId: edIds[0] });
      const silverPreEdict = edictCol.resources.silver;
      const honorPreEdict = getLiveRoyaltyPsycastsSnapshot(edictCol).nobles.find((c) => c.id === edIds[0])!.honor;
      const edictOk = resolveLiveCourtSchismCrisis(edictCol, {
        resolution: 'throne_edict',
        issuerColonistId: edIds[0],
        courtInputOverride: {
          highestRoyaltyRank: 'yeoman',
          nobles: [
            {
              colonistId: edIds[3],
              colonistName: edictCol.pawns[3].name,
              isSchemer: true,
              ideologyCertaintyPct: 30,
              royalDiscontentMoodDelta: -8,
            },
          ],
        },
      });
      check(
        edictOk.ok &&
          edictOk.crisisCleared &&
          edictOk.silverDeducted === 120 &&
          edictOk.honorDeducted === 2 &&
          edictOk.edictCalmDaysGranted === 4 &&
          edictCol.resources.silver === silverPreEdict - 120 &&
          getLiveRoyaltyPsycastsSnapshot(edictCol).nobles.find((c) => c.id === edIds[0])!.honor === honorPreEdict - 2,
        'Imperial Throne Edict must deduct 120 silver + 2 live Honor and grant 4 days of court calm'
      );

      // 3) Sanctioned Honor Duel (60 silver, 1 honor) with REAL live champion wound damage!
      const { state: duelCol, longIds: duIds } = makeWave68Colony(68007, 16, { armedEliteSquad: true });
      duelCol.resources.silver += 2000;
      awardLiveImperialHonor(duelCol, { colonistId: duIds[0], source: 'tribute_silver', amount: 1500 });
      const champHpBefore = duelCol.pawns[1].hp;
      const duelOk = resolveLiveCourtSchismCrisis(duelCol, {
        resolution: 'honor_duel',
        issuerColonistId: duIds[0],
        championId: duIds[1],
        courtInputOverride: {
          nobles: [
            {
              colonistId: duIds[4],
              colonistName: duelCol.pawns[4].name,
              isSchemer: true,
              royalDiscontentMoodDelta: -6,
            },
          ],
        },
      });
      check(
        duelOk.ok &&
          duelOk.silverDeducted === 60 &&
          duelOk.honorDeducted === 1 &&
          duelOk.duelOutcome !== null &&
          duelOk.championDamageTaken > 0 &&
          duelCol.pawns[1].hp < champHpBefore,
        'Sanctioned Honor Duel must deduct 60 silver + 1 Honor and inflict real combat wound damage onto live champion pawn'
      );
    }

    // =========================================================================
    // 4. Day 10+ Live Free-Thinking Individual Sim Minds
    //    (8 Ambitions, 4 Civic Factions, Fulfillment Joy +2..+8 vs Restless Drift
    //     -2..-6 after 6+ Unmet Days, Era-Aware Proposals, Multi-Sim Debates,
    //     Autonomous Leader Resolution with Strict Atomic Cost Deduction & 2-Way AI Mind)
    // =========================================================================
    {
      check(SIM_LIFE_GOAL_IDS.length === 8 && SIM_CIVIC_FACTION_IDS.length === 4, 'Sim Minds core must define 8 Life Ambitions and 4 Civic Factions');

      const { state: simCol, longIds: simIds } = makeWave68Colony(68008, 14, {
        withXenoLab: true,
        withAltarHall: true,
      });

      // Sync all 6 live adult colonists preserving FULL 28-char IDs!
      const syncRes = syncLiveSimLifeAmbitions(simCol, {
        preferredGoalsByColonistId: {
          [simIds[0]]: 'master_architect',
          [simIds[1]]: 'biotech_pioneer',
          [simIds[2]]: 'frontier_marshal',
          [simIds[3]]: 'dynasty_founder',
          [simIds[4]]: 'imperial_diplomat',
          [simIds[5]]: 'star_voyager',
        },
        progressDeltasByColonistId: {
          [simIds[0]]: 100, // Fulfilled (+8 mood joy!)
          [simIds[1]]: 40, // Practitioner (+4..+5 mood joy!)
        },
      });
      check(
        syncRes.ok &&
          syncRes.syncedCount === 6 &&
          syncRes.createdCount === 6 &&
          syncRes.minds.every((m) => simIds.includes(m.id) && m.id.length >= 24),
        'syncLiveSimLifeAmbitions must track all 6 adult colonists with FULL 28-char uid(col) IDs'
      );

      const fulfilledThought = simCol.pawns[0].thoughts.find((t) => t.id === 'rw_sim_ambition');
      const practThought = simCol.pawns[1].thoughts.find((t) => t.id === 'rw_sim_ambition');
      check(
        fulfilledThought?.moodDelta === 8,
        `Fulfilled life ambition must apply +8 live rw_sim_ambition mood thought (got ${fulfilledThought?.moodDelta})`
      );
      check(
        Boolean(practThought) && practThought!.moodDelta >= 2 && practThought!.moodDelta <= 6,
        `Active career progression must apply +2..+6 live rw_sim_ambition mood thought (got ${practThought?.moodDelta})`
      );

      // Step 7 idle days so idle aspirant (simIds[2]) accumulates >= 6 unmet days -> Restless Drift (-2..-6 mood)!
      for (let d = 15; d <= 21; d++) {
        simCol.day = d;
        simCol.gameTime = d * SECONDS_PER_DAY;
        stepLiveFreeThinkingSimMindsDaily(simCol, { activeGoalColonistIds: [simIds[0], simIds[1]] });
      }
      const restlessSnap = getLiveFreeThinkingSimMindsSnapshot(simCol);
      const restlessMind = restlessSnap.minds.find((m) => m.id === simIds[2])!;
      const restlessThought = simCol.pawns[2].thoughts.find((t) => t.id === 'rw_sim_ambition');
      check(
        restlessMind.unmetDays >= UNMET_AMBITION_DRIFT_DAYS &&
          restlessMind.isRestless &&
          Boolean(restlessThought) &&
          restlessThought!.moodDelta <= -2 &&
          restlessThought!.moodDelta >= -6,
        `6+ idle unmet days must trigger Restless Drift (-2..-6 live rw_sim_ambition mood, got ${restlessThought?.moodDelta})`
      );

      // Generate Era-Aware Autonomous Colony Proposal & Conduct Multi-Sim Debate (Endorse/Question/Oppose)!
      const propRes = generateLiveAutonomousSimProposal(simCol, {
        proposerId: simIds[0],
        preferredKind: 'fund_schoolhouse_expansion',
        eraOverride: 'industrial',
      });
      check(
        propRes.ok &&
          propRes.created &&
          propRes.proposal?.kind === 'fund_schoolhouse_expansion' &&
          propRes.proposal?.proposerId === simIds[0],
        'generateLiveAutonomousSimProposal must create an era-aware proposal preserving full 28-char proposer ID'
      );

      const debRes = deliberateLiveSimProposal(simCol, { proposalId: propRes.proposal!.id });
      check(
        debRes.ok &&
          debRes.debated &&
          debRes.transcript.length >= 2 &&
          debRes.transcript.length <= 4 &&
          debRes.endorserIds.length + debRes.questionerIds.length + debRes.opposerIds.length === 5,
        'deliberateLiveSimProposal must hold multi-sim Endorse/Question/Oppose debate with 2..4 transcript lines'
      );
      check(
        debRes.transcript.every((line) => line.speakerId.length >= 20 && line.line.length >= 8),
        'Multi-sim debate transcript lines must preserve full speaker IDs and non-empty plain-English lines'
      );

      // Strict Atomic Rollback on Manual Approve Shortfall (0 silver/wood/steel/component deducted!)
      const savedWoodProp = simCol.resources.wood;
      const savedSilverProp = simCol.resources.silver;
      simCol.resources.wood = 1;
      const badApp = resolveLiveSimProposal(simCol, {
        proposalId: propRes.proposal!.id,
        mode: 'manual',
        manualDecision: 'approve',
      });
      check(
        !badApp.ok &&
          badApp.rolledBack &&
          simCol.resources.wood === 1 &&
          simCol.resources.silver === savedSilverProp,
        'Approving proposal on wood shortfall must trigger 100% atomic rollback (0 deductions)'
      );
      simCol.resources.wood = savedWoodProp;

      // Autonomous Defer on Low Silver Reserve -> 0 cost deducted, status deferred!
      const defRes = resolveLiveSimProposal(simCol, {
        proposalId: propRes.proposal!.id,
        mode: 'autonomous',
        reserveFloors: { silver: 99999 },
      });
      check(
        defRes.ok &&
          defRes.decision === 'deferred' &&
          defRes.costsDeducted.silver === 0 &&
          defRes.costsDeducted.wood === 0 &&
          defRes.costsDeducted.steel === 0 &&
          simCol.resources.silver === savedSilverProp,
        `Autonomous defer on low reserve must queue proposal without spending any colony resources (got decision=${defRes.decision})`
      );

      // Autonomous Approve with healthy treasury -> exact cost deducted from s.resources!
      const expectedCost = SIM_PROPOSAL_CATALOG.fund_schoolhouse_expansion.cost;
      const woodPreApp = simCol.resources.wood;
      const steelPreApp = simCol.resources.steel;
      const silverPreApp = simCol.resources.silver;
      const compPreApp = simCol.resources.component ?? 0;
      const appRes = resolveLiveSimProposal(simCol, {
        proposalId: propRes.proposal!.id,
        mode: 'autonomous',
        reserveFloors: { silver: 100, foodDaysRemaining: 2 },
      });
      check(
        appRes.ok &&
          appRes.decision === 'approved' &&
          appRes.costsDeducted.silver === expectedCost.silver &&
          appRes.costsDeducted.wood === expectedCost.wood &&
          appRes.costsDeducted.steel === expectedCost.steel &&
          appRes.costsDeducted.component === expectedCost.component &&
          simCol.resources.silver === silverPreApp - expectedCost.silver &&
          simCol.resources.wood === woodPreApp - expectedCost.wood &&
          simCol.resources.steel === steelPreApp - expectedCost.steel &&
          (simCol.resources.component ?? 0) === compPreApp - expectedCost.component,
        `Approved proposal must deduct exact silver/wood/steel/component costs atomically from live s.resources (got decision=${appRes.decision})`
      );
      check(
        appRes.proposal?.status === 'approved' && appRes.proposerProgressDelta >= 0 && appRes.supporterMoodDelta >= 0 && appRes.rolledBack === false,
        'Approved proposal must persist status=approved with non-negative proposer progress and rolledBack=false'
      );

      // Autonomous Veto under food/survival stress -> 0 resources deducted & proposer veto mood applied!
      const prop2 = generateLiveAutonomousSimProposal(simCol, {
        proposerId: simIds[1],
        preferredKind: 'summon_diabolus_boss',
        eraOverride: 'bionic',
      });
      check(prop2.ok && Boolean(prop2.proposal), 'Second proposal must generate cleanly');
      deliberateLiveSimProposal(simCol, { proposalId: prop2.proposal!.id, survivalStressOverride: 85 });
      const silverPreVeto = simCol.resources.silver;
      const vetoRes = resolveLiveSimProposal(simCol, {
        proposalId: prop2.proposal!.id,
        mode: 'autonomous',
        survivalStressOverride: 90,
        reserveFloors: { foodDaysRemaining: 999 },
      });
      check(
        vetoRes.ok &&
          vetoRes.decision === 'vetoed' &&
          vetoRes.costsDeducted.silver === 0 &&
          simCol.resources.silver === silverPreVeto &&
          vetoRes.proposerMoodDelta < 0,
        'Autonomous veto under food shortage must spend 0 resources and apply proposer frustration mood'
      );

      maxSimMindsBytes = Math.max(maxSimMindsBytes, vetoRes.saveBytes);
      check(
        vetoRes.saveBytes <= LIVE_FREE_SIM_MINDS_MAX_SAVE_BYTES,
        `Active freeSimMinds payload must stay <= 850 B (got ${vetoRes.saveBytes}B)`
      );

      // Suite 238 2-Way AI Mind Invariant (dialogues >= thoughts * 2, report + approval ONLY, NEVER order!)
      const { state: bareW68, longIds: bareIds } = makeWave68Colony(68009, 14, {
        withXenoLab: true,
        armedEliteSquad: true,
      });
      summonLiveMechanoidBoss(bareW68, { bossId: 'diabolus_boss' });
      strikeLiveBossWithEmp(bareW68, { deliveryMode: 'emp_shell', operatorId: bareIds[0] });
      syncLiveSimLifeAmbitions(bareW68);
      const bProp = generateLiveAutonomousSimProposal(bareW68, { preferredKind: 'host_lantern_festival' });
      deliberateLiveSimProposal(bareW68, { proposalId: bProp.proposal!.id });
      resolveLiveSimProposal(bareW68, { proposalId: bProp.proposal!.id, mode: 'autonomous' });

      const bareMind = getLiveAiMindStream(bareW68);
      check(
        bareMind.thoughts.length >= 6 && bareMind.dialogues.length >= bareMind.thoughts.length * 2,
        `Uncapped Wave 68 AI Mind stream must satisfy dialogues >= thoughts * 2 (thoughts=${bareMind.thoughts.length}, dialogues=${bareMind.dialogues.length})`
      );
      check(
        bareMind.dialogues.every((d) => d.intent === 'report' || d.intent === 'approval'),
        'Wave 68 AI Mind dialogues must use valid report & approval intents ONLY (never order)'
      );
    }

    // =========================================================================
    // 5. Exact 30Hz === 60Hz Bit-Exact Parity, All 5 Wire Formats,
    //    Top-Level Mirror Dedup & Full 32-Char ID Lossless Save/Reload
    // =========================================================================
    {
      const { state: base, longIds: baseIds } = makeWave68Colony(68010, 10, {
        withXenoLab: true,
        withAltarHall: true,
        armedEliteSquad: true,
      });
      summonLiveMechanoidBoss(base, { bossId: 'diabolus_boss' });
      syncLiveSimLifeAmbitions(base);
      generateLiveAutonomousSimProposal(base, {
        proposerId: baseIds[0],
        preferredKind: 'reinforce_bastion_defenses',
      });

      const c30 = structuredClone(base);
      const c60 = structuredClone(base);

      const runHz = (st: GameState, hz: 30 | 60) => {
        const dt = 1 / hz;
        for (let d = 10; d <= 22; d++) {
          st.day = d;
          for (let tick = 0; tick < 3 * hz; tick++) {
            st.gameTime = (d - 1) * SECONDS_PER_DAY + 12 * (SECONDS_PER_DAY / 24) + tick * dt;
            stepLiveRuntimeBridge(st, dt);
          }
        }
        return {
          syn: JSON.stringify(getLe(st)?.crossDlcSynergy),
          minds: JSON.stringify(getLe(st)?.freeSimMinds),
          synSnap: JSON.stringify(getLiveCrossDlcSynergySnapshot(st)),
          mindSnap: JSON.stringify(getLiveFreeThinkingSimMindsSnapshot(st)),
        };
      };

      const r30 = runHz(c30, 30);
      const r60 = runHz(c60, 60);
      check(Boolean(r30.syn) && r30.syn === r60.syn, '30Hz === 60Hz parity must match bit-for-bit on crossDlcSynergy');
      check(Boolean(r30.minds) && r30.minds === r60.minds, '30Hz === 60Hz parity must match bit-for-bit on freeSimMinds');
      check(
        r30.synSnap === r60.synSnap && r30.mindSnap === r60.mindSnap,
        '30Hz === 60Hz parity must match bit-for-bit on both Wave 68 snapshots'
      );

      // Defensive decoding of ALL 5 wire formats (JSON string, { p } wrapper, full state, compact obj, malformed)
      const wireIdA = 'col_170000000088_w68wire01';
      const wireIdB = 'col_170000000089_w68wire02';
      let pureSyn = createCrossDlcSynergyState({
        seed: 6891,
        day: 15,
        resources: { steel: 100, component: 10, silver: 500 },
      });
      pureSyn = summonMechanoidBoss(pureSyn, { bossId: 'diabolus_boss', hasXenoLab: true }).state;
      pureSyn = registerCourtSchismCrisis(pureSyn, {
        nobles: [{ colonistId: wireIdA, colonistName: 'Lord Vance', isSchemer: true, ideologyCertaintyPct: 24 }],
      }).state;
      const pureSynStr = serializeCrossDlcSynergyForSave(pureSyn, { compact: true });

      let pureMinds = createFreeThinkingSimMindsState({ seed: 6892, day: 15 });
      pureMinds = assignOrEvolveColonistLifeGoal(pureMinds, {
        id: wireIdB,
        name: 'Elena Vance',
        preferredGoalId: 'star_voyager',
        progressDelta: 72,
      }).state;
      pureMinds = generateAutonomousSimProposal(pureMinds, {
        proposerId: wireIdB,
        preferredKind: 'build_dyson_collector',
        era: 'cosmic',
      }).state;
      const pureMindsStr = serializeFreeThinkingSimMindsForSave(pureMinds, { mode: 'compact' });

      // Format 1: JSON string
      const strCol = makeWave68Colony(68011, 15).state;
      (strCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 15,
        crossDlcSynergy: pureSynStr,
        freeSimMinds: pureMindsStr,
      };
      check(
        getLiveCrossDlcSynergySnapshot(strCol).activeSchism?.instigatorId === wireIdA,
        'crossDlcSynergy must decode JSON string wire format preserving full 28-char ID'
      );
      check(
        getLiveFreeThinkingSimMindsSnapshot(strCol).minds[0]?.id === wireIdB,
        'freeSimMinds must decode JSON string wire format preserving full 28-char ID'
      );

      // Format 2: { v, d, p } wrapper
      const wrapCol = makeWave68Colony(68012, 15).state;
      (wrapCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 15,
        crossDlcSynergy: { v: 1, d: 15, p: JSON.parse(pureSynStr) },
        freeSimMinds: { v: 1, d: 15, p: JSON.parse(pureMindsStr) },
      };
      check(
        getLiveCrossDlcSynergySnapshot(wrapCol).activeBoss?.bossId === 'diabolus_boss',
        'crossDlcSynergy must decode { p } wrapper wire format'
      );
      check(
        getLiveFreeThinkingSimMindsSnapshot(wrapCol).proposals[0]?.kind === 'build_dyson_collector',
        'freeSimMinds must decode { p } wrapper wire format'
      );

      // Format 3: Full state object
      const fullObjCol = makeWave68Colony(68013, 15).state;
      (fullObjCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 15,
        crossDlcSynergy: pureSyn,
        freeSimMinds: pureMinds,
      };
      check(
        getLiveCrossDlcSynergySnapshot(fullObjCol).activeSchism?.instigatorId === wireIdA,
        'crossDlcSynergy must decode full state object format'
      );
      check(
        getLiveFreeThinkingSimMindsSnapshot(fullObjCol).minds[0]?.id === wireIdB,
        'freeSimMinds must decode full state object format'
      );

      // Format 4: Compact object directly
      const compObjCol = makeWave68Colony(68014, 15).state;
      (compObjCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 15,
        crossDlcSynergy: JSON.parse(pureSynStr),
        freeSimMinds: JSON.parse(pureMindsStr),
      };
      check(
        getLiveCrossDlcSynergySnapshot(compObjCol).activeBoss?.bossId === 'diabolus_boss',
        'crossDlcSynergy must decode compact object wire format'
      );
      check(
        getLiveFreeThinkingSimMindsSnapshot(compObjCol).minds[0]?.id === wireIdB,
        'freeSimMinds must decode compact object wire format'
      );

      // Format 5: Malformed payloads -> fail closed without throwing
      const badCol = makeWave68Colony(68015, 15).state;
      (badCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 15,
        crossDlcSynergy: '{broken_json',
        freeSimMinds: 999,
      };
      check(
        !getLiveCrossDlcSynergySnapshot(badCol).initialized &&
          !getLiveFreeThinkingSimMindsSnapshot(badCol).initialized,
        'Malformed Wave 68 wire payloads must fail closed safely without throwing'
      );

      // Heavy stressed save/reload round-trip + top-level mirror dedup + full 28-char ID preservation!
      const { state: heavy, longIds: heavyIds } = makeWave68Colony(68016, 16, {
        withXenoLab: true,
        withAltarHall: true,
        armedEliteSquad: true,
      });
      configureLiveColonyCreed(heavy, { creedName: 'Iron Bastion', memes: ['flesh_purity'] });
      assignLiveMoralGuide(heavy, heavyIds[0]);
      advanceLiveRelicInvestigation(heavy, { relicId: 'solar_chalice', source: 'completed_quest', sourceRefId: 'hv_1' });
      advanceLiveRelicInvestigation(heavy, { relicId: 'solar_chalice', source: 'ancient_vault', sourceRefId: 'hv_2' });
      advanceLiveRelicInvestigation(heavy, { relicId: 'solar_chalice', source: 'raid_intel', sourceRefId: 'hv_3' });
      recoverLiveSacredRelic(heavy, { relicId: 'solar_chalice', colonistIds: heavyIds.slice(0, 4), autoEnshrine: true });
      performLivePsychicWardConsecration(heavy);
      summonLiveMechanoidBoss(heavy, { bossId: 'diabolus_boss' });
      syncLiveSimLifeAmbitions(heavy);
      const hvProp = generateLiveAutonomousSimProposal(heavy, {
        proposerId: heavyIds[1],
        preferredKind: 'commission_alien_xeno_forge',
        eraOverride: 'bionic',
      });
      deliberateLiveSimProposal(heavy, { proposalId: hvProp.proposal!.id });

      const synBytes = utf8Bytes(JSON.stringify(getLe(heavy)!.crossDlcSynergy));
      const smBytes = utf8Bytes(JSON.stringify(getLe(heavy)!.freeSimMinds));
      maxSynergyBytes = Math.max(maxSynergyBytes, synBytes);
      maxSimMindsBytes = Math.max(maxSimMindsBytes, smBytes);
      check(synBytes <= LIVE_CROSS_DLC_SYNERGY_MAX_SAVE_BYTES, `Heavy crossDlcSynergy must stay <= 850 B (got ${synBytes}B)`);
      check(smBytes <= LIVE_FREE_SIM_MINDS_MAX_SAVE_BYTES, `Heavy freeSimMinds must stay <= 850 B (got ${smBytes}B)`);

      // Inject stray top-level mirrors to verify storage.ts deduplicates them cleanly
      (heavy as unknown as Record<string, unknown>).wave67CrossDlcSynergy = { stray: true };
      (heavy as unknown as Record<string, unknown>).wave68CrossDlcSynergy = { stray: true };
      (heavy as unknown as Record<string, unknown>).crossDlcSynergy = { stray: true };
      (heavy as unknown as Record<string, unknown>).wave67FreeSimMinds = { stray: true };
      (heavy as unknown as Record<string, unknown>).wave68FreeSimMinds = { stray: true };
      (heavy as unknown as Record<string, unknown>).freeSimMinds = { stray: true };

      const serialized = serializeGameState(heavy);
      const parsedRaw = JSON.parse(serialized) as Record<string, unknown>;
      check(
        parsedRaw.wave67CrossDlcSynergy === undefined &&
          parsedRaw.wave68CrossDlcSynergy === undefined &&
          parsedRaw.crossDlcSynergy === undefined &&
          parsedRaw.wave67FreeSimMinds === undefined &&
          parsedRaw.wave68FreeSimMinds === undefined &&
          parsedRaw.freeSimMinds === undefined,
        'storage.ts must deduplicate all top-level Wave 67/68 crossDlcSynergy & freeSimMinds mirrors'
      );

      const reloaded = deserializeGameState(serialized)!;
      check(Boolean(reloaded), 'deserializeGameState must restore heavy Wave 68 colony cleanly');
      const afterSyn = getLiveCrossDlcSynergySnapshot(reloaded);
      const afterMinds = getLiveFreeThinkingSimMindsSnapshot(reloaded);
      check(
        afterSyn.activeBoss?.bossId === 'diabolus_boss' &&
          afterSyn.voidWard.activeDaysRemaining === VOID_WARD_DURATION_DAYS &&
          afterSyn.voidWard.moralGuideId === heavyIds[0],
        'Lossless save/reload must preserve active boss, Psychic Ward, and FULL 28-char Moral Guide ID'
      );
      check(
        afterMinds.minds.length === 6 &&
          afterMinds.minds.every((m) => m.id.length >= 24 && heavyIds.includes(m.id)) &&
          afterMinds.proposals[0]?.proposerId === heavyIds[1],
        'Lossless save/reload must preserve all 6 sim minds, proposal, and FULL 28-char colonist IDs'
      );

      const slotRes = saveGame(heavy);
      const loadedSlot = slotRes.ok ? loadSaveSlot(heavy.colonyId) : null;
      check(
        slotRes.ok &&
          Boolean(loadedSlot) &&
          getLiveCrossDlcSynergySnapshot(loadedSlot!).activeBoss?.bossId === 'diabolus_boss' &&
          getLiveFreeThinkingSimMindsSnapshot(loadedSlot!).minds.length === 6,
        'saveGame + loadSaveSlot must restore Wave 68 synergy & sim minds losslessly'
      );
      if (heavy.colonyId) deleteSaveSlot(heavy.colonyId);

      const snapBeforeJson = JSON.stringify(reloaded);
      getLiveCrossDlcSynergySnapshot(reloaded);
      getLiveFreeThinkingSimMindsSnapshot(reloaded);
      check(JSON.stringify(reloaded) === snapBeforeJson, 'Read-only snapshots must perform ZERO mutations on reloaded saves');
    }

    // =========================================================================
    // 6. World #1 Day-63, Exoplanet Day-63 & Day-300 Strict Budgets
    //    (le < 9.6 KB, Day-300 Full Save < 115 KB) & Plain-English / Zero-RNG Audits
    // =========================================================================
    {
      const { state: longCol } = makeWave68Colony(68017, 1, {
        withXenoLab: true,
        withAltarHall: true,
      });
      activateAutopilot(longCol);
      for (let d = 1; d <= 63; d++) {
        longCol.day = d;
        longCol.gameTime = d * SECONDS_PER_DAY;
        stepLiveRuntimeBridge(longCol, 0.1);
        if (d === 61) {
          const le61 = utf8Bytes(JSON.stringify(getLe(longCol) ?? {}));
          const ser61 = utf8Bytes(serializeGameState(longCol));
          check(le61 < 9600, `World #1 Day-61 livingExpansion must stay < 9.6 KB (got ${le61}B)`);
          check(ser61 < 115 * 1024, `World #1 Day-61 save must stay < 115 KB (got ${(ser61 / 1024).toFixed(1)}KB)`);
        }
      }
      world1Day63LeBytes = utf8Bytes(JSON.stringify(getLe(longCol) ?? {}));
      check(world1Day63LeBytes < 9600, `World #1 Day-63 livingExpansion must stay < 9.6 KB (got ${world1Day63LeBytes}B)`);
      check(
        Boolean(getLe(longCol)?.crossDlcSynergy) && Boolean(getLe(longCol)?.freeSimMinds),
        'World #1 Day-63 must persist both livingExpansion.crossDlcSynergy and livingExpansion.freeSimMinds'
      );

      const compN = compactLivingExpansionMetadata(longCol, false)!;
      const compA = compactLivingExpansionMetadata(longCol, true)!;
      check(utf8Bytes(JSON.stringify(compN)) < 9600, 'compactLivingExpansionMetadata(normal) must stay < 9.6 KB');
      check(utf8Bytes(JSON.stringify(compA)) < 9600, 'compactLivingExpansionMetadata(aggressive) must stay < 9.6 KB');
      check(
        Boolean(compN.crossDlcSynergy) && Boolean(compN.freeSimMinds),
        'compactLivingExpansionMetadata must retain crossDlcSynergy & freeSimMinds'
      );

      longCol.day = 300;
      longCol.gameTime = 300 * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(longCol, 0.1);
      day300LeBytes = utf8Bytes(JSON.stringify(getLe(longCol) ?? {}));
      const ser300 = serializeGameState(longCol);
      day300SaveKb = utf8Bytes(ser300) / 1024;
      const parsed300 = JSON.parse(ser300) as { livingExpansion?: Record<string, unknown> };
      const savedLe300Bytes = utf8Bytes(JSON.stringify(parsed300.livingExpansion ?? {}));
      check(day300LeBytes < 9600, `World #1 Day-300 live livingExpansion must stay < 9.6 KB (got ${day300LeBytes}B)`);
      check(savedLe300Bytes < 9600, `World #1 Day-300 saved livingExpansion must stay < 9.6 KB (got ${savedLe300Bytes}B)`);
      check(day300SaveKb < 115, `World #1 Day-300 full save must stay < 115 KB (got ${day300SaveKb.toFixed(1)}KB)`);
      check(Boolean(deserializeGameState(ser300)), 'Day-300 full save must deserialize losslessly');
      stopAutopilot(longCol);

      // World #2 Exoplanet Day-63 & Day-300 (< 9.6 KB)
      const exo = createExoplanetNewWorldState(
        {
          exoplanetId: 'archon_relic_world',
          seed: 68018,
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
          decodedAlienBlueprints: ['phase_lance_rifle', 'zero_point_generator'],
          legacyPrestige: 220,
        },
        { difficulty: 'classic' }
      );
      activateAutopilot(exo);
      for (let d = 1; d <= 63; d++) {
        exo.day = d;
        exo.gameTime = d * SECONDS_PER_DAY;
        stepLiveRuntimeBridge(exo, 0.1);
      }
      exoDay63LeBytes = utf8Bytes(JSON.stringify(getLe(exo) ?? {}));
      check(exoDay63LeBytes < 9600, `World #2 Exoplanet Day-63 livingExpansion must stay < 9.6 KB (got ${exoDay63LeBytes}B)`);
      check(
        Boolean(getLe(exo)?.crossDlcSynergy) && Boolean(getLe(exo)?.freeSimMinds),
        'Exoplanet Day-63 must run Wave 68 systems cleanly'
      );
      exo.day = 300;
      exo.gameTime = 300 * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(exo, 0.1);
      const exo300LeBytes = utf8Bytes(JSON.stringify(getLe(exo) ?? {}));
      check(exo300LeBytes < 9600, `World #2 Exoplanet Day-300 livingExpansion must stay < 9.6 KB (got ${exo300LeBytes}B)`);
      stopAutopilot(exo);

      // Plain-English zero raw snake_case prose audit
      const { state: proseCol, longIds: pIds } = makeWave68Colony(68019, 16, {
        withXenoLab: true,
        withAltarHall: true,
        armedEliteSquad: true,
      });
      configureLiveColonyCreed(proseCol, { creedName: 'Pure Hearth', memes: ['flesh_purity'] });
      assignLiveMoralGuide(proseCol, pIds[0]);
      advanceLiveRelicInvestigation(proseCol, { relicId: 'solar_chalice', source: 'completed_quest', sourceRefId: 'pr_1' });
      advanceLiveRelicInvestigation(proseCol, { relicId: 'solar_chalice', source: 'ancient_vault', sourceRefId: 'pr_2' });
      advanceLiveRelicInvestigation(proseCol, { relicId: 'solar_chalice', source: 'raid_intel', sourceRefId: 'pr_3' });
      recoverLiveSacredRelic(proseCol, { relicId: 'solar_chalice', colonistIds: pIds.slice(0, 4), autoEnshrine: true });
      injectAwakenedVoidMonolith(proseCol, 2, 16);
      performLivePsychicWardConsecration(proseCol);
      summonLiveMechanoidBoss(proseCol, { bossId: 'diabolus_boss' });
      strikeLiveBossWithEmp(proseCol, { deliveryMode: 'emp_shell', operatorId: pIds[0] });
      syncLiveSimLifeAmbitions(proseCol);
      const pProp = generateLiveAutonomousSimProposal(proseCol, {
        proposerId: pIds[1],
        preferredKind: 'commission_alien_xeno_forge',
      });
      deliberateLiveSimProposal(proseCol, { proposalId: pProp.proposal!.id });
      resolveLiveSimProposal(proseCol, { proposalId: pProp.proposal!.id, mode: 'autonomous' });

      const synSnap = getLiveCrossDlcSynergySnapshot(proseCol);
      const mindSnap = getLiveFreeThinkingSimMindsSnapshot(proseCol);
      const aiStream = getLiveAiMindStream(proseCol);

      const proseStrings: string[] = [
        synSnap.headline,
        synSnap.digest.headline,
        synSnap.digest.bossSummary,
        synSnap.digest.chipUnlockSummary,
        synSnap.digest.courtSummary,
        synSnap.digest.voidWardSummary,
        synSnap.courtEvaluation.summary,
        synSnap.voidResonance.summary,
        ...synSnap.digest.alerts,
        ...synSnap.digest.chronicleLines,
        mindSnap.headline,
        mindSnap.eraLabel,
        mindSnap.digest.headline,
        mindSnap.digest.ambitionSummary,
        mindSnap.digest.factionSummary,
        mindSnap.digest.councilSummary,
        ...mindSnap.digest.colonistLines,
        ...mindSnap.digest.factionLines,
        ...mindSnap.digest.proposalLines,
        ...mindSnap.digest.latestTranscriptLines,
        ...mindSnap.digest.alerts,
        ...mindSnap.digest.recentChronicle,
        ...mindSnap.minds.flatMap((m) => [m.name, m.lifeGoalLabel, m.civicFactionLabel, m.stageLabel, m.statusLabel]),
        ...(proseCol.campNews?.entries ?? []).flatMap((e) => [e.title, e.text]),
        ...(proseCol.alerts ?? []).flatMap((a) => [a.title, a.detail]),
        ...aiStream.thoughts.flatMap((th) => [th.situation, th.decision, th.actionTaken, th.outcome]),
        ...aiStream.dialogues.map((dl) => dl.message),
      ];
      let snakeLeaks = 0;
      for (const txt of proseStrings) {
        if (RAW_SNAKE_PROSE_RE.test(txt)) {
          snakeLeaks += 1;
          failures.push(`Raw snake_case leaked in prose: ${txt}`);
        }
      }
      check(proseStrings.length >= 50, `Prose audit must inspect >= 50 live strings (checked=${proseStrings.length})`);
      check(snakeLeaks === 0, `All Wave 68 prose must contain 0 raw snake_case tokens (leaks=${snakeLeaks})`);

      // Static Zero Non-Seeded RNG Audit (strictly above // Public Entry Points even in comments!)
      const bridgeSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
        'utf8'
      );
      const w68Start = bridgeSrc.indexOf('Wave 68 Track 1 — Live Cross-DLC Synergy');
      const pubIdx = bridgeSrc.indexOf('// Public Entry Points');
      const abovePubSlice = bridgeSrc.slice(0, pubIdx);
      const forbiddenRng = 'Math.' + 'random';
      check(w68Start > 0 && pubIdx > w68Start, 'liveRuntimeBridge.ts must contain Wave 68 Track 1 section above Public Entry Points');
      check(
        !abovePubSlice.includes(forbiddenRng),
        'liveRuntimeBridge.ts must contain 0 non-seeded RNG mentions anywhere above // Public Entry Points (even in comments)'
      );
      const bridgeCodeOnly = bridgeSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!bridgeCodeOnly.includes(`${forbiddenRng}(`), 'src/game/liveRuntimeBridge.ts must contain 0 non-seeded RNG calls');

      // Detailed live snapshot contract & field invariants across Cross-DLC Synergy + Free Sim Minds
      check(typeof synSnap.headline === 'string' && synSnap.headline.length > 0, 'Cross-DLC snapshot headline must be non-empty');
      check(synSnap.saveBytes > 0 && synSnap.saveBytes <= 850, `Cross-DLC snapshot saveBytes must stay within <=850B (${synSnap.saveBytes}B)`);
      check(synSnap.chips.signal_chip >= 0 && synSnap.chips.powerfocus_chip >= 0 && synSnap.chips.nano_structuring_chip >= 0, 'Cross-DLC chip counts must be non-negative');
      check(synSnap.courtEvaluation.stewardMandateReachBonus >= 0 && synSnap.courtEvaluation.stewardMandateReachBonus <= 3, 'Court Steward reach bonus must stay within 0..3');
      check(synSnap.courtEvaluation.throneDiplomacyLeverage >= 0 && synSnap.courtEvaluation.throneDiplomacyLeverage <= 14, 'Court Throne diplomacy leverage must stay within 0..14');
      check(synSnap.courtEvaluation.sacredRelicMajestyBonusPct >= 0 && synSnap.courtEvaluation.sacredRelicMajestyBonusPct <= 12, 'Relic Throne Majesty bonus must stay within 0..12%');
      check(synSnap.voidResonance.psyfocusRegenBonusPct >= 0 && synSnap.voidResonance.psyfocusRegenBonusPct <= 25, 'Void Psyfocus bonus must stay within 0..25%');
      check(synSnap.voidResonance.darkResearchSpeedBonusPct >= 0 && synSnap.voidResonance.darkResearchSpeedBonusPct <= 30, 'Void Dark Research bonus must stay within 0..30%');
      check(synSnap.voidResonance.neuralHeatStrainPct >= 0 && synSnap.voidResonance.neuralHeatStrainPct <= 15, 'Void Neural Heat strain must stay within 0..15%');
      check(typeof synSnap.digest.bossSummary === 'string' && synSnap.digest.bossSummary.length > 0, 'Cross-DLC digest bossSummary must be populated');
      check(typeof synSnap.digest.courtSummary === 'string' && synSnap.digest.courtSummary.length > 0, 'Cross-DLC digest courtSummary must be populated');
      check(typeof synSnap.digest.voidWardSummary === 'string' && synSnap.digest.voidWardSummary.length > 0, 'Cross-DLC digest voidWardSummary must be populated');
      check(mindSnap.saveBytes > 0 && mindSnap.saveBytes <= 850, `Sim Minds snapshot saveBytes must stay within <=850B (${mindSnap.saveBytes}B)`);
      check(typeof mindSnap.headline === 'string' && mindSnap.headline.length > 0, 'Sim Minds snapshot headline must be non-empty');
      check(typeof mindSnap.eraLabel === 'string' && mindSnap.eraLabel.length > 0, 'Sim Minds snapshot eraLabel must be non-empty');
      check(mindSnap.minds.length >= 3, `Sim Minds snapshot must track all adult colonists (got ${mindSnap.minds.length})`);
      check(mindSnap.minds.every((m) => m.progress >= 0 && m.progress <= 100), 'Every colonist life goal progress must be within 0..100');
      check(mindSnap.minds.every((m) => m.ambitionMoodModifier >= -6 && m.ambitionMoodModifier <= 8), 'Every colonist ambition mood modifier must stay within -6..+8');
      check(mindSnap.minds.every((m) => m.ambitionWorkModifier >= -0.10 && m.ambitionWorkModifier <= 0.14), 'Every colonist ambition work modifier must stay within -0.10..+0.14');
      check(mindSnap.factions.length === 4, 'Sim Minds snapshot must expose all 4 Organic Civic Factions');
      check(mindSnap.factions.every((f) => typeof f.label === 'string' && f.label.length > 0 && f.memberCount >= 0), 'All 4 Civic Faction rows must have plain-English labels and non-negative counts');
      check(mindSnap.factionTension >= 0 && mindSnap.factionTension <= 100, 'Sim Minds factionTension must be bounded 0..100');
      check(mindSnap.proposals.length >= 1, 'Sim Minds prose colony must retain resolved/active proposal history');
      check(typeof mindSnap.digest.ambitionSummary === 'string' && mindSnap.digest.ambitionSummary.length > 0, 'Sim Minds digest ambitionSummary must be populated');
      check(typeof mindSnap.digest.factionSummary === 'string' && mindSnap.digest.factionSummary.length > 0, 'Sim Minds digest factionSummary must be populated');
      check(typeof mindSnap.digest.councilSummary === 'string' && mindSnap.digest.councilSummary.length > 0, 'Sim Minds digest councilSummary must be populated');
      check(aiStream.thoughts.length >= 2, `Wave 68 prose colony must record live AI Mind thoughts (got ${aiStream.thoughts.length})`);
      check(aiStream.dialogues.length >= 4, `Wave 68 prose colony must record paired 2-way AI Mind dialogues (got ${aiStream.dialogues.length})`);
      check(aiStream.dialogues.every((d) => d.intent !== 'order'), 'Wave 68 AI Mind dialogues must never emit forbidden order intent');
      check(aiStream.dialogues.some((d) => d.intent === 'report'), 'Wave 68 AI Mind dialogues must emit report intent');
      check(aiStream.dialogues.some((d) => d.intent === 'approval'), 'Wave 68 AI Mind dialogues must emit approval intent');
      check(idleSynergyBytes > 0 && idleSynergyBytes <= 60, `Idle Cross-DLC save must stay <=60B (${idleSynergyBytes}B)`);
      check(idleSimMindsBytes > 0 && idleSimMindsBytes <= 60, `Idle Sim Minds save must stay <=60B (${idleSimMindsBytes}B)`);
      check(maxSynergyBytes <= 850 && maxSimMindsBytes <= 850, 'Populated Cross-DLC & Sim Minds compact payloads must stay <=850B');
      check(world1Day63LeBytes < 9600 && exoDay63LeBytes < 9600 && day300LeBytes < 9600, 'All Day-63/300 livingExpansion payloads must stay <9.6KB');
      check(day300SaveKb < 115, `Day-300 full save must stay <115KB (${day300SaveKb.toFixed(1)}KB)`);

      check(assertions >= 140, `Suite must verify >= 140 assertions (got ${assertions})`);
    }

    const passed = failures.length === 0;
    const summary = passed
      ? `Wave 68 Live Cross-DLC Synergy & Free-Thinking Individual Sim Minds Bridge verified (${assertions} assertions: Day 1-9 zero-touch isolated, Suite 61 care guard, idle crossDlcSynergy=${idleSynergyBytes}B <=60B, idle freeSimMinds=${idleSimMindsBytes}B <=60B, 3-tier unnerfed Mechanoid Boss chain Diabolus/Warqueen/Apocriton + Signal/Powerfocus/Nano chips + EMP adaptation anti-cheese + Waterskip psycast real Psyfocus/Heat + live squad/mech damage + zero-arbitrage wreckage salvage, Norland Court x Royalty x Ideology schism all 3 paid resolutions Moral Inquisition/Throne Edict/Honor Duel, Void Monolith x Ideology Dread/Fascination + 4d Psychic Ward Consecration, 8 Life Ambitions & 4 Civic Factions fulfillment joy +8 vs 6d restless drift -2..-6, era-aware proposals + multi-sim debates + atomic approve/defer/veto, 2-way AI Mind dialogues, 30Hz===60Hz parity, all 5 wire formats, full 28-32 char IDs, crossDlcSynergy=${maxSynergyBytes}B <=850B, freeSimMinds=${maxSimMindsBytes}B <=850B, World1 Day63 le=${world1Day63LeBytes}B <9.6KB, Exoplanet Day63 le=${exoDay63LeBytes}B <9.6KB, Day300 le=${day300LeBytes}B <9.6KB, Day300 save=${day300SaveKb.toFixed(1)}KB <115KB, 0 non-seeded RNG, 0 raw snake_case)`
      : `Wave 68 Live Synergy/SimMinds Bridge failed (${failures.length}): ${failures.slice(0, 6).join(' | ')}`;

    return { passed, assertions, summary };
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = origStorage;
  }
}

if (process.argv[1]?.includes('wave68LiveSynergySimMindsBridge.test')) {
  runWave68LiveSynergySimMindsBridgeTests().then((r) => {
    if (r.passed) {
      console.log(`PASS wave68LiveSynergySimMindsBridge (${r.assertions} assertions) — ${r.summary}`);
    } else {
      console.error(`FAIL wave68LiveSynergySimMindsBridge (${r.assertions} assertions) — ${r.summary}`);
      process.exit(1);
    }
  });
}
