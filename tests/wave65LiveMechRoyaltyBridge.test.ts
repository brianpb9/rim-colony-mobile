import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import {
  LIVE_EMP_DELIVERY_STEEL_COSTS,
  LIVE_MECH_CLUSTERS_MAX_SAVE_BYTES,
  LIVE_MECH_CLUSTERS_ORGANIC_COOLDOWN_DAYS,
  LIVE_MECH_CLUSTERS_ORGANIC_START_DAY,
  LIVE_MECH_CLUSTERS_START_DAY,
  LIVE_MORTAR_SHELL_SILVER_COST,
  LIVE_MORTAR_SHELL_STEEL_COST,
  LIVE_ROYALTY_PSYCASTS_MAX_SAVE_BYTES,
  LIVE_ROYALTY_PSYCASTS_START_DAY,
  assaultLiveMechanoidCluster,
  awardLiveImperialHonor,
  callLiveImperialPermit,
  castLiveTacticalPsycast,
  compactLivingExpansionMetadata,
  conductLiveBestowingCeremony,
  disassembleLiveMechWreckage,
  fireLiveEmpStrikeOnCluster,
  getLiveAiMindStream,
  getLiveMechanoidClustersSnapshot,
  getLiveRoyaltyPsycastsSnapshot,
  meditateLiveForPsyfocus,
  spawnLiveMechanoidCluster,
  stepLiveMechClustersDaily,
  stepLiveRoyaltyPsycastsDaily,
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
import {
  DEFOLIATOR_DAILY_EXPANSION_TILES,
  DEFOLIATOR_INITIAL_RADIUS_TILES,
  EMP_DELIVERY_CATALOG,
  MECHANOID_UNIT_CATALOG,
  PSYCHIC_SUPPRESSOR_MOOD_PENALTY,
  TOXIC_SPEWER_MOOD_PENALTY,
  createMechanoidClustersState,
  serializeMechanoidClustersForSave,
} from '../src/game/systems/rimworldMechanoidClusters';
import {
  IMPERIAL_PERMIT_CATALOG,
  IMPERIAL_PERMIT_COOLDOWN_DAYS,
  IMPERIAL_PERMIT_IDS,
  IMPERIAL_TITLE_CATALOG,
  MEDITATION_FOCUS_TYPES,
  PSYCAST_CATALOG,
  PSYCAST_IDS,
  PSYCHIC_COMA_MOOD_PENALTY,
  SILVER_PER_HONOR,
  createRimworldRoyaltyPsycastsState,
  evaluateImperialPermitEconomics,
  serializeRoyaltyPsycastsForSave,
} from '../src/game/systems/rimworldRoyaltyPsycasts';
import type { GameState, Pawn, Structure, StructureType } from '../src/game/types';

export interface Wave65LiveMechRoyaltyBridgeReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const RAW_SNAKE_PROSE_RE =
  /\b(?:auto_mortar|high_shield|low_shield|psychic_suppressor|defoliator_ship|toxic_spewer|centipede_blaster|proximity_activator|countdown_activator|proximity_breach|countdown_expired|combat_provocation|emp_provocation|emp_shell|emp_launcher|emp_grenade|direct_gunfire|mortar_barrage|melee_breach|combined_arms|prestige_armor|anima_tree|skip_teleport|berserk_pulse|imperial_food_drop|call_janissary_squad|orbital_salvo|tribute_silver|tribute_gold|tribute_relic|imperial_quest|royal_decree)\b/;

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

function makeMechRoyaltyColony(
  seed: number,
  day = 1,
  opts?: {
    crewCount?: number;
    armedElite?: boolean;
    withThroneRoom?: boolean;
    withMachining?: boolean;
  }
): { state: GameState; cx: number; cy: number; longIds: string[] } {
  const crew = generateStartingCrew('crashlanded', false);
  const s = createInitialGameState(
    `Wave65Test-${seed}`,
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
  s.hour = 10;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.gameTime = Math.max(1, (day - 1) * SECONDS_PER_DAY + 10 * (SECONDS_PER_DAY / 24));
  s.speed = 3;

  const targetCount = opts?.crewCount ?? 6;
  while (s.pawns.length < targetCount) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `col_17000000000${idx}_w65hero0${idx}`,
      name: `Vanguard ${idx}`,
      thoughts: [],
      memories: [],
    });
  }

  // Assign authentic 28-32 char uid('col') style IDs to verify zero ID truncation!
  const longIds: string[] = [];
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    const fullId = `col_1700000000${String(10 + i)}_w65unit${String(i + 1).padStart(2, '0')}`;
    p.id = fullId;
    longIds.push(fullId);
    p.dead = false;
    p.downed = false;
    p.hp = 100;
    p.maxHp = 100;
    p.bleeding = 0;
    p.mood = 76;
    p.targetMood = 76;
    p.food = 88;
    p.rest = 88;
    p.x = cx - 2 + i;
    p.y = cy;
    p.age = 30;
    p.illness = null;
    p.mentalBreakUntil = 0;
    p.mentalBreakType = null;
    p.thoughts = [];
    if (opts?.armedElite) {
      p.skills.shooting = 16;
      p.skills.melee = 14;
      p.skills.construction = 14;
      p.skills.intellectual = 14;
      p.weapon = 'charge_rifle';
      p.hasArmor = true;
      p.helmet = { id: `hlm_${i}`, kind: 'flak_helmet', quality: 'masterwork', condition: 100 };
    } else {
      p.skills.shooting = 8;
      p.skills.melee = 7;
      p.skills.construction = 8;
      p.skills.intellectual = 8;
      p.weapon = 'rifle';
      p.hasArmor = false;
      p.helmet = undefined;
    }
  }
  s.mayorId = s.pawns[0].id;
  s.pawns[0].isMayor = true;

  // Basic shelter + structures for Auto-Mortar structural pressure tests
  buildBoxRoom(s, cx - 10, cy + 4, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 8, cy + 6, 'bed');
  placeBuilt(s, cx - 7, cy + 6, 'lamp');
  placeBuilt(s, cx - 6, cy + 3, 'sandbag');
  placeBuilt(s, cx - 5, cy + 3, 'sandbag');
  placeBuilt(s, cx - 4, cy + 3, 'table');

  if (opts?.withMachining) {
    placeBuilt(s, cx - 8, cy + 5, 'machining_table');
  }

  if (opts?.withThroneRoom) {
    // Grand 8x7 stone-floor Throne Hall (interior 6x5 = 30 tiles) + Dream Dome + Masterwork Table + Sculptures
    buildBoxRoom(s, cx + 2, cy - 10, 8, 7, 'stone_wall', 'stone_floor');
    placeBuilt(s, cx + 5, cy - 7, 'dream_dome', 'masterwork');
    placeBuilt(s, cx + 4, cy - 7, 'table', 'masterwork');
    placeBuilt(s, cx + 6, cy - 7, 'lamp', 'masterwork');
    // Royal Bedroom (interior 5x4 = 20 tiles) with Masterwork Bed
    buildBoxRoom(s, cx - 10, cy - 10, 7, 6, 'stone_wall', 'stone_floor');
    placeBuilt(s, cx - 7, cy - 7, 'bed', 'masterwork');
    placeBuilt(s, cx - 6, cy - 7, 'lamp', 'masterwork');
    s.tiles[cy - 7][cx - 7].structure!.claimedBy = s.pawns[0].id;
    s.sculptures = [
      { id: 'sc_1', title: 'Golden Aquila', artist: 'Elena', quality: 'masterwork', beauty: 75, silverValue: 900, createdDay: 8 },
      { id: 'sc_2', title: 'Star Crown', artist: 'Elena', quality: 'masterwork', beauty: 75, silverValue: 900, createdDay: 9 },
    ];
    s.pawns[0].hasArmor = true;
    s.pawns[0].hasBionic = true;
    s.pawns[0].helmet = { id: 'crown_0', kind: 'flak_helmet', quality: 'masterwork', condition: 100 };
  }

  s.resources.wood = 260;
  s.resources.steel = 420;
  s.resources.stone = 180;
  s.resources.raw_food = 180;
  s.resources.meal = 90;
  s.resources.medicine = 18;
  s.resources.silver = 25000;
  s.resources.component = 24;

  markGridDirty(s);
  return { state: s, cx, cy, longIds };
}

