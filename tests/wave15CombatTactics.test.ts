import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { defenseTarget, stepDefense } from '../src/game/ai/defense';
import { startHandsFree } from '../src/game/ai/living';
import { activeMedic } from '../src/game/ai/rescue';
import {
  benchSeconds,
  startWeaponOrder,
  stepWeaponOrder,
  weaponQueue,
} from '../src/game/ai/weaponOrders';
import { markStoredWeapon, stepAutoEquip } from '../src/game/autoEquip';
import { ensureAutoSupplyQuotas, stepAutoIndustry } from '../src/game/autoIndustry';
import { markGridDirty } from '../src/game/colonyIndex';
import {
  deserializeTacticalMedicine17,
  evaluateRaiderMoraleAndRetreat,
  getRaiderCommanderSummary,
  getTacticalMedicine17State,
  planRaiderCommanderTactic,
  recordEnemyScoutObservation,
  recordFlankRaidExperience,
  restoreTacticalMedicine17,
  serializeTacticalMedicine17,
} from '../src/game/combat/tacticalMedicine17';
import { ROOM_PREFABS, STRUCTURES, WEAPONS } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState, Pawn, Structure } from '../src/game/types';

function makeCamp(seed = 151001): GameState {
  const s = runWithClock({ rng: seed, sequence: 95000, remainder: 0 }, () =>
    createInitialGameState(
      'Ironwatch',
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  Object.assign(s, {
    day: 2,
    hour: 10,
    season: 'spring',
    gameTime: 240,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e7,
    weather: { type: 'clear', endsAt: 1e7 },
    weaponStash: {},
  });
  Object.assign(s.resources, {
    wood: 85,
    steel: 70,
    stone: 40,
    raw_food: 30,
    meal: 18,
    medicine: 8,
    silver: 160,
  });

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        naturalHp: 0,
        cropGrowth: 0,
        crop: undefined,
        cropPlan: undefined,
        zone: 'none',
        zonePolicy: undefined,
        designation: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
        filth: 0,
      });
    }
  }

  const { x, y } = s.landing!;
  const place = (dx: number, dy: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
  };

  place(0, 0, 'campfire');
  place(2, 0, 'table');
  const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
  for (const c of dorm.cells) {
    place(c.dx - 2, c.dy - 6, c.structure as Structure['type']);
  }
  s.tiles[y + 2][x - 1].zone = 'stockpile';
  s.tiles[y + 2][x].zone = 'stockpile';

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      x: x + i + 0.5,
      y: y + 1.5,
      hp: 100,
      maxHp: 100,
      dead: false,
      downed: false,
      drafted: false,
      bleeding: 0,
      food: 92,
      rest: 92,
      joy: 88,
      mood: 84,
      mentalBreakUntil: 0,
      carrying: null,
      path: [],
      job: { type: 'idle' as const, label: 'Idle' },
      weapon: 'fists' as const,
      hasArmor: false,
      gearLocked: false,
      storedWeapon: undefined,
      schedule: 'standard' as const,
      age: 26,
      isYouth: false,
    });
    p.roles = {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    };
    p.priorities = {
      builder: i === 0 ? 1 : 2,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 1,
      hauler: 2,
      researcher: 2,
    };
    p.skills.construction = i === 0 ? 9 : 6;
    p.skills.shooting = 7 + i;
    p.skills.medical = i === 2 ? 10 : 6;
  }

  markGridDirty(s);
  return s;
}

function makeRaider(
  id: string,
  name: string,
  x: number,
  y: number,
  weapon: Pawn['weapon'],
  role: NonNullable<Pawn['raiderRole']>,
  hp = 140
): Pawn {
  return {
    ...createColonist(x, y, 6, weapon, new Set()),
    id,
    name,
    faction: 'raider',
    factionId: 'raiders',
    raiderRole: role,
    hp,
    maxHp: Math.max(hp, 140),
    hasArmor: false,
    bleeding: 0,
    downed: false,
    dead: false,
    fleeing: false,
    attackCooldown: 0,
    path: [],
    job: { type: 'attack', label: 'Raiding' },
  };
}

