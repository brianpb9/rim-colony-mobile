import { areAllHostilesFleeing, defenseTarget, stepDefense } from '../src/game/ai/defense';
import { startHandsFree } from '../src/game/ai/living';
import { activeMedic } from '../src/game/ai/rescue';
import {
  canEmergencySelfTend,
  chooseUtilityJob,
  classifyPawnActivity,
  computeSelfTendWorkDuration,
  hasActiveSelfTend,
  isSelfTending,
  shouldPreemptJob,
} from '../src/game/ai/utility';
import { markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES, WEAPONS } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState, Pawn, Structure } from '../src/game/types';

function makeCamp(seed = 171001, colonistCount = 3): GameState {
  const s = runWithClock({ rng: seed, sequence: 97000, remainder: 0 }, () =>
    createInitialGameState(
      'Triage Watch',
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
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, colonistCount);
  Object.assign(s, {
    day: 3,
    hour: 11,
    season: 'spring',
    gameTime: 300,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e7,
    weather: { type: 'clear', endsAt: 1e7 },
    weaponStash: {},
  });
  Object.assign(s.resources, {
    wood: 80,
    steel: 60,
    stone: 40,
    raw_food: 24,
    meal: 16,
    medicine: 4,
    silver: 120,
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
      food: 90,
      rest: 90,
      joy: 85,
      mood: 82,
      mentalBreakUntil: 0,
      carrying: null,
      path: [],
      job: { type: 'idle' as const, label: 'Idle' },
      weapon: 'rifle' as const,
      hasArmor: false,
      gearLocked: false,
      storedWeapon: undefined,
      schedule: 'standard' as const,
      age: 28,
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
      builder: 2,
      miner: 2,
      grower: 1,
      cook: 2,
      doctor: 1,
      hauler: 2,
      researcher: 2,
    };
    p.skills.medical = i === 0 ? 8 : 6;
    p.skills.shooting = 8;
  }

  markGridDirty(s);
  return s;
}

function makeRaider(
  id: string,
  name: string,
  x: number,
  y: number,
  weapon: Pawn['weapon'] = 'pistol',
  hp = 140
): Pawn {
  return {
    ...createColonist(x, y, 6, weapon, new Set()),
    id,
    name,
    faction: 'raider',
    factionId: 'raiders',
    raiderRole: 'flanker',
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

function tick(s: GameState, seconds: number, stopWhen?: () => boolean): number {
  let elapsed = 0;
  const steps = Math.ceil(seconds * 30);
  for (let i = 0; i < steps; i++) {
    if (stopWhen?.()) break;
    stepSimulation(s, 1 / 30);
    elapsed += 1 / 30;
  }
  return elapsed;
}

export function runWave17SelfTendMedicalTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave17SelfTendMedical · ${msg}`);
    assertions++;
  };

  const origRandom = Math.random;
  let rng = 171799;
  Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);

  try {
    // =========================================================================
    // 1. Bleeding Solo Survivor Chooses Emergency Self-Tend Over Routine Work,
    //    Scales With Medical Skill, Consumes 1 Real Medicine, Zero Free HP
    // =========================================================================
    {
      const s = makeCamp(171001, 1);
      const survivor = s.pawns[0];
      const { x, y } = s.landing!;
      // Place a priority-1 tree chop right beside the survivor to prove self-tend beats woodcutting
      const chopTile = s.tiles[y + 1][x + 2];
      Object.assign(chopTile, { natural: 'tree', naturalHp: 40, designation: 'chop' });
      markGridDirty(s);

      survivor.hp = 48;
      survivor.maxHp = 100;
      survivor.bleeding = 0.65;
      survivor.skills.medical = 8;
      s.resources.medicine = 3;

      // Verify real medical skill scaling (higher medical skill => strictly faster duration)
      const medLow: Pawn = { ...survivor, skills: { ...survivor.skills, medical: 2 } };
      const medHigh: Pawn = { ...survivor, skills: { ...survivor.skills, medical: 10 } };
      const durLow = computeSelfTendWorkDuration(s, medLow, true);
      const durHigh = computeSelfTendWorkDuration(s, medHigh, true);
      check(
        durHigh > 1.0 && durHigh < durLow,
        `Self-tend duration scales realistically with medical skill (med10=${durHigh}s < med2=${durLow}s)`
      );

      const chosen = chooseUtilityJob(s, survivor, 20, true);
      const traceWinner = survivor.lastDecisionTrace?.find((e) => e.chosen);
      check(
        chosen &&
          traceWinner?.label === 'Emergency Self-Tend' &&
          (traceWinner?.score ?? 0) >= 88 &&
          isSelfTending(survivor) &&
          hasActiveSelfTend(s, survivor),
        `Life-threatening bleeding survivor chooses Emergency Self-Tend (score=${traceWinner?.score}, label=${traceWinner?.label}, job=${survivor.job.type}/${survivor.job.label})`
      );
      check(
        classifyPawnActivity(survivor) === 'recovery',
        `Active Emergency Self-Tend classifies as recovery (not idle), got ${classifyPawnActivity(survivor)}`
      );
      check(
        survivor.bleeding === 0.65 && s.resources.medicine === 3 && survivor.hp === 48,
        'Starting self-tend does not instantaneously stop bleeding, spend medicine, or conjure free HP'
      );

      const expectedDur = computeSelfTendWorkDuration(s, survivor, true);
      const hpBefore = survivor.hp;
      const elapsed = tick(s, expectedDur + 1.5, () => survivor.bleeding === 0);
      check(
        survivor.bleeding === 0 && !survivor.dead && !survivor.downed,
        `Solo survivor completed Emergency Self-Tend and stopped bleeding (bleeding=${survivor.bleeding}, elapsed=${elapsed.toFixed(2)}s)`
      );
      check(
        elapsed >= expectedDur - 0.15,
        `Self-tend respected real work duration (elapsed=${elapsed.toFixed(2)}s, expected~${expectedDur.toFixed(2)}s)`
      );
      check(
        s.resources.medicine === 2,
        `Self-tend with stock consumed exactly 1 real medicine (3 -> ${s.resources.medicine})`
      );
      check(
        survivor.hp <= hpBefore && survivor.hp > 40,
        `Zero free HP conjured during self-tend (hpBefore=${hpBefore} -> hpAfter=${survivor.hp.toFixed(2)})`
      );
    }

    // =========================================================================
    // 2. Zero Medicine: Slower Bare-Hand Cloth Staunching at 60% Effectiveness
    //    Reduces Bleeding Realistically & Eventually Stops It (Zero Free HP/Med)
    // =========================================================================
    {
      const s = makeCamp(171002, 1);
      const survivor = s.pawns[0];
      survivor.hp = 62;
      survivor.maxHp = 100;
      survivor.bleeding = 0.75;
      survivor.skills.medical = 6;
      s.resources.medicine = 0;

      const durMed = computeSelfTendWorkDuration(s, survivor, true);
      const durBare = computeSelfTendWorkDuration(s, survivor, false);
      check(
        durBare > durMed * 1.4,
        `Bare-hand cloth staunching is realistically slower than medicine dressing (bare=${durBare}s vs med=${durMed}s)`
      );

      const hpStart = survivor.hp;
      check(chooseUtilityJob(s, survivor, 20, true), 'Bleeding solo survivor starts bare-hand staunching');
      check(
        survivor.job.label === 'Staunching bleeding' && hasActiveSelfTend(s, survivor),
        `Zero-medicine self-tend uses bare-hand cloth staunching (label="${survivor.job.label}")`
      );

      // Step through Pass 1 (60% reduction: 0.75 -> ~0.30)
      const pass1Elapsed = tick(s, durBare + 0.5, () => survivor.bleeding < 0.75);
      check(
        pass1Elapsed >= durBare - 0.15 &&
          survivor.bleeding > 0.2 &&
          survivor.bleeding <= 0.35 &&
          s.resources.medicine === 0 &&
          survivor.hp <= hpStart,
        `Pass 1 bare-hand staunching reduced bleeding by 60% with zero free medicine/HP (bleed=0.75->${survivor.bleeding}, med=${s.resources.medicine}, hp=${survivor.hp.toFixed(2)})`
      );

      // Continue stepping: remaining 0.30 > 0.20 triggers Pass 2 and clots cleanly to 0
      tick(s, durBare + 2.5, () => survivor.bleeding === 0);
      check(
        survivor.bleeding === 0 &&
          !survivor.dead &&
          s.resources.medicine === 0 &&
          survivor.hp <= hpStart,
        `Pass 2 bare-hand cloth staunching stopped bleeding completely with zero free medicine/HP (bleed=${survivor.bleeding}, med=${s.resources.medicine}, hp=${survivor.hp.toFixed(2)})`
      );
    }

    // =========================================================================
    // 3. Strict Guardrails: Immediate Hostile <=4 Tiles Blocks Self-Tend,
    //    Healthier Active Medic Yields, Healthy Colonist Untouched, Preemption Works
    // =========================================================================
    {
      const s = makeCamp(171003, 2);
      const [wounded, healthy] = s.pawns;
      // 3A: Healthy colonist never gets self-tend candidate
      wounded.bleeding = 0;
      healthy.hp = 100;
      healthy.bleeding = 0;
      check(!canEmergencySelfTend(s, healthy), 'Healthy colonist (bleeding=0) cannot trigger Emergency Self-Tend');
      chooseUtilityJob(s, healthy, 20, true);
      check(
        !(healthy.lastDecisionTrace ?? []).some((e) => e.label === 'Emergency Self-Tend'),
        'Healthy colonist decision trace has zero Emergency Self-Tend pollution'
      );
      healthy.job = { type: 'idle', label: 'Idle' };
      healthy.path = [];

      // Now wound the first colonist
      wounded.hp = 45;
      wounded.bleeding = 0.55;

      // 3B: Immediate non-fleeing hostile within 4 tiles blocks self-tend
      const closeRaider = makeRaider('r-close', 'Maw', wounded.x + 3.0, wounded.y, 'pistol', 140);
      s.pawns.push(closeRaider);
      check(
        !canEmergencySelfTend(s, wounded),
        'Immediate non-fleeing hostile within 4 tiles blocks Emergency Self-Tend'
      );

      // Once hostile is >4 tiles away (or fleeing), self-tend is eligible again
      closeRaider.x = wounded.x + 6.0;
      check(
        canEmergencySelfTend(s, wounded),
        'Hostile beyond 4 tiles permits Emergency Self-Tend when no medic is tending'
      );

      // 3C: Healthier active medic already tending yields cleanly
      healthy.job = {
        type: 'tend',
        targetId: wounded.id,
        targetX: Math.floor(wounded.x),
        targetY: Math.floor(wounded.y),
        progress: 0.5,
        progressMax: 3.6,
        rescuePhase: 'treating',
        label: `Treating ${wounded.name}`,
      };
      check(
        activeMedic(s, wounded)?.id === healthy.id && !canEmergencySelfTend(s, wounded),
        'Wounded colonist yields when a healthier medic is already actively tending them'
      );
      healthy.job = { type: 'idle', label: 'Idle' };

      // 3D: Preemption interrupts routine woodcutting on life-threatening bleeding
      wounded.job = { type: 'chop', targetX: Math.floor(wounded.x + 1), targetY: Math.floor(wounded.y), label: 'Chopping' };
      check(
        shouldPreemptJob(s, wounded) === true,
        'Life-threatening bleeding preempts routine chopping job for Emergency Self-Tend'
      );
    }

    // =========================================================================
    // 4. Fleeing-Raid Early Combat-Lock Release & Immediate Triage/Self-Tend
    //    (Zero Raider Nerfs, Zero Waiting 20s While Raiders Walk Off-Map)
    // =========================================================================
    {
      const s = makeCamp(171004, 3);
      const [medic, downedAlly, bleedingSurvivor] = s.pawns;
      const { x, y } = s.landing!;
      startHandsFree(s);

      medic.x = x + 0.5;
      medic.y = y + 1.5;
      medic.hp = 100;
      medic.bleeding = 0;

      downedAlly.x = x + 2.5;
      downedAlly.y = y + 1.5;
      downedAlly.hp = 14;
      downedAlly.downed = true;
      downedAlly.bleeding = 1.1;

      bleedingSurvivor.x = x - 1.5;
      bleedingSurvivor.y = y + 1.5;
      bleedingSurvivor.hp = 34;
      bleedingSurvivor.bleeding = 0.72;
      bleedingSurvivor.skills.medical = 8;
      s.resources.medicine = 5;

      const r1 = makeRaider('r-flee-1', 'Krag', x + 5.5, y + 3.5, 'rifle', 140);
      const r2 = makeRaider('r-flee-2', 'Vex', x + 6.5, y + 4.0, 'pistol', 140);
      s.pawns.push(r1, r2);
      markGridDirty(s);

      // Start combat under defense orders
      stepDefense(s);
      check(
        Boolean(s.defense) &&
          r1.hp === 140 &&
          r2.hp === 140 &&
          WEAPONS.rifle.damage === 25 &&
          WEAPONS.pistol.damage === 15 &&
          WEAPONS.bow.damage === 14,
        'Active raid establishes defense orders with 100% unnerfed raider HP and weapon stats'
      );

      // Raider morale breaks -> ALL remaining raiders are fleeing (still ~6 tiles away, far from map edge!)
      r1.fleeing = true;
      r2.fleeing = true;
      check(areAllHostilesFleeing(s) === true, 'areAllHostilesFleeing detects all remaining raiders withdrawing');

      // Single stepDefense call immediately releases combat lock, dispatches medic to downed ally,
      // AND starts Emergency Self-Tend on the standing bleeding survivor!
      stepDefense(s);
      check(!s.defense, 'Defense combat lock releases immediately when all remaining raiders are fleeing');
      check(
        activeMedic(s, downedAlly)?.id === medic.id,
        `Healthy colonist immediately dispatches to rescue downed ally while raiders are still fleeing (medic=${activeMedic(s, downedAlly)?.name ?? 'none'})`
      );
      check(
        hasActiveSelfTend(s, bleedingSurvivor),
        'Unhandled standing bleeding survivor immediately begins Emergency Self-Tend on raid rout'
      );

      // Run real simulation ticks while fleeing raiders are still walking off the map
      const survivorHpAtRout = bleedingSurvivor.hp;
      tick(s, 8, () => bleedingSurvivor.bleeding === 0 && downedAlly.bleeding === 0 && !downedAlly.downed);
      check(
        !bleedingSurvivor.dead &&
          bleedingSurvivor.bleeding === 0 &&
          bleedingSurvivor.hp <= survivorHpAtRout,
        `Standing survivor finished self-tend during raider withdrawal with zero free HP (hp=${bleedingSurvivor.hp.toFixed(1)}, bleed=${bleedingSurvivor.bleeding})`
      );
      check(
        !downedAlly.dead && downedAlly.bleeding === 0,
        `Downed ally was rescued and stabilized promptly during raider withdrawal (downed=${downedAlly.downed}, bleed=${downedAlly.bleeding})`
      );
      check(
        s.resources.medicine < 5,
        `Real colony medicine was consumed during field triage (5 -> ${s.resources.medicine})`
      );
    }

    // =========================================================================
    // 5. Wounded Defender in Safe Cover Self-Staunches Cleanly During Active Raid
    //    (When No Healthy Medic Is Free & Field Medkit Limit Already Reached)
    // =========================================================================
    {
      const s = makeCamp(171005, 2);
      const [woundedGuard, healthyGuard] = s.pawns;
      const { x, y } = s.landing!;
      startHandsFree(s);

      // Build a stone wall separating the wounded defender's cover from the far raider
      for (let dy = -2; dy <= 2; dy++) {
        s.tiles[y + dy][x + 2].structure = { type: 'stone_wall', hp: 300, maxHp: 300 };
      }
      woundedGuard.x = x - 0.5;
      woundedGuard.y = y + 0.5;
      woundedGuard.hp = 35;
      woundedGuard.bleeding = 0.65;
      woundedGuard.skills.medical = 8;

      healthyGuard.x = x + 1.5;
      healthyGuard.y = y - 3.5;
      healthyGuard.hp = 100;
      healthyGuard.bleeding = 0;

      const raider = makeRaider('r-siege', 'Ironjaw', x + 9.5, y + 0.5, 'pistol', 140);
      s.pawns.push(raider);
      s.resources.medicine = 4;
      markGridDirty(s);

      // Establish defense and exhaust field medkit incident limit so cover self-staunch takes over
      stepDefense(s);
      check(Boolean(s.defense), 'Defense engaged for active raider');
      s.defense!.spent = s.defense!.limit;
      woundedGuard.path = [];
      woundedGuard.x = x - 0.5;
      woundedGuard.y = y + 0.5;
      s.defense!.next = 0;

      stepDefense(s);
      check(
        hasActiveSelfTend(s, woundedGuard) && defenseTarget(s, woundedGuard) === null,
        'Wounded defender in safe cover starts self-staunching cleanly and holds fire while bandaging'
      );

      const hpBefore = woundedGuard.hp;
      const medBefore = s.resources.medicine;
      tick(s, 5, () => woundedGuard.bleeding === 0);
      check(
        woundedGuard.bleeding === 0 &&
          s.resources.medicine === medBefore - 1 &&
          s.resources.medicine >= 1 &&
          woundedGuard.hp <= hpBefore,
        `Wounded defender finished cover self-staunching with 1 real medicine, >=1 reserve, and zero free HP (bleed=${woundedGuard.bleeding}, med=${medBefore}->${s.resources.medicine}, hp=${hpBefore}->${woundedGuard.hp.toFixed(1)})`
      );
    }
  } finally {
    Math.random = origRandom;
  }

  return {
    assertions,
    detail:
      'Wave 17 Emergency Field Self-Tend (real medical skill scaling, 1 real medicine or slower 60% bare-hand cloth staunching, zero free HP/medicine, <=4 tile hostile & medic guardrails), fleeing-raid immediate combat-lock release & triage dispatch without raider nerfs, and wounded defender safe-cover self-staunching',
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.endsWith('wave17SelfTendMedical.test.ts')) {
  const store = new Map<string, string>();
  if (typeof globalThis.localStorage === 'undefined') {
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        get length() {
          return store.size;
        },
        key(i: number) {
          return [...store.keys()][i] ?? null;
        },
        getItem(k: string) {
          return store.get(String(k)) ?? null;
        },
        setItem(k: string, v: string) {
          store.set(String(k), String(v));
        },
        removeItem(k: string) {
          store.delete(String(k));
        },
        clear() {
          store.clear();
        },
      },
      writable: true,
      configurable: true,
    });
  }
  const res = runWave17SelfTendMedicalTests();
  console.log(`PASS wave17SelfTendMedical (${res.assertions} assertions): ${res.detail}`);
}
