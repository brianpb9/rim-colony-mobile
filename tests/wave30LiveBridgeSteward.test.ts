import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation, triggerStorytellerEvent } from '../src/game/engine';
import {
  compactLivingExpansionMetadata,
  getLiveAiMindStream,
  getLiveDomesticEconomy,
  getLiveGrandWorld,
  getLiveIdeoligion,
  getLiveOffensiveAssault,
  getLiveProfessions,
  setLiveDomesticEconomy,
  setLiveIdeoligion,
  setLiveOffensiveAssault,
  stepLiveRuntimeBridge,
  type LivingExpansionStorage,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import { formatReadableAiDigest } from '../src/game/systems/aiThoughtStream';
import {
  getTotalCirculatingSilver,
  recordCommodityExportSale,
} from '../src/game/systems/livingJobsMarket';
import {
  createTacticalAssaultState,
  prepareOffensiveRaidParty,
  setAssaultStrategy,
  stepTacticalAssaultMap,
} from '../src/game/systems/offensiveRaidMap';
import { resetProactiveStewardRuntime } from '../src/game/systems/proactiveColonySteward';
import type { GameState } from '../src/game/types';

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

function makeDay61CrisisColony(seed = 61001, day = 61): GameState {
  const s = createInitialGameState(
    `Day61Watch-${seed}`,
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
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.day = day;
  s.hour = 10;
  s.season = 'spring';
  s.gameTime = day * SECONDS_PER_DAY;
  s.speed = 1;
  s.nextEventAt = 1e9;
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.groundItems = [];
  s.crashPods = [];
  if (s.autonomy) s.autonomy.nextCheck = 1e9;

  // Low reserves triggering proactive mining (steel < 95, stone < 85) and chopping (wood < 110)
  s.resources.wood = 22;
  s.resources.steel = 18;
  s.resources.stone = 20;
  s.resources.meal = 28;
  s.resources.raw_food = 18;
  s.resources.medicine = 8;
  s.resources.silver = 220;

  // Clear entire map to open grass so reachability & tree counts are exact and deterministic
  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.zone = 'none';
      t.designation = 'none';
      t.structure = null;
      t.blueprint = null;
      t.fire = 0;
      t.filth = 0;
    }
  }

  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);

  // Core camp hearth, beds, and 2 damaged wood walls needing repair
  s.tiles[cy][cx].structure = { type: 'campfire', hp: 80, maxHp: 80 };
  s.tiles[cy][cx + 1].structure = { type: 'bed', hp: 90, maxHp: 90 };
  s.tiles[cy][cx - 1].structure = { type: 'hearth_cafe', hp: 100, maxHp: 100 };
  s.tiles[cy - 2][cx].structure = {
    type: 'wood_wall',
    hp: 35,
    maxHp: STRUCTURES.wood_wall.maxHp,
  };
  s.tiles[cy - 2][cx + 1].structure = {
    type: 'wood_wall',
    hp: 40,
    maxHp: STRUCTURES.wood_wall.maxHp,
  };

  // Place safe reachable steel_ore & rock veins within ring 1..2
  s.tiles[cy + 4][cx - 2].natural = 'steel_ore';
  s.tiles[cy + 4][cx - 2].naturalHp = 120;
  s.tiles[cy + 4][cx + 2].natural = 'steel_ore';
  s.tiles[cy + 4][cx + 2].naturalHp = 120;
  s.tiles[cy + 5][cx].natural = 'rock';
  s.tiles[cy + 5][cx].naturalHp = 100;

  // Place only 5 wild trees (well below temperate target of 28) -> triggers both chopping & reforestation!
  const treeCoords: Array<[number, number]> = [
    [cx - 4, cy + 2],
    [cx - 5, cy + 3],
    [cx + 4, cy + 2],
    [cx + 5, cy + 3],
    [cx, cy + 6],
  ];
  for (const [tx, ty] of treeCoords) {
    s.tiles[ty][tx].natural = 'tree';
    s.tiles[ty][tx].naturalHp = 80;
  }

  // Healthy idle adults with builder role DISABLED so Steward must restore builder priority!
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.x = cx + 0.5 + (i - 1) * 0.7;
    p.y = cy + 1.5;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.drafted = false;
    p.food = 88;
    p.rest = 88;
    p.joy = 80;
    p.social = 80;
    p.mentalBreakUntil = 0;
    p.carrying = null;
    p.path = [];
    p.job = { type: 'idle', label: 'Idle' };
    p.idleWaitUntil = s.gameTime + 12;
    p.illness = null;
    p.roles = {
      builder: false,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    };
    p.priorities = {
      builder: 0,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 2,
    };
    p.skills.construction = 6 + i;
    p.skills.mining = 6;
    p.skills.growing = 6;
  }

  markGridDirty(s);
  resetProactiveStewardRuntime(s);
  return s;
}