function tick(s: GameState, seconds: number, stopWhen?: () => boolean): void {
  for (let i = 0; i < seconds * 30; i++) {
    if (stopWhen?.()) break;
    stepSimulation(s, 1 / 30);
  }
}

export function runWave15CombatTacticsTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave15CombatTactics · ${msg}`);
    assertions++;
  };

  const origRandom = Math.random;
  let rng = 151599;
  Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);

  try {
    // =========================================================================
    // 1. Unarmed 3-Colonist Camp Under Autopilot Crafts Real Weapons (Exact
    //    Wood/Steel Debit, Zero Free Gear) & Equips Multiple Defenders via autoEquip
    // =========================================================================
    {
      const s = makeCamp(151001);
      // Place an unrelated blueprint so we prove unarmed survival weapon crafting is NOT starved by village blueprints
      s.tiles[s.landing!.y + 4][s.landing!.x + 4].blueprint = {
        structure: 'wood_wall',
        progress: 0,
        workRequired: 5,
      };
      markGridDirty(s);
      activateAutopilot(s);
      s.autonomy!.nextCheck = 1e7;

      const woodStart = s.resources.wood;
      const steelStart = s.resources.steel;
      check(
        s.pawns.every((p) => p.weapon === 'fists') && Object.keys(s.weaponStash ?? {}).length === 0,
        'Camp starts with 3 unarmed adults and empty weaponStash'
      );

      // Step autoIndustry -> must proactively queue a real paid weapon order on Day 2 (zero free stash credit!)
      stepAutoIndustry(s);
      const q1 = weaponQueue(s);
      check(
        q1.length === 1 && q1[0].autoQuota === true && Object.keys(s.weaponStash ?? {}).length === 0,
        `Autopilot queued real weapon order for unarmed adults without conjuring free gear (queued=${q1.map((o) => o.weapon).join(',')})`
      );
      check(
        s.resources.wood === woodStart && s.resources.steel === steelStart,
        'No premature resource debit before bench completion'
      );

      // Complete real bench work at the dining table -> exact real wood/steel deducted!
      const order1 = q1[0];
      const expectedCost = WEAPONS[order1.weapon].craftCost!;
      const smith = s.pawns[0];
      smith.x = s.landing!.x + 1.5;
      smith.y = s.landing!.y + 0.5;
      check(startWeaponOrder(s, smith, order1.id), 'Builder starts real weapon bench craft');
      const maxSteps = benchSeconds(order1.weapon, order1.fitted) * 45;
      for (let i = 0; i < maxSteps && weaponQueue(s).length > 0; i++) {
        stepWeaponOrder(s, smith, 1 / 30, 1);
      }
      check(
        weaponQueue(s).length === 0 &&
          s.resources.wood === woodStart - (expectedCost.wood ?? 0) &&
          s.resources.steel === steelStart - (expectedCost.steel ?? 0),
        `Bench craft deducted exact real cost (weapon=${order1.weapon}, wood=${woodStart}->${s.resources.wood}, steel=${steelStart}->${s.resources.steel})`
      );

      // Let haulers deliver parcel and autoEquip arm the first unarmed colonist
      tick(s, 30, () => s.pawns.some((p) => p.weapon !== 'fists'));
      check(
        s.pawns.filter((p) => p.weapon !== 'fists').length >= 1,
        'Real crafted weapon was delivered and equipped onto an unarmed colonist'
      );

      // Now place 2 real stockpiled rifles and verify multiple unarmed/starter colonists equip reliably
      // (including pausing at the start of a routine haul/chop transition), with zero weapon duplication
      const [p0, p1, p2] = s.pawns;
      p0.weapon = 'fists';
      p1.weapon = 'pistol';
      p2.weapon = 'fists';
      p0.job = { type: 'chop', label: 'Chopping tree', progress: 0 };
      p1.job = { type: 'idle', label: 'Idle' };
      p2.job = { type: 'haul', label: 'Hauling timber', progress: 0 };
      p0.carrying = null;
      p2.carrying = null;
      s.weaponStash = { rifle: 2 };
      s.stockDelivery = { items: [], serial: 0 };

      // Total rifles in world before autoEquip = 2 (0 held + 2 stashed)
      tick(s, 25, () => s.pawns.filter((p) => p.weapon === 'rifle').length >= 2);
      const rifleHolders = s.pawns.filter((p) => p.weapon === 'rifle').length;
      const riflesStashed = s.weaponStash?.rifle ?? 0;
      check(
        rifleHolders === 2 && riflesStashed === 0,
        `Both unarmed adults equipped stockpiled rifles with zero duplication (held=${rifleHolders}, stash=${riflesStashed})`
      );

      // Starter pistol holder upgrades cleanly when a 3rd rifle enters stockpile, returning pistol to stash
      s.weaponStash = { rifle: 1 };
      p1.job = { type: 'idle', label: 'Idle' };
      tick(s, 18, () => p1.weapon === 'rifle');
      check(
        p1.weapon === 'rifle' && (s.weaponStash?.rifle ?? 0) === 0 && (s.weaponStash?.pistol ?? 0) === 1,
        `Starter pistol carrier upgraded to stockpiled rifle and returned pistol cleanly (p1=${p1.weapon}, pistolStash=${s.weaponStash?.pistol})`
      );

      // Respect gearLocked, storedWeapon, and drafted overrides cleanly
      p0.weapon = 'fists';
      p0.gearLocked = true;
      p1.weapon = 'fists';
      markStoredWeapon(p1);
      p2.weapon = 'fists';
      p2.drafted = true;
      s.weaponStash = { bow: 3 };
      s.gameTime += 2;
      stepAutoEquip(s, () => false);
      check(
        !s.pawns.some((p) => p.job.pickup) &&
          s.pawns.every((p) => p.weapon === 'fists') &&
          (s.weaponStash?.bow ?? 0) === 3,
        'autoEquip strictly honors gearLocked, storedWeapon, and drafted overrides with zero stash mutation'
      );

      // Verify food/shelter baseline gate: without enough sheltered beds, ensureAutoSupplyQuotas does NOT bypass Day-1/2 table hold
      const sNoShelter = makeCamp(151002);
      for (const row of sNoShelter.tiles) {
        for (const t of row) {
          if (t.structure?.type === 'bed') t.structure = null;
        }
      }
      sNoShelter.resources.wood = 70;
      sNoShelter.resources.steel = 60;
      markGridDirty(sNoShelter);
      activateAutopilot(sNoShelter);
      const noShelterRes = ensureAutoSupplyQuotas(sNoShelter);
      check(
        !noShelterRes.queued.some((q) => q.startsWith('weapon:')) && weaponQueue(sNoShelter).length === 0,
        'Unarmed Day 2 survival weapon bypass waits until shelter/food baseline is met'
      );
      stopAutopilot(sNoShelter);
      stopAutopilot(s);
    }

    // =========================================================================
    // 2. Wounded Defender Peel-Back (<40% HP) + Infirmary Pull + Unnerfed Raiders
    //    + Prompt Post-Raid Rescue/Triage
    // =========================================================================
    {
      const s = makeCamp(151003);
      const { x, y } = s.landing!;
      // Place an infirmary med_bed behind cover to the west
      s.tiles[y][x - 6].structure = { type: 'med_bed', hp: 100, maxHp: 100 };
      s.tiles[y][x - 4].structure = { type: 'stone_wall', hp: 300, maxHp: 300 };
      s.tiles[y - 1][x - 4].structure = { type: 'stone_wall', hp: 300, maxHp: 300 };
      s.tiles[y + 1][x - 4].structure = { type: 'stone_wall', hp: 300, maxHp: 300 };
      markGridDirty(s);
      startHandsFree(s);

      const [wounded, cover1, cover2] = s.pawns;
      // Wounded defender at 39% HP (<40%) carrying a rifle at forward tile, healthy allies behind/adjacent
      wounded.x = x + 1.5;
      wounded.y = y + 0.5;
      wounded.hp = 39;
      wounded.maxHp = 100;
      wounded.bleeding = 0.6;
      wounded.weapon = 'rifle';
      wounded.attackCooldown = 0;

      cover1.x = x - 1.5;
      cover1.y = y - 1.5;
      cover1.hp = 100;
      cover1.weapon = 'rifle';

      cover2.x = x - 1.5;
      cover2.y = y + 1.5;
      cover2.hp = 100;
      cover2.weapon = 'rifle';

      // Two full-strength unnerfed raiders (140 HP each, full weapon damage)
      const threatNearWounded = makeRaider('r-close', 'Viper', x + 5.5, y + 0.5, 'pistol', 'flanker', 140);
      const threatFar = makeRaider('r-far', 'Ash', x + 8.5, y - 1.5, 'pistol', 'flanker', 140);
      s.pawns.push(threatNearWounded, threatFar);
      markGridDirty(s);

      stepDefense(s);
      check(
        threatNearWounded.hp === 140 &&
          WEAPONS.pistol.damage === 15 &&
          WEAPONS.bow.damage === 14 &&
          WEAPONS.rifle.damage === 25,
        'Raider HP and weapon damage are 100% unnerfed'
      );
      const dest = wounded.path.at(-1);
      check(
        Boolean(dest && wounded.job.label === 'Falling back to recover' && dest.x < wounded.x),
        `Wounded defender at 39% HP peels back toward cover/infirmary (label="${wounded.job.label}", fromX=${wounded.x} -> toX=${dest?.x})`
      );

      // Healthy defender focuses the raider threatening the wounded comrade
      const focusPick = defenseTarget(s, cover1);
      check(
        focusPick?.id === threatNearWounded.id,
        `Healthy covering defender concentrates fire on raider pressing wounded comrade (got ${focusPick?.id})`
      );

      // Incoming raider bullet must NOT cancel an active 'Falling back to recover' path
      const savedPath = JSON.stringify(wounded.path);
      s.projectiles.push({
        x: x + 4.5,
        y: y + 0.5,
        vx: -24,
        vy: 0,
        damage: 15,
        color: '#fef08a',
        sourceId: threatNearWounded.id,
        sourceFaction: 'raider',
        life: 0.6,
      });
      stepDefense(s);
      check(
        wounded.job.label === 'Falling back to recover' && JSON.stringify(wounded.path) === savedPath,
        'Incoming fire does not hijack or strand an active wounded fallback path'
      );

      // Prompt post-raid rescue/triage: when raid ends with a bleeding downed colonist, healthy medic dispatches immediately!
      wounded.downed = true;
      wounded.hp = 12;
      wounded.bleeding = 1.4;
      threatNearWounded.dead = true;
      threatFar.dead = true;
      s.projectiles = [];
      stepDefense(s);
      const responder = activeMedic(s, wounded);
      check(
        !s.defense && Boolean(responder && (responder.id === cover1.id || responder.id === cover2.id)),
        `Post-raid standDown immediately dispatches a healthy medic to bleeding downed colonist (medic=${responder?.name ?? 'none'})`
      );
    }

    // =========================================================================
    // 3. Tactical Raider Commander AI: flankMemory Adaptation, Fortified Era 2+
    //    Parley Demand, Morale Buddy-Carry Retreat & Compact <120 KB Save Budget
    // =========================================================================
    {
      // 3A: Early open camp -> probe_weak_flank with 100% English tactical callout
      const s = makeCamp(151004);
      const probePlan = planRaiderCommanderTactic(s, 35);
      check(
        probePlan.tactic === 'probe_weak_flank' &&
          Boolean(probePlan.primaryFlank) &&
          probePlan.tacticalCallout.includes('probe') &&
          probePlan.defenderCounterCue.length > 10,
        `Early camp triggers probe_weak_flank cleanly (tactic=${probePlan.tactic}, flank=${probePlan.primaryFlank})`
      );

      // 3B: Record heavy South flank defense history in flankMemory + enemy scout observation -> feint_and_flank!
      const witness = s.pawns[0];
      recordFlankRaidExperience(s, {
        flank: 'S',
        witnessId: witness.id,
        enemyWeapon: 'pistol',
        breachX: s.landing!.x,
        breachY: s.landing!.y + 8,
        casualtiesOnFlank: 0,
      });
      const tm = getTacticalMedicine17State(s);
      tm.flankMemory.S.watchpostCoverBonus = 0.65;
      tm.flankMemory.S.currentExposure = 26;
      tm.flankMemory.S.safePatrolRouteActive = true;
      recordEnemyScoutObservation(s, {
        factionId: 'raiders',
        flank: 'S',
        observedProfile: 'sandbag_line',
        observedTurrets: 1,
        observedCoverScore: 0.72,
        casualtiesSufferedHere: 3,
        scoutEscaped: true,
      });

      const feintPlan = planRaiderCommanderTactic(s, 55);
      check(
        feintPlan.tactic === 'feint_and_flank' &&
          feintPlan.feintFlank === 'S' &&
          feintPlan.primaryFlank !== 'S' &&
          feintPlan.flankScores.S > feintPlan.flankScores[feintPlan.primaryFlank],
        `Commander adapts from hardened South flankMemory to feint South and strike weaker ${feintPlan.primaryFlank} flank (tactic=${feintPlan.tactic}, feint=${feintPlan.feintFlank})`
      );

      // 3C: Well-fortified Era 2+ settlement -> parley_demand with real silver demand!
      const sFort = makeCamp(151005);
      sFort.day = 14;
      sFort.research.unlocked.electricity = true;
      sFort.research.unlocked.armory = true;
      sFort.research.unlocked.precision_turrets = true;
      for (const p of sFort.pawns) p.weapon = 'rifle';
      const { x, y } = sFort.landing!;
      sFort.tiles[y - 3][x - 3].structure = { type: 'turret', hp: 120, maxHp: 120 };
      sFort.tiles[y - 3][x + 3].structure = { type: 'turret', hp: 120, maxHp: 120 };
      for (let dx = -5; dx <= 5; dx++) {
        sFort.tiles[y + 5][x + dx].structure = { type: 'stone_wall', hp: 300, maxHp: 300 };
      }
      for (let dx = -3; dx <= 3; dx++) {
        sFort.tiles[y + 4][x + dx].structure = { type: 'sandbag', hp: 80, maxHp: 80 };
      }
      markGridDirty(sFort);

      const parleyPlan = planRaiderCommanderTactic(sFort, 70);
      check(
        parleyPlan.tactic === 'parley_demand' &&
          parleyPlan.isFortifiedEra2Plus === true &&
          parleyPlan.colonyFortificationScore >= 58 &&
          typeof parleyPlan.parleyDemandSilver === 'number' &&
          parleyPlan.parleyDemandSilver >= 60 &&
          parleyPlan.tacticalCallout.includes('silver'),
        `Fortified Era 2+ settlement triggers parley_demand cleanly (tactic=${parleyPlan.tactic}, fort=${parleyPlan.colonyFortificationScore}, silver=${parleyPlan.parleyDemandSilver})`
      );

      // 3D: Morale & Buddy-Carry Retreat + Commander Memory Bounds + Save/Reload + <120 KB Save Budget
      const sBattle = makeCamp(151006);
      for (const p of sBattle.pawns) p.weapon = 'rifle';
      const r1 = makeRaider('raider-1', 'Krag', sBattle.landing!.x + 12.5, sBattle.landing!.y + 0.5, 'rifle', 'flanker', 140);
      const r2 = makeRaider('raider-2', 'Vex', sBattle.landing!.x + 13.5, sBattle.landing!.y + 1.5, 'smg', 'flanker', 140);
      const r3 = makeRaider('raider-3', 'Brute', sBattle.landing!.x + 12.5, sBattle.landing!.y + 2.5, 'pistol', 'breacher', 140);
      const r4 = makeRaider('raider-4', 'Sable', sBattle.landing!.x + 11.5, sBattle.landing!.y + 1.5, 'pistol', 'flanker', 140);
      sBattle.pawns.push(r1, r2, r3, r4);

      // Before attrition: raiders hold formation (no premature cowardice/nerf!)
      const holdEval = evaluateRaiderMoraleAndRetreat(sBattle);
      check(
        holdEval.retreatTriggered === false && !sBattle.pawns.some((p) => p.faction === 'raider' && p.fleeing),
        `Fresh unharmed raiders hold formation without premature retreat (morale=${holdEval.moraleScore})`
      );

      // After real battle attrition (1 dead, 1 downed comrade): commander triggers rally/retreat with buddy-carry + rear-guard cover!
      r4.dead = true;
      r4.hp = 0;
      r3.downed = true;
      r3.hp = 14;
      r3.bleeding = 1.1;

      const rallyPlan = planRaiderCommanderTactic(sBattle, 60);
      check(
        rallyPlan.tactic === 'rally_and_recover_wounded' && rallyPlan.tacticalCallout.includes('wounded'),
        `Active downed raider triggers rally_and_recover_wounded plan (got ${rallyPlan.tactic})`
      );

      const retreatEval = evaluateRaiderMoraleAndRetreat(sBattle);
      const carryOrders = retreatEval.buddyOrders.filter((o) => o.role === 'carry_wounded');
      const coverOrders = retreatEval.buddyOrders.filter((o) => o.role === 'cover_extraction');
      check(
        retreatEval.retreatTriggered === true &&
          carryOrders.length >= 1 &&
          carryOrders[0].woundedId === r3.id &&
          coverOrders.length >= 1 &&
          retreatEval.recordedInMemory === true &&
          r1.fleeing === true &&
          r2.fleeing === true,
        `Broken raid executes buddy-carry + covering extraction instead of suiciding (carry=${carryOrders.length}, cover=${coverOrders.length})`
      );

      // Stress-bound commander history: even after 15 tactical cycles, history stays capped <= 8!
      for (let i = 0; i < 15; i++) {
        planRaiderCommanderTactic(sFort, 65);
      }
      const summaryBefore = getRaiderCommanderSummary(sFort);
      check(
        summaryBefore.historyCount <= 8 && summaryBefore.parleysIssued >= 16,
        `Commander memory history stays strictly bounded <= 8 (got ${summaryBefore.historyCount})`
      );

      // Round-trip serialization + total save size strictly < 120 KB
      const serialized = serializeTacticalMedicine17(sFort);
      const parsed = deserializeTacticalMedicine17(serialized);
      check(
        parsed.raiderCommander?.lastTactic === 'parley_demand' &&
          parsed.raiderCommander?.history.length === summaryBefore.historyCount,
        'raiderCommander survives serialize/deserialize round-trip cleanly'
      );

      const sRestored = makeCamp(151007);
      restoreTacticalMedicine17(sRestored, serialized);
      const restoredSummary = getRaiderCommanderSummary(sRestored);
      check(
        restoredSummary.lastTactic === 'parley_demand' && restoredSummary.historyCount <= 8,
        'restoreTacticalMedicine17 restores raiderCommander memory cleanly'
      );

      const saveBytes = Buffer.byteLength(exportCurrentProgress(sFort), 'utf8');
      check(
        saveBytes < 120 * 1024,
        `Total colony save remains compact under 120 KB budget (got ${(saveBytes / 1024).toFixed(1)} KB)`
      );
    }
  } finally {
    Math.random = origRandom;
  }

  return {
    assertions,
    detail:
      'Wave 15 smart armory weapon crafting (real debit, zero free gear), reliable autoEquip & lock/draft respect, <40% wounded peel-back & prompt post-raid triage, and Raider Commander AI (flankMemory feint, Era 2+ parley, buddy-carry retreat, <120 KB save)',
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.endsWith('wave15CombatTactics.test.ts')) {
  const res = runWave15CombatTacticsTests();
  console.log(`PASS wave15CombatTactics (${res.assertions} assertions): ${res.detail}`);
}