function addHostileRaiders(s: GameState, count: number, cx: number, cy: number): Pawn[] {
  const base = s.pawns[0];
  const created: Pawn[] = [];
  for (let i = 0; i < count; i++) {
    const r: Pawn = {
      ...structuredClone(base),
      id: `raider_w65_${i + 1}`,
      name: `Pirate Gunner ${i + 1}`,
      faction: 'raider',
      x: cx + 8 + i,
      y: cy + 2,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      fleeing: false,
      inCover: true,
      weapon: 'rifle',
      attackCooldown: 0,
      idleWaitUntil: 0,
      repathCooldown: 0,
      mentalBreakType: null,
      mentalBreakUntil: 0,
      thoughts: [],
      memories: [],
    };
    s.pawns.push(r);
    created.push(r);
  }
  return created;
}

export async function runWave65LiveMechRoyaltyBridgeTests(): Promise<Wave65LiveMechRoyaltyBridgeReport> {
  const failures: string[] = [];
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) failures.push(msg);
  };

  const origStorage = (globalThis as { localStorage?: Storage }).localStorage;
  const memStorage = createMemoryStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memStorage;

  let maxMechBytes = 0;
  let maxRoyaltyBytes = 0;
  let world1Day63LeBytes = 0;
  let exoDay63LeBytes = 0;
  let day300LeBytes = 0;
  let day300SaveKb = 0;

  try {
    // =========================================================================
    // 1. Strict Day 1-9 Zero-Touch Isolation, Day 10-13 Organic Silence & Suite 61 Care Guard
    // =========================================================================
    {
      check(LIVE_MECH_CLUSTERS_START_DAY === 10, 'LIVE_MECH_CLUSTERS_START_DAY must equal 10');
      check(LIVE_MECH_CLUSTERS_ORGANIC_START_DAY === 14, 'Organic dormant Mechanoid Cluster must unlock on Day 14');
      check(LIVE_MECH_CLUSTERS_ORGANIC_COOLDOWN_DAYS === 10, 'Organic cluster cooldown must be >= 10 days');
      check(LIVE_MECH_CLUSTERS_MAX_SAVE_BYTES === 850, 'mechClusters save budget must equal 850 B');
      check(LIVE_ROYALTY_PSYCASTS_START_DAY === 10, 'LIVE_ROYALTY_PSYCASTS_START_DAY must equal 10');
      check(LIVE_ROYALTY_PSYCASTS_MAX_SAVE_BYTES === 850, 'royaltyPsycasts save budget must equal 850 B');

      const { state: early } = makeMechRoyaltyColony(65001, 1);
      const steelBefore = early.resources.steel;
      const compBefore = early.resources.component;
      const silverBefore = early.resources.silver;
      const mealBefore = early.resources.meal;

      for (let d = 1; d <= 9; d++) {
        early.day = d;
        early.gameTime = d * SECONDS_PER_DAY;
        check(stepLiveMechClustersDaily(early) === null, `Day ${d} stepLiveMechClustersDaily must return null`);
        check(stepLiveRoyaltyPsycastsDaily(early) === null, `Day ${d} stepLiveRoyaltyPsycastsDaily must return null`);
        stepLiveRuntimeBridge(early, 0.1);
        check(getLe(early)?.mechClusters === undefined, `Day ${d} must NOT create livingExpansion.mechClusters`);
        check(getLe(early)?.royaltyPsycasts === undefined, `Day ${d} must NOT create livingExpansion.royaltyPsycasts`);
      }

      check(
        early.resources.steel === steelBefore &&
          early.resources.component === compBefore &&
          early.resources.silver === silverBefore &&
          early.resources.meal === mealBefore,
        'Days 1-9 must never mutate steel, components, silver, or meals'
      );

      // Zero-mutation Day 5 snapshots & locked explicit APIs
      early.day = 5;
      const beforeEarlyJson = JSON.stringify(early);
      const mSnap = getLiveMechanoidClustersSnapshot(early);
      const rSnap = getLiveRoyaltyPsycastsSnapshot(early);
      check(JSON.stringify(early) === beforeEarlyJson, 'Day 5 snapshots must perform ZERO mutations');
      check(!mSnap.initialized && !mSnap.unlocked && mSnap.unlockDay === 10, 'Day 5 mech snapshot must report unlocked=false');
      check(!rSnap.initialized && !rSnap.unlocked && rSnap.unlockDay === 10, 'Day 5 royalty snapshot must report unlocked=false');

      check(!spawnLiveMechanoidCluster(early).ok, 'Day 5 spawnLiveMechanoidCluster must reject cleanly');
      check(!fireLiveEmpStrikeOnCluster(early).ok, 'Day 5 fireLiveEmpStrikeOnCluster must reject cleanly');
      check(!assaultLiveMechanoidCluster(early).ok, 'Day 5 assaultLiveMechanoidCluster must reject cleanly');
      check(!disassembleLiveMechWreckage(early).ok, 'Day 5 disassembleLiveMechWreckage must reject cleanly');
      check(!awardLiveImperialHonor(early, { amount: 500 }).ok, 'Day 5 awardLiveImperialHonor must reject cleanly');
      check(!conductLiveBestowingCeremony(early).ok, 'Day 5 conductLiveBestowingCeremony must reject cleanly');
      check(!meditateLiveForPsyfocus(early, { hours: 2 }).ok, 'Day 5 meditateLiveForPsyfocus must reject cleanly');
      check(!castLiveTacticalPsycast(early, { psycastId: 'stun' }).ok, 'Day 5 castLiveTacticalPsycast must reject cleanly');
      check(!callLiveImperialPermit(early, { permitId: 'imperial_food_drop' }).ok, 'Day 5 callLiveImperialPermit must reject cleanly');
      check(
        getLe(early)?.mechClusters === undefined && getLe(early)?.royaltyPsycasts === undefined,
        'Locked Day 5 action calls must NOT create mechClusters or royaltyPsycasts'
      );

      // Suite 61 s.care.active silence guard on Day 14
      const { state: careCol } = makeMechRoyaltyColony(65002, 14);
      careCol.care = {
        active: {
          kind: 'trader',
          startedAt: careCol.gameTime,
          lastBeatAt: careCol.gameTime,
        } as NonNullable<GameState['care']>['active'],
      } as GameState['care'];
      check(stepLiveMechClustersDaily(careCol) === null, 'Suite 61 s.care.active must silence stepLiveMechClustersDaily');
      check(stepLiveRoyaltyPsycastsDaily(careCol) === null, 'Suite 61 s.care.active must silence stepLiveRoyaltyPsycastsDaily');
      check(getLe(careCol)?.mechClusters === undefined && getLe(careCol)?.royaltyPsycasts === undefined, 'Suite 61 silenced step must write 0 bytes');

      // Days 10-13: zero organic Mechanoid Cluster spawns before Day 14!
      const { state: d10to13 } = makeMechRoyaltyColony(65003, 10);
      for (let d = 10; d <= 13; d++) {
        d10to13.day = d;
        d10to13.gameTime = d * SECONDS_PER_DAY;
        const r = stepLiveMechClustersDaily(d10to13);
        check(Boolean(r) && r!.organicClusterSpawnedId === null, `Day ${d} (< Day 14) must NEVER fire organic Mechanoid Cluster`);
      }
      check(getLiveMechanoidClustersSnapshot(d10to13).clusters.length === 0, 'Days 10-13 must have 0 organic clusters');
    }

    // =========================================================================
    // 2. Mechanoid Clusters: All 6 Buildings, Unnerfed Auras/Auto-Mortar/Defoliator,
    //    Countdown/Proximity Wake & Day 14+ Organic Dormant Cluster
    // =========================================================================
    {
      const { state: mc } = makeMechRoyaltyColony(65004, 14, { withMachining: true });
      const sp = spawnLiveMechanoidCluster(mc, {
        id: 'mc_full_test',
        name: 'Iron Spire Bastion',
        status: 'dormant',
        hasProximityActivator: true,
        proximityRadiusTiles: 9,
        hasCountdownActivator: true,
        countdownDaysRemaining: 2,
        buildings: [
          'auto_mortar',
          'high_shield',
          'low_shield',
          'psychic_suppressor',
          'defoliator_ship',
          'toxic_spewer',
        ],
        units: ['pikeman', 'scyther', 'lancer', 'centipede_blaster'],
      });
      check(sp.ok && sp.clusterId === 'mc_full_test' && sp.status === 'dormant', 'spawnLiveMechanoidCluster must spawn dormant cluster cleanly');
      check(sp.buildingCount === 6 && sp.unitCount === 4, 'Spawned cluster must retain all 6 structures and 4 unnerfed mechanoids');
      check(sp.saveBytes > 0 && sp.saveBytes <= LIVE_MECH_CLUSTERS_MAX_SAVE_BYTES, `mechClusters save payload must stay <= 850 B (got ${sp.saveBytes}B)`);
      maxMechBytes = Math.max(maxMechBytes, sp.saveBytes);

      // Psychic Suppressor (-10) & Toxic Spewer (-6) thoughts immediately active
      check(
        mc.pawns[0].thoughts.some((t) => t.id === 'rw_mech_psychic_suppressor' && t.moodDelta === PSYCHIC_SUPPRESSOR_MOOD_PENALTY),
        `Psychic Suppressor must attach live ${PSYCHIC_SUPPRESSOR_MOOD_PENALTY} mood thought onto colonists`
      );
      check(
        mc.pawns[0].thoughts.some((t) => t.id === 'rw_mech_toxic_spewer' && t.moodDelta === TOXIC_SPEWER_MOOD_PENALTY),
        `Toxic Spewer must attach live ${TOXIC_SPEWER_MOOD_PENALTY} mood thought onto colonists`
      );

      // Step Day 15 (countdown 2 -> 1, Defoliator expands +2.5t/d: 4.0 -> 6.5)
      mc.day = 15;
      mc.gameTime = 15 * SECONDS_PER_DAY;
      const d15 = stepLiveMechClustersDaily(mc)!;
      check(
        Boolean(d15) &&
          Math.abs(d15.defoliatorMaxRadiusTiles - (DEFOLIATOR_INITIAL_RADIUS_TILES + DEFOLIATOR_DAILY_EXPANSION_TILES)) < 0.05,
        `Defoliator Ship must expand +2.5 tiles/day (got ${d15?.defoliatorMaxRadiusTiles})`
      );
      check(d15.autoMortarShellsLanded === 0, 'Dormant cluster Auto-Mortar must NOT fire before awakening');

      // Step Day 16 (countdown 1 -> 0 -> wakes cluster! Awakened Auto-Mortar fires unnerfed shell & damages live colony structure!)
      mc.day = 16;
      mc.gameTime = 16 * SECONDS_PER_DAY;
      const d16 = stepLiveMechClustersDaily(mc)!;
      check(
        d16.wokenClusterIds.includes('mc_full_test') &&
          d16.autoMortarShellsLanded >= 1 &&
          d16.liveStructuresDamaged >= 1 &&
          d16.liveStructureHpLost > 0,
        `Countdown expiry must awaken cluster and Auto-Mortar must damage live structures (shells=${d16.autoMortarShellsLanded}, hpLost=${d16.liveStructureHpLost})`
      );
      check(
        Math.abs(d16.defoliatorMaxRadiusTiles - (DEFOLIATOR_INITIAL_RADIUS_TILES + DEFOLIATOR_DAILY_EXPANSION_TILES * 2)) < 0.05,
        `Defoliator radius after 2 days must be 9.0 tiles (got ${d16.defoliatorMaxRadiusTiles})`
      );

      // Day 14+ organic dormant Mechanoid Cluster deterministic spawn & >= 10d cooldown
      const { state: orgCol } = makeMechRoyaltyColony(65005, 10, { armedElite: true });
      let orgSpawnDay = 0;
      for (let d = 10; d <= 36; d++) {
        orgCol.day = d;
        orgCol.gameTime = d * SECONDS_PER_DAY;
        const r = stepLiveMechClustersDaily(orgCol);
        if (r?.organicClusterSpawnedId) {
          orgSpawnDay = d;
          check(d >= LIVE_MECH_CLUSTERS_ORGANIC_START_DAY, 'Organic dormant cluster must never spawn before Day 14');
          const snap = getLiveMechanoidClustersSnapshot(orgCol);
          const orgCluster = snap.clusters.find((c) => c.id === r.organicClusterSpawnedId);
          check(
            Boolean(orgCluster && orgCluster.status === 'dormant' && orgCluster.hasProximityActivator && orgCluster.hasCountdownActivator),
            'Organic cluster must spawn dormant with Proximity & Countdown activators'
          );
          break;
        }
      }
      check(orgSpawnDay >= 14, 'Organic dormant Mechanoid Cluster must spawn deterministically on Day 14+ frontier runs');
    }

    // =========================================================================
    // 3. Paid EMP Strikes + EMP Adaptation Anti-Cheese, Unnerfed Squad Assault
    //    (Full 32-Char Colonist IDs + Real Wound Risk), & Zero-Arbitrage Salvage
    // =========================================================================
    {
      const { state: tac, longIds } = makeMechRoyaltyColony(65006, 14, {
        armedElite: true,
        withMachining: true,
      });
      spawnLiveMechanoidCluster(tac, {
        id: 'mc_tac_1',
        name: 'Cobalt Siege Drop',
        status: 'dormant',
        buildings: ['auto_mortar', 'high_shield', 'low_shield', 'psychic_suppressor'],
        units: ['pikeman', 'scyther', 'lancer'],
      });

      // 3A. EMP shortfall atomic rollback (steel, component, silver)
      const saveSteel = tac.resources.steel;
      const saveComp = tac.resources.component ?? 0;
      const saveSilver = tac.resources.silver;
      tac.resources.component = 0;
      const empFail = fireLiveEmpStrikeOnCluster(tac, { clusterId: 'mc_tac_1', deliveryMode: 'emp_shell' });
      check(
        !empFail.ok &&
          empFail.steelDeducted === 0 &&
          empFail.componentsDeducted === 0 &&
          empFail.silverDeducted === 0 &&
          tac.resources.steel === saveSteel &&
          tac.resources.silver === saveSilver,
        'EMP strike with 0 components must reject cleanly with 100% atomic rollback'
      );
      tac.resources.component = saveComp;

      // 3B. Shield interception before EMP (High Shield blocks mortar barrage; Low Shield blocks direct gunfire)
      const mortShortSteel = tac.resources.steel;
      tac.resources.steel = 5;
      const mortFail = assaultLiveMechanoidCluster(tac, {
        clusterId: 'mc_tac_1',
        tactic: 'mortar_barrage',
        mortarShellsToFire: 2,
      });
      check(!mortFail.ok && tac.resources.steel === 5 && mortFail.steelDeducted === 0, 'Mortar barrage shortfall must rollback cleanly');
      tac.resources.steel = mortShortSteel;

      const shieldTest = assaultLiveMechanoidCluster(tac, {
        clusterId: 'mc_tac_1',
        tactic: 'mortar_barrage',
        mortarShellsToFire: 2,
      });
      check(
        shieldTest.ok &&
          shieldTest.highShieldBlockedDamage > 0 &&
          shieldTest.steelDeducted === 2 * LIVE_MORTAR_SHELL_STEEL_COST &&
          shieldTest.silverDeducted === 2 * LIVE_MORTAR_SHELL_SILVER_COST,
        `Operational High Shield must intercept mortar barrage (blocked=${shieldTest.highShieldBlockedDamage})`
      );

      // 3C. Paid EMP Strike: deducts real steel/component/silver, pops High & Low Shields, pauses Auto-Mortar, stuns mechs!
      const steelPreEmp = tac.resources.steel;
      const compPreEmp = tac.resources.component ?? 0;
      const silverPreEmp = tac.resources.silver;
      const emp1 = fireLiveEmpStrikeOnCluster(tac, {
        clusterId: 'mc_tac_1',
        deliveryMode: 'emp_shell',
        shooterPawnId: longIds[0],
      });
      check(
        emp1.ok &&
          emp1.steelDeducted === LIVE_EMP_DELIVERY_STEEL_COSTS.emp_shell &&
          emp1.componentsDeducted === EMP_DELIVERY_CATALOG.emp_shell.costComponents &&
          emp1.silverDeducted === EMP_DELIVERY_CATALOG.emp_shell.costSilver &&
          tac.resources.steel === steelPreEmp - emp1.steelDeducted &&
          tac.resources.component === compPreEmp - emp1.componentsDeducted &&
          tac.resources.silver === silverPreEmp - emp1.silverDeducted,
        'EMP strike must deduct exact steel, component, and silver from colony stockpiles'
      );
      check(
        emp1.highShieldsPopped >= 1 && emp1.lowShieldsPopped >= 1 && emp1.autoMortarsPaused >= 1 && emp1.stunnedUnitIds.length >= 3,
        `EMP shell must pop High/Low Shields, pause Auto-Mortar, and stun mechanoids (stunned=${emp1.stunnedUnitIds.length})`
      );

      // 3D. EMP Adaptation Anti-Cheese: immediate 2nd EMP strike resisted by adapted mechs!
      const emp2 = fireLiveEmpStrikeOnCluster(tac, {
        clusterId: 'mc_tac_1',
        deliveryMode: 'emp_launcher',
        shooterPawnId: longIds[0],
      });
      check(
        emp2.ok && emp2.adaptedResistedUnitIds.length >= 3 && emp2.stunnedUnitIds.length === 0,
        `EMP Adaptation anti-cheese must resist repeat stun (adapted=${emp2.adaptedResistedUnitIds.length}, stunned=${emp2.stunnedUnitIds.length})`
      );

      // 3E. Unnerfed Squad Assault with REAL wound/downed risk & FULL 28+ char uid('col') ID preservation!
      // Step 2 days so EMP stun expires and unnerfed mechanoids actively retaliate against a light-armored squad!
      const { state: riskCol, longIds: riskIds } = makeMechRoyaltyColony(65007, 14, {
        armedElite: false,
        withMachining: true,
      });
      spawnLiveMechanoidCluster(riskCol, {
        id: 'mc_risk_1',
        status: 'awakened',
        buildings: ['psychic_suppressor'],
        units: ['scyther', 'lancer', 'centipede_blaster'],
      });
      const riskAssault = assaultLiveMechanoidCluster(riskCol, {
        clusterId: 'mc_risk_1',
        tactic: 'combined_arms',
        colonistIds: riskIds.slice(0, 4),
        rounds: 3,
      });
      check(
        riskAssault.ok && riskAssault.totalColonistDamageTaken > 0,
        `Unnerfed mechanoid squad assault must inflict genuine wound risk (dmg=${riskAssault.totalColonistDamageTaken})`
      );
      const woundedLivePawn = riskCol.pawns.find((p) => p.hp < 100 || p.downed || p.dead);
      check(Boolean(woundedLivePawn), 'Squad assault damage must apply directly to live Pawn HP/downed state');
      const riskSnap = getLiveMechanoidClustersSnapshot(riskCol);
      check(
        riskSnap.recentInjuries.length >= 1 &&
          riskSnap.recentInjuries.every((inj) => inj.colonistId.length >= 24 && riskIds.includes(inj.colonistId)),
        `Injury log must preserve FULL 24-32 char uid('col') colonist IDs (got ${riskSnap.recentInjuries[0]?.colonistId})`
      );
      maxMechBytes = Math.max(maxMechBytes, riskSnap.saveBytes);
      check(riskSnap.saveBytes <= LIVE_MECH_CLUSTERS_MAX_SAVE_BYTES, `Risk assault payload must stay <= 850 B (got ${riskSnap.saveBytes}B)`);

      // 3F. Clear cluster with elite squad -> creates wreckages -> clears Psychic Suppressor thought!
      let clearedNow = false;
      for (let wave = 0; wave < 4 && !clearedNow; wave++) {
        // Restore HP between waves only so our 6 elite fighters can finish the cluster test cleanly
        for (const p of tac.pawns) {
          p.hp = 100;
          p.downed = false;
          p.dead = false;
        }
        const aRes = assaultLiveMechanoidCluster(tac, {
          clusterId: 'mc_tac_1',
          tactic: 'combined_arms',
          colonistIds: longIds.slice(0, 6),
          rounds: 4,
        });
        if (aRes.clusterCleared) clearedNow = true;
      }
      check(clearedNow, 'Armed colony strike squad must be able to clear the Mechanoid Cluster after EMP breach');
      check(
        !tac.pawns[0].thoughts.some((t) => t.id === 'rw_mech_psychic_suppressor'),
        'Destroying Psychic Suppressor must remove the -10 mood thought from live colonists'
      );

      // 3G. Paid Zero-Arbitrage Salvage Disassembly (deducts silver, credits steel & component into s.resources!)
      const preSalvageSnap = getLiveMechanoidClustersSnapshot(tac);
      const pendingWreck = preSalvageSnap.wreckages.find((w) => !w.disassembled);
      check(Boolean(pendingWreck), 'Defeated mechanoids must produce pending wreckage hulks');

      // Shortfall rollback
      const prevSilv = tac.resources.silver;
      const prevStl = tac.resources.steel;
      const prevCmp = tac.resources.component ?? 0;
      tac.resources.silver = 0;
      const salvFail = disassembleLiveMechWreckage(tac, pendingWreck!.id);
      check(
        !salvFail.ok && salvFail.steelCredited === 0 && tac.resources.steel === prevStl && tac.resources.component === prevCmp,
        'Salvage disassembly with 0 silver must reject with 0 salvage credited'
      );
      tac.resources.silver = prevSilv;

      // Paid disassembly
      const expectedFee = MECHANOID_UNIT_CATALOG[pendingWreck!.unitType].salvage.disassemblyToolingSilver;
      const salvOk = disassembleLiveMechWreckage(tac, { wreckageId: pendingWreck!.id, crafterPawnId: longIds[0] });
      check(
        salvOk.ok &&
          salvOk.silverDeducted === expectedFee &&
          tac.resources.silver === prevSilv - expectedFee &&
          salvOk.steelCredited > 0 &&
          tac.resources.steel === prevStl + salvOk.steelCredited &&
          tac.resources.component === prevCmp + salvOk.componentsCredited &&
          Boolean(salvOk.arbitrageAudit?.valid),
        `Paid salvage must deduct ${expectedFee} silver, credit real steel/component, and pass zero-arbitrage audit (steel=+${salvOk.steelCredited}, comp=+${salvOk.componentsCredited})`
      );
      check(!disassembleLiveMechWreckage(tac, pendingWreck!.id).ok, 'Double disassembly of same wreckage must reject cleanly');
      maxMechBytes = Math.max(maxMechBytes, salvOk.saveBytes);
    }

    // =========================================================================
    // 4. Royalty Imperial Titles (Yeoman..Count), Throne/Bed/Crown Thoughts,
    //    5 Meditation Focuses, All 8 Tactical Psycasts, Psychic Coma & 3 Permits
    // =========================================================================
    {
      // 4A. Bare colony without Throne Room -> paid tribute -> Yeoman -> Royal Discontent (-4)!
      const { state: bareRoy, longIds: bareIds } = makeMechRoyaltyColony(65008, 12, {
        withThroneRoom: false,
      });
      const nobleId = bareIds[0];

      // Silver shortfall rollback
      const startSilver = bareRoy.resources.silver;
      bareRoy.resources.silver = 100;
      const shortHon = awardLiveImperialHonor(bareRoy, { colonistId: nobleId, source: 'tribute_silver', amount: 500 });
      check(!shortHon.ok && shortHon.silverDeducted === 0 && bareRoy.resources.silver === 100, 'Tribute silver shortfall must rollback atomically');
      bareRoy.resources.silver = startSilver;

      // Sub-threshold offer (< 250 silver)
      const tinyHon = awardLiveImperialHonor(bareRoy, { colonistId: nobleId, source: 'tribute_silver', amount: 120 });
      check(!tinyHon.ok && tinyHon.silverDeducted === 0 && bareRoy.resources.silver === startSilver, 'Sub-250 silver tribute must reject with 0 silver spent');

      // Real paid Silver tribute -> +6 Honor (1500 Silver)
      const paidHon = awardLiveImperialHonor(bareRoy, { colonistId: nobleId, source: 'tribute_silver', amount: 1500 });
      check(
        paidHon.ok &&
          paidHon.honorGained === 6 &&
          paidHon.silverDeducted === 6 * SILVER_PER_HONOR &&
          bareRoy.resources.silver === startSilver - 1500 &&
          paidHon.colonistId === nobleId,
        `Paid 1500 silver tribute must award +6 Honor and preserve full 32-char ID (got ${paidHon.honorGained})`
      );

      // Verified completed Imperial Quest Honor + duplicate claim guard
      const uncompQ = awardLiveImperialHonor(bareRoy, {
        colonistId: nobleId,
        source: 'imperial_quest',
        questId: 'iq_w65_1',
        questDifficulty: 'moderate',
        questCompleted: false,
      });
      check(!uncompQ.ok, 'Uncompleted Imperial quest must award 0 Honor');
      const compQ = awardLiveImperialHonor(bareRoy, {
        colonistId: nobleId,
        source: 'imperial_quest',
        questId: 'iq_w65_1',
        questTitle: 'Imperial Courier Escort',
        questDifficulty: 'moderate',
        questCompleted: true,
      });
      check(compQ.ok && compQ.honorGained === 4 && compQ.honorTotal === 10, 'Completed Imperial quest must award +4 Honor');
      const dupQ = awardLiveImperialHonor(bareRoy, {
        colonistId: nobleId,
        source: 'imperial_quest',
        questId: 'iq_w65_1',
        questDifficulty: 'moderate',
        questCompleted: true,
      });
      check(!dupQ.ok, 'Duplicate Imperial quest Honor claim must be rejected');

      // Bestow Yeoman on bare colony -> authentic Royal Discontent (-4)!
      const yCer = conductLiveBestowingCeremony(bareRoy, nobleId);
      check(
        yCer.ok &&
          yCer.newTitle === 'yeoman' &&
          yCer.newPsylinkLevel === 1 &&
          yCer.honorSpent === IMPERIAL_TITLE_CATALOG.yeoman.honorCost,
        'Bestowing Ceremony must ascend colonist to Yeoman (Psylink Lv 1) for 6 Honor'
      );
      check(
        bareRoy.pawns[0].thoughts.some((t) => t.id === 'rw_royal_discontent' && t.moodDelta === -4),
        'Titled Yeoman without a Throne Room must receive live -4 Royal Discontent thought'
      );

      // 4B. Full Grand Court colony -> ascend Yeoman..Count (+6..+14 Majesty), 5 Focuses, 8 Psycasts, Coma & 3 Permits!
      const { state: roy, cx, cy, longIds: royIds } = makeMechRoyaltyColony(65009, 12, {
        withThroneRoom: true,
        armedElite: true,
      });
      const countId = royIds[0];

      // Pay enough real Silver for full Yeoman..Count ladder (66 Honor = 16,500 Silver) + emergency Honor reserve (16 Honor = 4,000 Silver)
      const tribAll = awardLiveImperialHonor(roy, {
        colonistId: countId,
        source: 'tribute_silver',
        amount: 82 * SILVER_PER_HONOR,
      });
      check(tribAll.ok && tribAll.honorGained === 82 && tribAll.silverDeducted === 82 * SILVER_PER_HONOR, 'Large paid tribute must deduct exact Silver and award 82 Honor');

      // Step 1: Yeoman on real grid Throne Room + Royal Bed + Crown -> Royal Majesty (+6)!
      const c1 = conductLiveBestowingCeremony(roy, countId);
      check(c1.ok && c1.newTitle === 'yeoman' && c1.courtEvaluation?.statusLabel === 'Royal Majesty', 'Grid-built grand Throne Room + Crown must grant Yeoman Royal Majesty (+6)');
      check(
        roy.pawns[0].thoughts.some((t) => t.id === 'rw_royal_majesty' && t.moodDelta === 6),
        'Satisfied Yeoman Throne Room must attach live +6 rw_royal_majesty thought'
      );

      // Ascend Acolyte -> Knight -> Praetor -> Baron -> Count (with full Count court suite)
      const expectedLadder = ['acolyte', 'knight', 'praetor', 'baron', 'count'] as const;
      for (const expectedRank of expectedLadder) {
        const res = conductLiveBestowingCeremony(roy, {
          colonistId: countId,
          courtRooms: {
            hasThrone: true,
            throneRoomImpressiveness: 95,
            throneRoomAreaTiles: 80,
            hasRoyalBed: true,
            bedroomImpressiveness: 92,
            bedroomAreaTiles: 42,
          },
          wearingCrown: true,
          wearingPrestigeArmor: true,
        });
        check(
          res.ok && res.newTitle === expectedRank && res.newPsylinkLevel === IMPERIAL_TITLE_CATALOG[expectedRank].psylinkLevel,
          `Bestowing Ceremony must ascend cleanly to ${expectedRank} (Lv ${IMPERIAL_TITLE_CATALOG[expectedRank].psylinkLevel})`
        );
      }
      check(
        roy.pawns[0].thoughts.some((t) => t.id === 'rw_royal_majesty' && t.moodDelta === 14),
        'Satisfied Count Imperial Court must grant live +14 Royal Majesty thought'
      );

      // 4C. All 5 Meditation Focuses
      for (const focusType of MEDITATION_FOCUS_TYPES) {
        const mRes = meditateLiveForPsyfocus(roy, {
          colonistId: countId,
          focusType,
          hours: 2,
        });
        check(mRes.ok && mRes.focusType === focusType && mRes.psyfocusAfter > 0, `Meditation focus ${focusType} must succeed and build Psyfocus`);
        if (focusType === 'throne') {
          check(mRes.throneBonusPct === 50, `Count satisfied Throne Room must grant +50% Throne Meditation bonus (got ${mRes.throneBonusPct}%)`);
        }
      }
      // Top up Psyfocus to 100% before casting all 8 psycasts
      meditateLiveForPsyfocus(roy, { colonistId: countId, focusType: 'throne', hours: 8 });

      // 4D. All 8 Tactical Psycasts on real live fires & hostile raiders (ZERO base enemy stat nerfs!)
      // Light 4 fire tiles for Waterskip
      roy.tiles[cy + 1][cx + 4].fire = 0.85;
      roy.tiles[cy + 1][cx + 5].fire = 0.85;
      roy.tiles[cy + 2][cx + 4].fire = 0.75;
      roy.tiles[cy + 2][cx + 5].fire = 0.75;

      const raiders = addHostileRaiders(roy, 4, cx, cy);
      const raiderBaseMaxHps = raiders.map((r) => r.maxHp);
      const raiderBaseWeapons = raiders.map((r) => r.weapon);

      const wsRes = castLiveTacticalPsycast(roy, {
        colonistId: countId,
        psycastId: 'waterskip',
        targetKind: 'area',
        targetX: cx + 4,
        targetY: cy + 1,
      });
      check(
        wsRes.ok &&
          wsRes.liveFiresExtinguished === 4 &&
          roy.tiles[cy + 1][cx + 4].fire === 0 &&
          roy.tiles[cy + 2][cx + 5].fire === 0,
        `Waterskip must extinguish live burning tiles (extinguished=${wsRes.liveFiresExtinguished})`
      );

      // Cast Stun, Burden, Beckon, Smokepop, Skip Teleport, Invisibility, Berserk Pulse
      const stunRes = castLiveTacticalPsycast(roy, { colonistId: countId, psycastId: 'stun', targetKind: 'hostile', targetPawnId: raiders[0].id });
      check(stunRes.ok && stunRes.liveHostilesAffected === 1 && raiders[0].attackCooldown >= 4, 'Stun must halt live hostile raider');

      const burdenRes = castLiveTacticalPsycast(roy, { colonistId: countId, psycastId: 'burden', targetKind: 'hostile', targetPawnId: raiders[1].id });
      check(burdenRes.ok && burdenRes.liveHostilesAffected === 1 && burdenRes.effect?.hostileMoveSpeedMultiplier === 0.5, 'Burden must halve hostile speed temporarily');

      const beckonRes = castLiveTacticalPsycast(roy, { colonistId: countId, psycastId: 'beckon', targetKind: 'hostile', targetPawnId: raiders[2].id });
      check(beckonRes.ok && beckonRes.liveHostilesAffected === 1 && !raiders[2].inCover, 'Beckon must pull entrenched hostile out of cover');

      const smokeRes = castLiveTacticalPsycast(roy, { colonistId: countId, psycastId: 'smokepop', targetKind: 'area', targetX: cx, targetY: cy });
      check(smokeRes.ok && smokeRes.effect?.blocksTurretLockOn === true, 'Smokepop must block turret lock-on and grant concealment');

      const skipRes = castLiveTacticalPsycast(roy, {
        colonistId: countId,
        psycastId: 'skip_teleport',
        targetKind: 'hostile',
        targetPawnId: raiders[3].id,
        fromPos: { x: raiders[3].x, y: raiders[3].y },
        toPos: { x: cx + 3, y: cy + 1 },
      });
      check(skipRes.ok && raiders[3].x === cx + 3 && raiders[3].y === cy + 1, 'Skip Teleport must blink target to destination tile');

      // Step 1 day to cool neural heat cleanly before high-heat Lv 5/6 casts
      roy.day += 1;
      roy.gameTime = roy.day * SECONDS_PER_DAY;
      stepLiveRoyaltyPsycastsDaily(roy);
      meditateLiveForPsyfocus(roy, { colonistId: countId, focusType: 'throne', hours: 6 });

      const invisRes = castLiveTacticalPsycast(roy, { colonistId: countId, psycastId: 'invisibility', targetKind: 'self' });
      check(invisRes.ok && invisRes.effect?.untargetableStealth === true, 'Invisibility must cloak psycaster cleanly');

      const berserkRes = castLiveTacticalPsycast(roy, { colonistId: countId, psycastId: 'berserk_pulse', targetKind: 'hostile', targetCount: 3 });
      check(
        berserkRes.ok && berserkRes.liveHostilesAffected >= 3 && raiders[0].mentalBreakType === 'berserk',
        `Berserk Pulse must turn clustered raiders berserk (affected=${berserkRes.liveHostilesAffected})`
      );

      // Verify ZERO permanent base enemy stat nerfs across all 8 psycasts!
      check(
        raiders.every((r, idx) => r.maxHp === raiderBaseMaxHps[idx] && r.weapon === raiderBaseWeapons[idx]),
        'All 8 Tactical Psycasts must NEVER nerf base hostile raider maxHp or weapons'
      );

      // 4E. Neural Heat Safety Limiter & Psychic Coma Overload + Daily Recovery!
      // Push heat near cap then test limiter vs intentional overload
      const blockedLim = castLiveTacticalPsycast(roy, {
        colonistId: countId,
        psycastId: 'berserk_pulse',
        targetKind: 'hostile',
        enforceHeatLimiter: true,
      });
      // If first berserk didn't hit cap yet (Count maxHeat = 140), cast once more with limiter off, then test limiter & overload
      if (blockedLim.ok) {
        const blockedLim2 = castLiveTacticalPsycast(roy, {
          colonistId: countId,
          psycastId: 'berserk_pulse',
          targetKind: 'hostile',
          enforceHeatLimiter: true,
        });
        check(!blockedLim2.ok, 'Neural Heat safety limiter must block overload cast cleanly');
      } else {
        check(!blockedLim.ok, 'Neural Heat safety limiter must block overload cast cleanly');
      }

      const overloadRes = castLiveTacticalPsycast(roy, {
        colonistId: countId,
        psycastId: 'berserk_pulse',
        targetKind: 'hostile',
        enforceHeatLimiter: false,
      });
      check(
        overloadRes.ok &&
          overloadRes.entropyOverload &&
          overloadRes.psychicHeatstrokeTriggered &&
          overloadRes.psychicComaTriggered &&
          overloadRes.psychicComaDays >= 2,
        `Exceeding maxNeuralHeat must trigger Psychic Heatstroke & Psychic Coma (days=${overloadRes.psychicComaDays})`
      );
      check(
        roy.pawns[0].downed &&
          roy.pawns[0].thoughts.some((t) => t.id === 'rw_psychic_coma' && t.moodDelta === PSYCHIC_COMA_MOOD_PENALTY),
        'Psychic Coma must down the live psycaster and apply -12 rw_psychic_coma thought'
      );

      // Step days until Psychic Coma recovers
      let comaRecovered = false;
      for (let step = 0; step < 5; step++) {
        roy.day += 1;
        roy.gameTime = roy.day * SECONDS_PER_DAY;
        const rStep = stepLiveRoyaltyPsycastsDaily(roy);
        if (rStep && rStep.comasRecovered.length > 0) {
          comaRecovered = true;
          break;
        }
      }
      check(comaRecovered && !roy.pawns[0].downed, 'Daily stepper must recover psycaster cleanly from Psychic Coma');

      // 4F. All 3 Imperial Permits (45d cooldown, emergency Honor reuse, provable zero arbitrage!)
      for (const pid of IMPERIAL_PERMIT_IDS) {
        const econ = evaluateImperialPermitEconomics(pid);
        check(econ.arbitrageBlocked && econ.cooldownDays === IMPERIAL_PERMIT_COOLDOWN_DAYS, `Permit ${pid} must enforce 45d cooldown & zero arbitrage`);
      }

      // Rank gate check: Yeoman on bareRoy cannot call Knight/Praetor/Baron permits!
      check(!callLiveImperialPermit(bareRoy, { colonistId: nobleId, permitId: 'imperial_food_drop' }).ok, 'Yeoman must be blocked from Knight Imperial Food Drop permit');

      // Permit 1: Imperial Food Drop (+20 real meals, 45d cooldown, cooldown block, paid emergency Honor reuse!)
      const mealsPreDrop = roy.resources.meal;
      const p1 = callLiveImperialPermit(roy, { colonistId: countId, permitId: 'imperial_food_drop' });
      check(
        p1.ok &&
          p1.mealsDropped === IMPERIAL_PERMIT_CATALOG.imperial_food_drop.mealsDropped &&
          roy.resources.meal === mealsPreDrop + p1.mealsDropped &&
          p1.cooldownDaysSet === IMPERIAL_PERMIT_COOLDOWN_DAYS,
        'Imperial Food Drop must deposit +20 real meals and set 45-day cooldown'
      );
      const p1CdBlock = callLiveImperialPermit(roy, { colonistId: countId, permitId: 'imperial_food_drop', payHonorForEmergencyReuse: false });
      check(!p1CdBlock.ok, 'Free reuse during 45-day permit cooldown must be blocked');
      const p1Emerg = callLiveImperialPermit(roy, { colonistId: countId, permitId: 'imperial_food_drop', payHonorForEmergencyReuse: true });
      check(
        p1Emerg.ok && p1Emerg.usedEmergencyHonor && p1Emerg.honorSpent === IMPERIAL_PERMIT_CATALOG.imperial_food_drop.emergencyHonorCost,
        'Authorized emergency permit reuse must spend exact Imperial Honor'
      );

      // Permit 2: Call Janissary Squad (4 armored ally-ranger-janissary-* visitors!)
      const p2 = callLiveImperialPermit(roy, { colonistId: countId, permitId: 'call_janissary_squad' });
      check(
        p2.ok &&
          p2.troopsDeployed === 4 &&
          p2.deployedJanissaryIds.length === 4 &&
          p2.deployedJanissaryIds.every((jid) => roy.pawns.some((p) => p.id === jid && p.faction === 'visitor' && p.hasArmor)),
        'Call Janissary Squad must deploy 4 armored allied Janissary fighters onto the map'
      );

      // Permit 3: Orbital Salvo (6 shells hitting an active Mechanoid Cluster!)
      spawnLiveMechanoidCluster(roy, {
        id: 'mc_orb_target',
        status: 'awakened',
        buildings: ['auto_mortar'],
        units: ['pikeman', 'lancer'],
      });
      const p3 = callLiveImperialPermit(roy, {
        colonistId: countId,
        permitId: 'orbital_salvo',
        targetClusterId: 'mc_orb_target',
      });
      check(
        p3.ok && p3.shellsFired === 6 && p3.totalExplosiveDamage === 480 && p3.cooldownDaysSet === 45,
        'Orbital Salvo must fire 6 high-explosive shells and set 45-day cooldown'
      );
      maxRoyaltyBytes = Math.max(maxRoyaltyBytes, p3.saveBytes);
      check(p3.saveBytes <= LIVE_ROYALTY_PSYCASTS_MAX_SAVE_BYTES, `royaltyPsycasts payload must stay <= 850 B (got ${p3.saveBytes}B)`);

      // Suite 238 2-Way AI Mind invariant on BOTH Mechanoid & Royalty streams (each thought emits 2 dialogues: report + approval, 0 'order'!)
      const mind = getLiveAiMindStream(roy);
      const recentThoughtIds = mind.thoughts.slice(-20).map((t) => t.id);
      const allRecentHave2Way = recentThoughtIds.every((tid) => {
        const linked = mind.dialogues.filter((d) => d.linkedDecisionId === tid);
        return (
          linked.length === 2 &&
          linked.some((d) => d.intent === 'report') &&
          linked.some((d) => d.intent === 'approval')
        );
      });
      check(
        mind.thoughts.length >= 5 &&
          mind.dialogues.length === Math.min(50, mind.thoughts.length * 2) &&
          allRecentHave2Way &&
          mind.dialogues.every((d) => (d.intent as string) !== 'order'),
        `Every Wave 65 AI Mind thought must emit 2-way report+approval dialogues (thoughts=${mind.thoughts.length}, dialogues=${mind.dialogues.length})`
      );
      const bareMind = getLiveAiMindStream(bareRoy);
      check(
        bareMind.thoughts.length >= 3 && bareMind.dialogues.length >= bareMind.thoughts.length * 2,
        `Uncapped Wave 65 AI Mind stream must satisfy dialogues >= thoughts * 2 (thoughts=${bareMind.thoughts.length}, dialogues=${bareMind.dialogues.length})`
      );
    }

    // =========================================================================
    // 5. Exact 30Hz === 60Hz Bit-Exact Parity, Multi-Format Wire Decoding,
    //    Top-Level Mirror Dedup & Full 32-Char ID Lossless Save/Reload
    // =========================================================================
    {
      const base = makeMechRoyaltyColony(65010, 10, { withThroneRoom: true, armedElite: true }).state;
      awardLiveImperialHonor(base, { colonistId: base.pawns[0].id, source: 'tribute_silver', amount: 1500 });
      conductLiveBestowingCeremony(base, base.pawns[0].id);

      const c30 = structuredClone(base);
      const c60 = structuredClone(base);

      const runHz = (st: GameState, hz: 30 | 60) => {
        const dt = 1 / hz;
        for (let d = 10; d <= 24; d++) {
          st.day = d;
          for (let tick = 0; tick < 3 * hz; tick++) {
            st.gameTime = (d - 1) * SECONDS_PER_DAY + 10 * (SECONDS_PER_DAY / 24) + tick * dt;
            stepLiveRuntimeBridge(st, dt);
          }
        }
        return {
          mech: JSON.stringify(getLe(st)?.mechClusters),
          roy: JSON.stringify(getLe(st)?.royaltyPsycasts),
          mSnap: JSON.stringify(getLiveMechanoidClustersSnapshot(st)),
          rSnap: JSON.stringify(getLiveRoyaltyPsycastsSnapshot(st)),
        };
      };

      const r30 = runHz(c30, 30);
      const r60 = runHz(c60, 60);
      check(Boolean(r30.mech) && r30.mech === r60.mech, '30Hz === 60Hz parity must match bit-for-bit on mechClusters');
      check(Boolean(r30.roy) && r30.roy === r60.roy, '30Hz === 60Hz parity must match bit-for-bit on royaltyPsycasts');
      check(r30.mSnap === r60.mSnap && r30.rSnap === r60.rSnap, '30Hz === 60Hz parity must match bit-for-bit on both snapshots');

      // Defensive decoding of JSON string & { v: 1, d, p } wrapper formats
      const pureMech = createMechanoidClustersState({
        seed: 6599,
        day: 16,
        clusters: [{ id: 'mc_wrap', buildings: ['auto_mortar', 'high_shield'], units: ['pikeman'] }],
      });
      const pureMechStr = serializeMechanoidClustersForSave(pureMech);
      const pureRoy = createRimworldRoyaltyPsycastsState({
        seed: 6598,
        day: 16,
        colonists: [{ id: 'col_170000000099_w65wrap01', name: 'Lady Vega', title: 'knight', honor: 5, psylinkLevel: 3, psyfocus: 60 }],
      });
      const pureRoyStr = serializeRoyaltyPsycastsForSave(pureRoy);

      const strCol = makeMechRoyaltyColony(65011, 16).state;
      (strCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 16,
        mechClusters: pureMechStr,
        royaltyPsycasts: pureRoyStr,
      };
      check(getLiveMechanoidClustersSnapshot(strCol).clusters.length === 1, 'mechClusters must defensively decode JSON string wire format');
      check(getLiveRoyaltyPsycastsSnapshot(strCol).nobles[0]?.id === 'col_170000000099_w65wrap01', 'royaltyPsycasts must defensively decode JSON string wire format with full 32-char ID');

      const wrapCol = makeMechRoyaltyColony(65012, 16).state;
      (wrapCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 16,
        mechClusters: { v: 1, d: 16, p: JSON.parse(pureMechStr) },
        royaltyPsycasts: { v: 1, d: 16, p: JSON.parse(pureRoyStr) },
      };
      check(getLiveMechanoidClustersSnapshot(wrapCol).clusters.length === 1, 'mechClusters must defensively decode { p } wrapper format');
      check(getLiveRoyaltyPsycastsSnapshot(wrapCol).nobles[0]?.title === 'knight', 'royaltyPsycasts must defensively decode { p } wrapper format');

      // Heavy stressed round-trip: <= 850 B each, full 32-char IDs lossless, top-level mirror dedup!
      const { state: heavy, longIds: heavyIds } = makeMechRoyaltyColony(65013, 16, {
        withThroneRoom: true,
        armedElite: false,
        withMachining: true,
      });
      spawnLiveMechanoidCluster(heavy, {
        id: 'mc_heavy_1',
        status: 'awakened',
        buildings: ['auto_mortar', 'high_shield', 'low_shield', 'psychic_suppressor', 'defoliator_ship', 'toxic_spewer'],
        units: ['pikeman', 'scyther', 'lancer', 'centipede_blaster'],
      });
      assaultLiveMechanoidCluster(heavy, { clusterId: 'mc_heavy_1', colonistIds: heavyIds.slice(0, 4), rounds: 2 });
      for (let i = 0; i < 4; i++) {
        awardLiveImperialHonor(heavy, { colonistId: heavyIds[i], source: 'tribute_silver', amount: 1500 });
        conductLiveBestowingCeremony(heavy, heavyIds[i]);
      }

      const mcBytes = utf8Bytes(JSON.stringify(getLe(heavy)!.mechClusters));
      const rpBytes = utf8Bytes(JSON.stringify(getLe(heavy)!.royaltyPsycasts));
      maxMechBytes = Math.max(maxMechBytes, mcBytes);
      maxRoyaltyBytes = Math.max(maxRoyaltyBytes, rpBytes);
      check(mcBytes <= LIVE_MECH_CLUSTERS_MAX_SAVE_BYTES, `Heavy mechClusters payload must stay <= 850 B (got ${mcBytes}B)`);
      check(rpBytes <= LIVE_ROYALTY_PSYCASTS_MAX_SAVE_BYTES, `Heavy royaltyPsycasts payload must stay <= 850 B (got ${rpBytes}B)`);

      // Inject stray top-level mirrors to verify storage.ts deduplicates them
      (heavy as unknown as Record<string, unknown>).wave64MechClusters = { stray: true };
      (heavy as unknown as Record<string, unknown>).wave65MechClusters = { stray: true };
      (heavy as unknown as Record<string, unknown>).mechClusters = { stray: true };
      (heavy as unknown as Record<string, unknown>).wave64RoyaltyPsycasts = { stray: true };
      (heavy as unknown as Record<string, unknown>).wave65RoyaltyPsycasts = { stray: true };
      (heavy as unknown as Record<string, unknown>).royaltyPsycasts = { stray: true };

      const beforeReloadMech = getLiveMechanoidClustersSnapshot(heavy);
      const beforeReloadRoy = getLiveRoyaltyPsycastsSnapshot(heavy);
      const serialized = serializeGameState(heavy);
      const parsedRaw = JSON.parse(serialized) as Record<string, unknown>;
      check(
        parsedRaw.wave64MechClusters === undefined &&
          parsedRaw.wave65MechClusters === undefined &&
          parsedRaw.mechClusters === undefined &&
          parsedRaw.wave64RoyaltyPsycasts === undefined &&
          parsedRaw.wave65RoyaltyPsycasts === undefined &&
          parsedRaw.royaltyPsycasts === undefined,
        'storage.ts must deduplicate all top-level Wave 64/65 mechClusters & royaltyPsycasts mirrors'
      );

      const reloaded = deserializeGameState(serialized)!;
      check(Boolean(reloaded), 'deserializeGameState must restore heavy Wave 65 colony cleanly');
      const afterReloadMech = getLiveMechanoidClustersSnapshot(reloaded);
      const afterReloadRoy = getLiveRoyaltyPsycastsSnapshot(reloaded);
      check(
        afterReloadMech.clusters.length === beforeReloadMech.clusters.length &&
          afterReloadRoy.nobles.length === beforeReloadRoy.nobles.length &&
          afterReloadRoy.nobles.every((n) => n.id.length >= 24 && heavyIds.includes(n.id)),
        'Lossless save/reload must preserve clusters, nobles, and FULL 24-32 char colonist IDs'
      );
      if (beforeReloadMech.recentInjuries.length > 0) {
        check(
          afterReloadMech.recentInjuries.some((inj) => inj.colonistId.length >= 24 && heavyIds.includes(inj.colonistId)),
          'Lossless save/reload must preserve FULL 24-32 char colonist IDs on mechanoid injury logs'
        );
      }

      // Slot save/reload check + zero-mutation read check
      const slotRes = saveGame(heavy);
      const loadedSlot = slotRes.ok ? loadSaveSlot(heavy.colonyId) : null;
      check(slotRes.ok && Boolean(loadedSlot) && getLiveRoyaltyPsycastsSnapshot(loadedSlot!).nobles.length === 4, 'saveGame + loadSaveSlot must restore Wave 65 state cleanly');
      if (heavy.colonyId) deleteSaveSlot(heavy.colonyId);

      const snapBeforeJson = JSON.stringify(reloaded);
      getLiveMechanoidClustersSnapshot(reloaded);
      getLiveRoyaltyPsycastsSnapshot(reloaded);
      check(JSON.stringify(reloaded) === snapBeforeJson, 'Read-only snapshots must perform ZERO mutations on reloaded saves');
    }

    // =========================================================================
    // 6. World #1 Day-63, Exoplanet Day-63 & Day-300 Strict Budgets
    //    (le < 9.6 KB, Day-300 Save < 115 KB) & Plain-English / Zero-RNG Audits
    // =========================================================================
    {
      const { state: longCol } = makeMechRoyaltyColony(65014, 1, { withThroneRoom: true });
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
        Boolean(getLe(longCol)?.mechClusters) && Boolean(getLe(longCol)?.royaltyPsycasts),
        'World #1 Day-63 must persist both livingExpansion.mechClusters and livingExpansion.royaltyPsycasts'
      );

      const compN = compactLivingExpansionMetadata(longCol, false)!;
      const compA = compactLivingExpansionMetadata(longCol, true)!;
      check(utf8Bytes(JSON.stringify(compN)) < 9600, 'compactLivingExpansionMetadata(normal) must stay < 9.6 KB');
      check(utf8Bytes(JSON.stringify(compA)) < 9600, 'compactLivingExpansionMetadata(aggressive) must stay < 9.6 KB');
      check(Boolean(compN.mechClusters) && Boolean(compN.royaltyPsycasts), 'compactLivingExpansionMetadata must retain mechClusters & royaltyPsycasts');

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
          seed: 65015,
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
      check(Boolean(getLe(exo)?.mechClusters) && Boolean(getLe(exo)?.royaltyPsycasts), 'Exoplanet Day-63 must run Wave 65 systems cleanly');
      exo.day = 300;
      exo.gameTime = 300 * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(exo, 0.1);
      const exo300LeBytes = utf8Bytes(JSON.stringify(getLe(exo) ?? {}));
      check(exo300LeBytes < 9600, `World #2 Exoplanet Day-300 livingExpansion must stay < 9.6 KB (got ${exo300LeBytes}B)`);
      stopAutopilot(exo);

      // Plain-English zero raw snake_case prose audit
      const { state: proseCol, longIds: pIds } = makeMechRoyaltyColony(65016, 15, {
        withThroneRoom: true,
        armedElite: true,
        withMachining: true,
      });
      spawnLiveMechanoidCluster(proseCol, {
        id: 'mc_prose',
        buildings: ['auto_mortar', 'high_shield', 'low_shield', 'psychic_suppressor', 'defoliator_ship', 'toxic_spewer'],
        units: ['pikeman', 'scyther', 'lancer', 'centipede_blaster'],
      });
      fireLiveEmpStrikeOnCluster(proseCol, { clusterId: 'mc_prose', deliveryMode: 'emp_shell' });
      assaultLiveMechanoidCluster(proseCol, { clusterId: 'mc_prose', colonistIds: pIds.slice(0, 4), rounds: 2 });
      awardLiveImperialHonor(proseCol, { colonistId: pIds[0], source: 'tribute_silver', amount: 5000 });
      conductLiveBestowingCeremony(proseCol, pIds[0]);
      meditateLiveForPsyfocus(proseCol, { colonistId: pIds[0], focusType: 'throne', hours: 4 });
      castLiveTacticalPsycast(proseCol, { colonistId: pIds[0], psycastId: 'stun', targetKind: 'hostile' });

      const mSnap = getLiveMechanoidClustersSnapshot(proseCol);
      const rSnap = getLiveRoyaltyPsycastsSnapshot(proseCol);
      const aiStream = getLiveAiMindStream(proseCol);
      const proseStrings: string[] = [
        mSnap.headline,
        mSnap.digest.headline,
        mSnap.digest.threatSummary,
        mSnap.digest.auraSummary,
        mSnap.digest.empSummary,
        mSnap.digest.salvageSummary,
        ...mSnap.digest.alerts,
        ...mSnap.digest.clusterLines,
        ...mSnap.digest.wreckageLines,
        ...mSnap.digest.injuryLines,
        ...mSnap.digest.recentChronicle,
        ...mSnap.clusters.flatMap((c) => [
          c.name,
          c.statusLabel,
          c.wakeReasonLabel,
          ...c.buildings.map((b) => b.label),
          ...c.units.flatMap((u) => [u.label, u.roleLabel]),
        ]),
        rSnap.headline,
        rSnap.digest.headline,
        rSnap.digest.courtSummary,
        rSnap.digest.psylinkSummary,
        rSnap.digest.permitSummary,
        ...rSnap.digest.alerts,
        ...rSnap.digest.nobleLines,
        ...rSnap.digest.effectLines,
        ...rSnap.digest.recentChronicle,
        ...rSnap.nobles.flatMap((n) => [n.name, n.titleLabel, n.meditationFocusLabel, ...n.unlockedPsycastLabels]),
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
      check(proseStrings.length >= 35, `Prose audit must inspect >= 35 live strings (checked=${proseStrings.length})`);
      check(snakeLeaks === 0, `All Wave 65 prose must contain 0 raw snake_case tokens (leaks=${snakeLeaks})`);

      // Static Zero Non-Seeded RNG Audit
      const bridgeSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
        'utf8'
      );
      const w65Start = bridgeSrc.indexOf('Wave 65 Track 1 — Live RimWorld Mechanoid Hives & Clusters');
      const w65End = bridgeSrc.indexOf('// Public Entry Points', w65Start);
      const w65Slice = bridgeSrc.slice(w65Start, w65End);
      const forbiddenRng = 'Math.' + 'random';
      check(w65Start > 0 && w65End > w65Start, 'liveRuntimeBridge.ts must contain Wave 65 Track 1 section');
      check(!w65Slice.includes(forbiddenRng), 'Wave 65 section in liveRuntimeBridge.ts must contain 0 non-seeded RNG mentions (even in comments)');
      const bridgeCodeOnly = bridgeSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!bridgeCodeOnly.includes(`${forbiddenRng}(`), 'src/game/liveRuntimeBridge.ts must contain 0 non-seeded RNG calls');

      check(assertions >= 120, `Suite must verify >= 120 assertions (got ${assertions})`);
    }

    const passed = failures.length === 0;
    const summary = passed
      ? `Wave 65 Live Mechanoid Clusters & Royalty/Psycasts Bridge verified (${assertions} assertions: Day 1-9 zero-touch isolated, Day 10-13 organic silence, Suite 61 care guard, Day 14+ organic dormant cluster, all 6 cluster structures + unnerfed Auto-Mortar/Suppressor -10/Defoliator +2.5t/d/Toxic Spewer -6, paid EMP steel/component/silver + EMP Adaptation anti-cheese, squad assault real wound risk + full 32-char uid('col') IDs, zero-arbitrage paid salvage into steel/component, paid Honor tribute & quests, Yeoman..Count Bestowing + live Royal Majesty +6..+14 vs Discontent -4..-12 thoughts, 5 meditation focuses, all 8 tactical psycasts incl. live Waterskip fire extinguishing & unnerfed raider control + Neural Heat Coma recovery, all 3 Imperial Permits 45d cooldown & zero arbitrage, 2-way AI Mind dialogues, 30Hz===60Hz parity, mechClusters=${maxMechBytes}B <=850B, royaltyPsycasts=${maxRoyaltyBytes}B <=850B, World1 Day63 le=${world1Day63LeBytes}B <9.6KB, Exoplanet Day63 le=${exoDay63LeBytes}B <9.6KB, Day300 le=${day300LeBytes}B <9.6KB, Day300 save=${day300SaveKb.toFixed(1)}KB <115KB, 0 non-seeded RNG, 0 raw snake_case)`
      : `Wave 65 Live Mech/Royalty Bridge failed (${failures.length}): ${failures.slice(0, 6).join(' | ')}`;

    return { passed, assertions, summary };
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = origStorage;
  }
}

if (process.argv[1]?.includes('wave65LiveMechRoyaltyBridge.test')) {
  runWave65LiveMechRoyaltyBridgeTests().then((r) => {
    if (r.passed) {
      console.log(`PASS wave65LiveMechRoyaltyBridge (${r.assertions} assertions) — ${r.summary}`);
    } else {
      console.error(`FAIL wave65LiveMechRoyaltyBridge (${r.assertions} assertions) — ${r.summary}`);
      process.exit(1);
    }
  });
}