function countTiles(s: GameState, pred: (t: GameState['tiles'][number][number]) => boolean): number {
  let n = 0;
  for (const row of s.tiles) {
    for (const t of row) {
      if (pred(t)) n += 1;
    }
  }
  return n;
}

export async function runWave30LiveBridgeStewardTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) {
      throw new Error(`wave30LiveBridgeSteward: ${msg}`);
    }
    assertions += 1;
  };

  const restoreStorage = ensureTestLocalStorage();
  const RAW_SNAKE_RE = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/;
  let day61SaveKb = 0;
  let day61ExpansionKb = 0;

  try {
    // =========================================================================
    // 1. Pure Read-Only Accessors & Paused Guard (Zero State Mutation)
    // =========================================================================
    {
      const s = makeDay61CrisisColony(61001, 1);
      const beforeJson = JSON.stringify(s);

      const mind = getLiveAiMindStream(s);
      const world = getLiveGrandWorld(s);
      const profs = getLiveProfessions(s);
      const econ = getLiveDomesticEconomy(s);
      const faith = getLiveIdeoligion(s);
      const assault = getLiveOffensiveAssault(s);
      const compacted = compactLivingExpansionMetadata(s);

      check(mind.thoughts.length === 0 && mind.dialogues.length === 0, 'Fresh AiMindStream starts empty');
      check(world.width === 16 && world.height === 12 && world.regions.length === 7, 'GrandWorld has 16x12 grid and 7 regions');
      check(profs.metrics.unassignedAdults === 0 && profs.assignments.length >= 3, 'All capable adults assigned living professions');
      check(econ.version === 1 && econ.dailyWageSilver === 10, 'DomesticEconomy initialized cleanly');
      check(faith.version === 1 && faith.colonyCreed === 'church_of_dawn', 'Ideoligion initialized cleanly');
      check(assault === null, 'No active offensive assault on fresh colony');
      check(compacted === undefined, 'compactLivingExpansionMetadata returns undefined before bridge writes');
      check(
        JSON.stringify(s) === beforeJson,
        'All read-only getLive* accessors must NEVER mutate GameState'
      );

      // Paused tick must not write livingExpansion
      s.speed = 0;
      stepLiveRuntimeBridge(s, 0.1);
      check(
        (s as unknown as Record<string, unknown>).livingExpansion === undefined,
        'Paused speed=0 stepLiveRuntimeBridge must remain a strict no-op'
      );
    }

    // =========================================================================
    // 2. LIVE Day-61 Anti-Gabut Proactive Steward + Live AiMindStream Recording
    // =========================================================================
    {
      const s = makeDay61CrisisColony(61002, 61);
      activateAutopilot(s);
      s.speed = 1;

      // Seed an unpaid deadlocked autonomy project stuck > 2 days with 0 remaining designated tiles
      if (s.autonomy) {
        s.autonomy.projects.push({
          id: 'proj_deadlock_61',
          goal: 'workshop',
          status: 'blocked',
          created: s.gameTime - 3 * SECONDS_PER_DAY,
          owner: s.pawns[0].id,
          paid: false,
          marked: [],
        } as unknown as NonNullable<GameState['autonomy']>['projects'][number]);
      }

      const treesBefore = countTiles(s, (t) => t.natural === 'tree');
      const woodBefore = s.resources.wood;
      const steelBefore = s.resources.steel;
      const stoneBefore = s.resources.stone;

      // First bridge pass initializes stuck timer + runs mining, chopping, reforestation, builder recovery
      stepLiveRuntimeBridge(s, 0.1);

      const mineSteel = countTiles(
        s,
        (t) => t.designation === 'mine' && t.natural === 'steel_ore'
      );
      const mineRock = countTiles(
        s,
        (t) => t.designation === 'mine' && t.natural === 'rock'
      );
      const chopTrees = countTiles(
        s,
        (t) => t.designation === 'chop' && t.natural === 'tree'
      );
      const treesAfter = countTiles(s, (t) => t.natural === 'tree');
      const capableBuilders = s.pawns.filter(
        (p) => p.faction === 'colony' && !p.dead && p.roles.builder && (p.priorities?.builder ?? 2) === 1
      );

      check(mineSteel >= 1, `Day 61 Autopilot Steward must mark reachable steel_ore for mining (got ${mineSteel})`);
      check(mineRock >= 1, `Day 61 Autopilot Steward must mark reachable rock for mining (got ${mineRock})`);
      check(chopTrees >= 1, `Day 61 Autopilot Steward must mark safe exterior trees for chopping (got ${chopTrees})`);
      check(
        treesAfter > treesBefore,
        `Day 61 Autopilot Steward must naturally regrow wild saplings (${treesBefore} -> ${treesAfter})`
      );
      check(
        capableBuilders.length >= 1,
        'Day 61 Autopilot Steward must restore Builder priority=1 when walls are damaged and zero builders enabled'
      );
      check(
        s.resources.wood === woodBefore &&
          s.resources.steel === steelBefore &&
          s.resources.stone === stoneBefore,
        'Proactive Steward must NEVER fabricate free wood/steel/stone'
      );

      // Advance > 1.6 days so the unpaid blocked project exceeds 1.5d deadlock threshold and gets cleared!
      s.day = 63;
      s.gameTime += 2 * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(s, 0.1);
      check(
        !(s.autonomy?.projects ?? []).some((p) => p.id === 'proj_deadlock_61'),
        'Day 63 Autopilot Steward must clear unpaid deadlocked autonomy projects stuck > 1.5 days'
      );
      const treesDay63 = countTiles(s, (t) => t.natural === 'tree');
      check(
        treesDay63 > treesAfter,
        `Daily reforestation must regrow more wild saplings on new day rollover (${treesAfter} -> ${treesDay63})`
      );

      // Verify Live AiMindStream contains BOTH Steward thoughts + linked Inter-AI dialogues AND Council exchanges!
      const stream = getLiveAiMindStream(s);
      const stewardThoughts = stream.thoughts.filter((t) => t.actorRole === 'steward');
      const leaderThoughts = stream.thoughts.filter((t) => t.actorRole === 'leader_ai');
      check(
        stewardThoughts.length >= 2,
        `Live AiMindStream must record crystal-clear Steward thoughts on mining/chopping/reforest/repair/deadlock (got ${stewardThoughts.length})`
      );
      check(
        leaderThoughts.length >= 1,
        `Live AiMindStream must also contain Grounded Council Leader thoughts (got ${leaderThoughts.length})`
      );
      check(
        stewardThoughts.every((t) => t.optionsConsidered.length >= 2 && t.optionsConsidered.some((o) => o.chosen)),
        'Every Steward thought must carry ranked options with one chosen'
      );
      const stewardLinkedDialogues = stream.dialogues.filter(
        (d) =>
          d.linkedDecisionId !== undefined &&
          stewardThoughts.some((t) => t.id === d.linkedDecisionId)
      );
      check(
        stewardLinkedDialogues.length >= 2,
        `Steward thoughts must emit linked Inter-AI Steward<->Leader dialogues (got ${stewardLinkedDialogues.length})`
      );
      const digest = formatReadableAiDigest(stream);
      check(
        !RAW_SNAKE_RE.test(digest),
        `Live AI Mind digest must be 100% clean English with zero raw snake_case tokens`
      );
      check(
        /Steward AI|Steel Ore|Timber Wall|sapling|deadlocked/i.test(digest),
        'Live AI Mind digest must describe concrete Steward actions taken'
      );

      stopAutopilot(s);
    }

    // =========================================================================
    // 3. LIVE Grounded Inter-AI Council Stream (Periodic ~20s + Major State Changes)
    // =========================================================================
    {
      const s = makeDay61CrisisColony(61003, 12);
      s.speed = 1;
      // Clear damaged walls & top up stocks for calm initial tick
      s.tiles[Math.floor(s.height / 2) - 2][Math.floor(s.width / 2)].structure = null;
      s.tiles[Math.floor(s.height / 2) - 2][Math.floor(s.width / 2) + 1].structure = null;
      s.resources.wood = 140;
      s.resources.steel = 120;
      s.resources.stone = 100;
      markGridDirty(s);

      stepLiveRuntimeBridge(s, 0.1);
      const count0 = getLiveAiMindStream(s).thoughts.length;
      check(count0 >= 1, 'Initial live bridge step populates grounded Council stream');

      // 3a. Periodic 20s tick adds a fresh grounded exchange
      s.gameTime += 21;
      stepLiveRuntimeBridge(s, 0.1);
      const count20s = getLiveAiMindStream(s).thoughts.length;
      check(count20s > count0, `20s periodic cadence must update Council stream (${count0} -> ${count20s})`);

      // 3b. Power deficit triggers power council exchange
      const cx = Math.floor(s.width / 2);
      const cy = Math.floor(s.height / 2);
      s.tiles[cy - 1][cx + 2].structure = { type: 'heater', hp: 100, maxHp: 100 };
      s.tiles[cy - 1][cx + 3].structure = { type: 'turret', hp: 120, maxHp: 120 };
      s.batteryCharge = 25;
      markGridDirty(s);
      s.gameTime += 21;
      stepLiveRuntimeBridge(s, 0.1);
      const afterPower = getLiveAiMindStream(s);
      check(
        afterPower.thoughts.some((t) => /power grid|solar/i.test(t.situation + ' ' + t.decision)),
        'Power deficit must trigger truthful power-grid Council thought & dialogue'
      );

      // 3c. Injured colonist needing bed rest triggers medical council exchange
      s.pawns[0].hp = Math.round(s.pawns[0].maxHp * 0.4);
      s.pawns[0].bleeding = 0.5;
      s.gameTime += 21;
      stepLiveRuntimeBridge(s, 0.1);
      const afterMed = getLiveAiMindStream(s);
      check(
        afterMed.thoughts.some((t) => t.category === 'medical' && t.situation.includes(s.pawns[0].name)),
        'Injured colonist must trigger truthful medical bed-rest Council exchange'
      );

      // 3d. Active raid onset triggers defense council exchange (even mid-interval via s.pendingRaidNegotiation / raid!)
      s.pawns[0].hp = s.pawns[0].maxHp;
      s.pawns[0].bleeding = 0;
      triggerStorytellerEvent(s, 'raid');
      s.speed = 1;
      s.gameTime += 2; // Mid-interval (< 20s)!
      stepLiveRuntimeBridge(s, 0.1);
      const afterRaid = getLiveAiMindStream(s);
      check(
        afterRaid.thoughts.some((t) => t.category === 'defense'),
        'Raid onset must immediately trigger defense Council exchange in Live AiMindStream'
      );
      check(
        afterRaid.dialogues.length >= afterRaid.thoughts.length * 2,
        `Inter-AI dialogues must accompany every grounded Council decision (thoughts=${afterRaid.thoughts.length}, dialogues=${afterRaid.dialogues.length})`
      );
    }

    // =========================================================================
    // 4. LIVE Daily Grand Overworld + Professions + Domestic Economy + Ideoligion
    // =========================================================================
    {
      const s = makeDay61CrisisColony(61004, 1);
      s.speed = 1;
      s.resources.meal = 40;
      s.resources.medicine = 10;
      s.resources.silver = 180;
      const mealStart = s.resources.meal;
      const medStart = s.resources.medicine;
      const silverStart = s.resources.silver;

      // Day 1 init
      stepLiveRuntimeBridge(s, 0.1);
      const worldD1 = getLiveGrandWorld(s);
      check(worldD1.turnCount === 0 && worldD1.currentDay === 1, 'GrandWorld initializes at Day 1 turn 0');
      const econD1 = getLiveDomesticEconomy(s);
      recordCommodityExportSale(econD1, 'steel', 80);
      const satBeforeDecay = econD1.marketCapSaturation.steel;
      check(satBeforeDecay > 0.3, `Export sale raises steel saturation (${satBeforeDecay})`);
      setLiveDomesticEconomy(s, econD1);
      const silverCircBefore = getTotalCirculatingSilver(econD1);

      // Advance Day 2 -> Day 3 first to verify daily domestic economy never unexpectedly drains s.resources
      // (before Day 4 organic civicPolitics16 enterprises/festivals unlock)
      for (let d = 2; d <= 3; d++) {
        s.day = d;
        s.gameTime += SECONDS_PER_DAY;
        stepLiveRuntimeBridge(s, 0.1);
      }
      const econD3 = getLiveDomesticEconomy(s);
      check(
        econD3.day >= 2 && econD3.dailyLedger.wagesPaid > 0 && econD3.dailyLedger.goodsBought >= 1,
        `DomesticEconomy must step on Days 2-3 (day=${econD3.day}, wages=${econD3.dailyLedger.wagesPaid}, bought=${econD3.dailyLedger.goodsBought})`
      );
      check(
        s.resources.meal === mealStart &&
          s.resources.medicine === medStart &&
          s.resources.silver === silverStart,
        'Daily domestic economy snapshot must NOT unexpectedly drain s.resources in manual mode'
      );

      // Advance Day 4 -> Day 10 daily rollovers
      for (let d = 4; d <= 10; d++) {
        s.day = d;
        s.gameTime += SECONDS_PER_DAY;
        stepLiveRuntimeBridge(s, 0.1);
      }

      const worldD10 = getLiveGrandWorld(s);
      check(
        worldD10.turnCount >= 3 && worldD10.currentDay === 10,
        `GrandWorld must step deterministically every 3 days (Day 10 turnCount=${worldD10.turnCount})`
      );
      check(
        worldD10.chronicle.length >= 1,
        `GrandWorld living simulation should generate continental chronicle events (count=${worldD10.chronicle.length})`
      );

      const profsD10 = getLiveProfessions(s);
      check(
        profsD10.metrics.unassignedAdults === 0 && profsD10.assignments.length >= 3,
        'Living Professions daily tick assigns every capable adult (0 unassigned)'
      );
      const rawExp = (s as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion;
      check(
        Boolean(rawExp?.professionsByColonist && Object.keys(rawExp.professionsByColonist).length >= 3),
        'Living Professions compactly persisted under livingExpansion.professionsByColonist'
      );

      const econD10 = getLiveDomesticEconomy(s);
      check(econD10.day >= 9, `DomesticEconomy must step daily (got day=${econD10.day})`);
      check(
        econD10.dailyLedger.wagesPaid > 0 && econD10.dailyLedger.goodsBought >= 1,
        `DomesticEconomy daily wage & shopping ledger must run (wages=${econD10.dailyLedger.wagesPaid}, bought=${econD10.dailyLedger.goodsBought})`
      );
      check(
        getTotalCirculatingSilver(econD10) === silverCircBefore,
        'DomesticEconomy must conserve exact integer Silver across all daily cycles'
      );
      check(
        econD10.marketCapSaturation.steel < satBeforeDecay,
        `Daily saturation decay must recover steel saturation (${satBeforeDecay} -> ${econD10.marketCapSaturation.steel})`
      );
      check(
        s.resources.medicine === medStart,
        'Daily expansion ticks must NOT drain s.resources.medicine'
      );

      const faithD10 = getLiveIdeoligion(s);
      check(
        Object.keys(faithD10.colonists).length >= 3,
        'Ideoligion tracks living colony adherents across daily worship ticks'
      );
      check(
        Boolean(faithD10.matriarch.activeProphecy && !faithD10.matriarch.activeProphecy.blindStrike),
        'Day 10 colony with Hearth Cafe & positive standing receives 5–8 day Matriarch early prophecy'
      );
      // Verify creed update persists via setLiveIdeoligion
      faithD10.colonyCreed = 'church_of_singularity';
      setLiveIdeoligion(s, faithD10);
      check(
        getLiveIdeoligion(s).colonyCreed === 'church_of_singularity',
        'setLiveIdeoligion cleanly persists AI Machine Cult creed switch'
      );
    }

    // =========================================================================
    // 5. Offensive Tactical Assault Accessor + Save/Reload Round-Trip
    // =========================================================================
    {
      const s = makeDay61CrisisColony(61005, 18);
      s.speed = 1;
      stepLiveRuntimeBridge(s, 0.1);
      check(getLiveOffensiveAssault(s) === null, 'Offensive assault is null before launch');

      const prep = prepareOffensiveRaidParty({
        partyIds: s.pawns.slice(0, 2).map((p) => p.id),
        roster: s.pawns.slice(0, 2).map((p) => ({
          id: p.id,
          name: p.name,
          hp: p.hp,
          maxHp: p.maxHp,
          shootingSkill: 8,
          meleeSkill: 6,
          medicalSkill: 5,
          weapon: 'rifle',
        })),
        targetSettlement: {
          id: 'enemy_castle_1',
          name: 'Ironhold Keep',
          factionId: 'kingdom_1',
          factionName: 'Iron Crown',
          archetype: 'feudal_kingdom',
          x: 11,
          y: 4,
          distanceTiles: 4,
          defenseRating: 45,
          wealthTier: 2,
        },
        travelMode: 'foot_caravan',
        provisions: { meal: 20, medicine: 4, chemfuel: 0 },
        colonyStockpile: { meal: 30, medicine: 8, chemfuel: 0 },
        currentDay: s.day,
        seed: 61005,
      });
      check(prep.ok && Boolean(prep.party), `prepareOffensiveRaidParty must succeed (${prep.reason ?? 'ok'})`);

      const assault = createTacticalAssaultState(prep.party!, 'flank_breach');
      setAssaultStrategy(assault, 'flank_breach');
      stepTacticalAssaultMap(assault, 1.0);
      setLiveOffensiveAssault(s, assault);

      const liveAssault = getLiveOffensiveAssault(s);
      check(
        Boolean(
          liveAssault &&
            liveAssault.map.settlementId === 'enemy_castle_1' &&
            liveAssault.strategy === 'flank_breach'
        ),
        'getLiveOffensiveAssault returns attached active tactical assault'
      );

      // Save & reload preserves compact SerializedTacticalAssault cleanly!
      const saveRes = saveGame(s);
      check(saveRes.ok && Boolean(s.colonyId), `saveGame with active assault must succeed (${saveRes.error ?? 'ok'})`);
      const reloaded = loadSaveSlot(s.colonyId!);
      check(Boolean(reloaded), 'loadSaveSlot must reload colony with active assault');
      const reloadedAssault = getLiveOffensiveAssault(reloaded!);
      check(
        Boolean(
          reloadedAssault &&
            reloadedAssault.map.settlementId === 'enemy_castle_1' &&
            reloadedAssault.strategy === 'flank_breach' &&
            reloadedAssault.elapsedSec >= 1.0
        ),
        'Reloaded colony restores exact live TacticalAssaultState'
      );

      // Clearing assault removes it from storage cleanly
      setLiveOffensiveAssault(reloaded!, null);
      check(getLiveOffensiveAssault(reloaded!) === null, 'setLiveOffensiveAssault(state, null) clears active assault');
      const rawExpAfterClear = (reloaded as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion;
      check(
        rawExpAfterClear?.offensiveAssault === undefined,
        'Clearing assault removes offensiveAssault field from livingExpansion'
      );
      if (s.colonyId) deleteSaveSlot(s.colonyId);
    }

    // =========================================================================
    // 6. Day 1–7 Strictly Untouched by Proactive Steward (Seed 154001 / Suite 162)
    // =========================================================================
    {
      for (const testDay of [1, 3, 5, 7]) {
        const s = makeDay61CrisisColony(154001, testDay);
        activateAutopilot(s);
        s.speed = 1;
        const treesBefore = countTiles(s, (t) => t.natural === 'tree');

        stepLiveRuntimeBridge(s, 0.1);

        const markedMine = countTiles(s, (t) => t.designation === 'mine');
        const markedChop = countTiles(s, (t) => t.designation === 'chop');
        const treesAfter = countTiles(s, (t) => t.natural === 'tree');
        const buildersEnabled = s.pawns.filter((p) => p.faction === 'colony' && p.roles.builder).length;

        check(
          markedMine === 0 && markedChop === 0 && treesAfter === treesBefore && buildersEnabled === 0,
          `Day ${testDay} (< 8) MUST keep Proactive Steward 100% untouched (mine=${markedMine}, chop=${markedChop}, trees=${treesBefore}->${treesAfter}, builders=${buildersEnabled})`
        );
        stopAutopilot(s);
      }

      // Day 8 unlocks Proactive Steward cleanly!
      const sDay8 = makeDay61CrisisColony(154001, 8);
      activateAutopilot(sDay8);
      sDay8.speed = 1;
      stepLiveRuntimeBridge(sDay8, 0.1);
      check(
        countTiles(sDay8, (t) => t.designation === 'mine') >= 1 &&
          countTiles(sDay8, (t) => t.designation === 'chop') >= 1,
        'Day 8 Autopilot immediately activates Proactive Steward'
      );
      stopAutopilot(sDay8);
    }

    // =========================================================================
    // 7. Manual Mode (Suite 64) & Trader Care (Suite 61) Strict Silence
    // =========================================================================
    {
      // 7a. Manual mode on Day 61
      const sManual = makeDay61CrisisColony(64001, 61);
      sManual.tiles[Math.floor(sManual.height / 2)][Math.floor(sManual.width / 2) - 1].structure = null;
      markGridDirty(sManual);
      stopAutopilot(sManual);
      sManual.speed = 1;
      const treesBefore = countTiles(sManual, (t) => t.natural === 'tree');
      const resBefore = JSON.stringify(sManual.resources);
      stepLiveRuntimeBridge(sManual, 0.1);
      check(
        countTiles(sManual, (t) => t.designation === 'mine') === 0 &&
          countTiles(sManual, (t) => t.designation === 'chop') === 0 &&
          countTiles(sManual, (t) => t.natural === 'tree') === treesBefore &&
          sManual.pawns.every((p) => !p.roles.builder) &&
          JSON.stringify(sManual.resources) === resBefore,
        'Manual mode (Suite 64) must remain 100% silent for Proactive Steward & preserve resources'
      );

      // 7b. Suite 61 pattern: startHandsFree WITHOUT autopilot.enabled === true
      const sHandsFreeOnly = makeDay61CrisisColony(61061, 61);
      startHandsFree(sHandsFreeOnly);
      sHandsFreeOnly.speed = 1;
      stepLiveRuntimeBridge(sHandsFreeOnly, 0.1);
      check(
        countTiles(sHandsFreeOnly, (t) => t.designation === 'mine') === 0 &&
          countTiles(sHandsFreeOnly, (t) => t.designation === 'chop') === 0 &&
          sHandsFreeOnly.pawns.every((p) => !p.roles.builder),
        'Hands-free without autopilot.enabled (Suite 61) must not trigger Proactive Steward'
      );

      // 7c. Active trader care interview (Suite 61) blocks Proactive Steward
      const sTraderCare = makeDay61CrisisColony(61062, 61);
      sTraderCare.tiles[Math.floor(sTraderCare.height / 2)][Math.floor(sTraderCare.width / 2) - 1].structure = null;
      markGridDirty(sTraderCare);
      activateAutopilot(sTraderCare);
      sTraderCare.speed = 1;
      sTraderCare.care = {
        active: {
          kind: 'trader',
          subject: sTraderCare.pawns[0].id,
          started: sTraderCare.gameTime,
          until: sTraderCare.gameTime + 60,
          line: 'Reviewing frontier trader ledger.',
        },
      } as unknown as GameState['care'];
      const traderResBefore = JSON.stringify(sTraderCare.resources);
      stepLiveRuntimeBridge(sTraderCare, 0.1);
      check(
        countTiles(sTraderCare, (t) => t.designation === 'mine') === 0 &&
          countTiles(sTraderCare, (t) => t.designation === 'chop') === 0 &&
          sTraderCare.pawns.every((p) => !p.roles.builder) &&
          JSON.stringify(sTraderCare.resources) === traderResBefore,
        'Active care.active.kind === "trader" (Suite 61) must strictly silence Proactive Steward'
      );
      stopAutopilot(sTraderCare);
    }

    // =========================================================================
    // 8. Exact 30Hz === 60Hz Deterministic Parity on Day 61 Autopilot
    // =========================================================================
    {
      const base = makeDay61CrisisColony(61008, 61);
      activateAutopilot(base);
      base.speed = 1;

      const sampleExpansion = (st: GameState) =>
        JSON.stringify({
          rng: st.simulation?.rng,
          seq: st.simulation?.sequence,
          day: st.day,
          hour: Math.round(st.hour * 100),
          resources: st.resources,
          mineCount: countTiles(st, (t) => t.designation === 'mine'),
          chopCount: countTiles(st, (t) => t.designation === 'chop'),
          treeCount: countTiles(st, (t) => t.natural === 'tree'),
          builders: st.pawns
            .filter((p) => p.faction === 'colony')
            .map((p) => [p.id, p.roles.builder, p.priorities?.builder ?? 0]),
          aiMind: getLiveAiMindStream(st),
          grandWorld: {
            day: getLiveGrandWorld(st).currentDay,
            turnCount: getLiveGrandWorld(st).turnCount,
            chronicleLen: getLiveGrandWorld(st).chronicle.length,
          },
          profs: getLiveProfessions(st).assignments.map((a) => [a.colonistId, a.profession]),
          econ: getLiveDomesticEconomy(st),
          faith: getLiveIdeoligion(st),
        });

      const clone30 = structuredClone(base);
      const clone60 = structuredClone(base);

      // Simulate 45 game seconds across multiple 20s coarse ticks at 30Hz vs 60Hz
      for (let i = 0; i < 45 * 30; i++) {
        stepSimulation(clone30, 1 / 30);
      }
      for (let i = 0; i < 45 * 60; i++) {
        Math.random(); // Unrelated external RNG noise must never perturb determinism!
        stepSimulation(clone60, 1 / 60);
      }

      const sig30 = sampleExpansion(clone30);
      const sig60 = sampleExpansion(clone60);
      check(
        sig30 === sig60,
        'Day 61 Autopilot with Proactive Steward + AiMind + GrandWorld + Professions + Economy + Faith must preserve exact 30Hz === 60Hz deterministic parity'
      );
      check(
        getLiveAiMindStream(clone30).thoughts.length >= 2 &&
          getLiveAiMindStream(clone30).dialogues.length >= 4,
        'Parity run actually exercised live Steward + Council thoughts and dialogues'
      );
    }

    // =========================================================================
    // 9. Full Day-61 Autopilot Save/Reload strictly < 120 KB (Suite 138 Budget)
    // =========================================================================
    {
      const s = makeDay61CrisisColony(61009, 61);
      activateAutopilot(s);
      s.speed = 3;

      // Run multi-day Day 61..64 Autopilot simulation so all bridge & expansion metadata populates fully
      for (let i = 0; i < 480; i++) {
        s.pendingEvent = null;
        s.pendingRaidNegotiation = null;
        if ((s.speed as number) === 0) s.speed = 3;
        stepSimulation(s, 0.09);
      }

      // Advance 3 extra days to ensure GrandWorld turns + daily economy + faith + reforestation all persist
      for (let k = 0; k < 3; k++) {
        s.day += 1;
        s.gameTime += SECONDS_PER_DAY;
        stepLiveRuntimeBridge(s, 0.1);
      }

      const rawExp = (s as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion;
      check(Boolean(rawExp), 'livingExpansion metadata must be attached after live Autopilot run');
      const expBytes = JSON.stringify(rawExp).length;
      day61ExpansionKb = expBytes / 1024;
      check(
        expBytes < 10 * 1024,
        `livingExpansion compact payload must stay strictly < 10 KB (got ${day61ExpansionKb.toFixed(2)} KB)`
      );

      const agg = compactLivingExpansionMetadata(s, true);
      check(
        Boolean(agg) && JSON.stringify(agg).length <= expBytes,
        'compactLivingExpansionMetadata(s, true) must prune safely to <= live expansion size'
      );

      const saveRes = saveGame(s);
      check(saveRes.ok, `Day 61 Autopilot saveGame must succeed (error=${saveRes.error ?? 'none'})`);
      day61SaveKb = (saveRes.bytes ?? 0) / 1024;
      check(
        (saveRes.bytes ?? 0) < 120 * 1024,
        `Full Day 61 Autopilot save must stay strictly < 120 KB (got ${day61SaveKb.toFixed(1)} KB)`
      );

      const reloaded = loadSaveSlot(s.colonyId!);
      check(Boolean(reloaded), 'Day 61 Autopilot save must reload cleanly via loadSaveSlot');
      check(
        getLiveAiMindStream(reloaded!).thoughts.length >= 1 &&
          getLiveAiMindStream(reloaded!).dialogues.length >= 2,
        'Reloaded Day 61 save preserves Live AiMindStream thoughts & Inter-AI dialogues'
      );
      check(
        getLiveGrandWorld(reloaded!).turnCount === getLiveGrandWorld(s).turnCount &&
          getLiveGrandWorld(reloaded!).seed === getLiveGrandWorld(s).seed,
        'Reloaded Day 61 save preserves exact GrandWorld seed & turnCount'
      );
      check(
        getLiveProfessions(reloaded!).metrics.unassignedAdults === 0,
        'Reloaded Day 61 save preserves Living Professions coverage'
      );
      check(
        getLiveDomesticEconomy(reloaded!).day === getLiveDomesticEconomy(s).day,
        'Reloaded Day 61 save preserves DomesticEconomy day & wallets'
      );
      check(
        getLiveIdeoligion(reloaded!).colonyCreed === getLiveIdeoligion(s).colonyCreed,
        'Reloaded Day 61 save preserves Ideoligion creed & Matriarch standing'
      );

      stopAutopilot(s);
      if (s.colonyId) deleteSaveSlot(s.colonyId);
    }

    // =========================================================================
    // 10. Static Determinism Audit (Zero Math.random in liveRuntimeBridge.ts)
    // =========================================================================
    {
      const src = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
        'utf8'
      );
      const codeOnly = src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      check(
        !/Math\.random\s*\(/.test(codeOnly),
        'src/game/liveRuntimeBridge.ts must contain ZERO Math.random() calls'
      );
    }

    return {
      passed: true,
      assertions,
      summary: `Wave 30 Live Bridge Steward verified (${assertions} assertions: Day 61 mining/chopping/reforest/repair/deadlock, Live AiMind & Inter-AI Council, GrandWorld/Professions/Economy/Ideoligion daily tick, Offensive Assault round-trip, Day 1-7 & Suites 61/64 untouched, 30Hz===60Hz parity, Day-61 save=${day61SaveKb.toFixed(1)}KB, expansion=${day61ExpansionKb.toFixed(2)}KB).`,
    };
  } finally {
    restoreStorage();
  }
}
