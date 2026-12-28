import { defenseTarget, stepDefense, takePlayerControl } from '../src/game/ai/defense';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { outfitLimits, reviewReadiness } from '../src/game/ai/readiness';
import {
  activeMedic,
  assessRescue,
  coordinateAid,
  evacuationPath,
  rankCare,
} from '../src/game/ai/rescue';
import { isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { WEAPONS } from '../src/game/constants';
import { computeCoverBonus, hasLineOfSight, stepSimulation } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { isTileWalkable } from '../src/game/pathfinding';
import type { GameState, Pawn } from '../src/game/types';

function makeHardBiomeArena(
  biome: 'desert' | 'tundra',
  scenario: 'crashlanded' | 'lost_tribe',
  seed: number
): GameState {
  const s = createInitialGameState(
    biome === 'desert' ? 'Desert Watch' : 'Tundra Clan',
    biome,
    'classic',
    scenario,
    generateStartingCrew(scenario, true),
    [],
    false,
    false,
    true,
    false,
    seed
  );
  s.speed = 1;
  s.gameTime = 240;
  s.nextEventAt = 99999;
  s.simulation = { rng: seed, sequence: 0, remainder: 0 };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.resources.medicine = 8;
  s.resources.meal = 20;
  s.resources.wood = 90;
  s.resources.steel = 110;
  s.weaponStash = { rifle: 0, pistol: 0, charge_rifle: 0, smg: 0, bow: 0, knife: 0, club: 0 };

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: biome === 'desert' ? 'sand' : 'snow',
        natural: 'none',
        structure: null,
        blueprint: null,
        designation: 'none',
        zone: 'none',
        fire: 0,
      });
    }
  }

  for (const [i, p] of s.pawns.entries()) {
    Object.assign(p, {
      x: 24.5,
      y: 22.5 + i,
      hp: 100,
      maxHp: 100,
      dead: false,
      downed: false,
      drafted: false,
      bleeding: 0,
      rest: 92,
      food: 92,
      hasArmor: false,
      attackCooldown: 0,
      path: [],
      carrying: null,
      mentalBreakUntil: 0,
      job: { type: 'idle' as const, label: 'Idle' },
      age: 26,
      isYouth: false,
    });
    p.roles.builder = i === 0;
    p.roles.miner = true;
    p.roles.doctor = true;
    if (p.priorities) {
      p.priorities.builder = 1;
      p.priorities.miner = 1;
      p.priorities.doctor = 1;
    }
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
  hp = 140,
  hasArmor = false
): Pawn {
  return {
    ...createColonist(x, y, 8, weapon, new Set()),
    id,
    name,
    faction: 'raider',
    raiderRole: role,
    hp,
    maxHp: Math.max(hp, 140),
    hasArmor,
    bleeding: 0,
    downed: false,
    dead: false,
    fleeing: false,
    attackCooldown: 0,
    path: [],
    job: { type: 'attack', label: 'Raiding' },
  };
}

function setupReadinessCamp(
  biome: 'desert' | 'tundra',
  scenario: 'crashlanded' | 'lost_tribe',
  seed: number
): GameState {
  const s = makeHardBiomeArena(biome, scenario, seed);
  // Build enclosed dorm with enough beds for the whole crew
  for (let y = 14; y <= 18; y++) {
    for (let x = 20; x <= 26; x++) {
      if (x === 20 || x === 26 || y === 14 || y === 18) {
        s.tiles[y][x].structure = { type: 'stone_wall', hp: 340, maxHp: 340 };
      }
    }
  }
  s.tiles[18][23].structure = { type: 'door', hp: 110, maxHp: 110 };
  for (let i = 0; i < s.pawns.length; i++) {
    s.tiles[15][21 + i].structure = { type: 'bed', hp: 90, maxHp: 90 };
    s.pawns[i].x = 22.5 + (i % 3);
    s.pawns[i].y = 20.5 + Math.floor(i / 3);
  }
  s.tiles[19][27].structure = { type: 'campfire', hp: 90, maxHp: 90 };
  s.tiles[21][27].structure = { type: 'table', hp: 85, maxHp: 85 };
  s.tiles[21][26].structure = { type: 'research_bench', hp: 90, maxHp: 90 };
  s.research.unlocked.electricity = true;
  s.research.unlocked.armory = false;
  markGridDirty(s);
  return s;
}

export function runWave9HardBiomeDefenseTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave9HardBiomeDefense · ${msg}`);
    assertions++;
  };

  const origRandom = Math.random;
  let rng = 926019;
  Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);

  try {
    // 1. Honesty & canonical weapon/outfitLimits contract guard
    check(outfitLimits.steel === 242 && outfitLimits.wood === 24 && outfitLimits.keep === 30 &&
      outfitLimits.veins === 9 && outfitLimits.radius === 24,
      'disclosed outfitLimits contract must stay intact');
    check(WEAPONS.smg.damage === 11 && WEAPONS.rifle.damage === 25 && WEAPONS.charge_rifle.damage === 29,
      'canonical weapon stats must remain unmodified (zero enemy nerfs or weapon cheats)');

    // 2. Turret-Arc Mutual Fire Support Rally & Focus-Fire (powered vs unpowered)
    {
      const s = makeHardBiomeArena('desert', 'crashlanded', 92611);
      s.hour = 12;
      s.research.unlocked.electricity = true;
      s.research.unlocked.precision_turrets = true;
      // Place solar panel + battery + Auto-Turret at (28, 23) facing east raiders
      s.tiles[18][22].structure = { type: 'solar_panel', hp: 100, maxHp: 100 };
      s.tiles[18][24].structure = { type: 'battery', hp: 100, maxHp: 100 };
      s.tiles[23][28].structure = { type: 'turret', hp: 160, maxHp: 160 };
      s.tiles[22][26].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
      s.tiles[23][26].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
      s.tiles[24][26].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
      for (const p of s.pawns) {
        p.weapon = 'rifle';
        p.hasArmor = true;
        p.x = 24.5;
      }
      // Approaching raiders beyond rifle range (22 tiles east)
      for (let i = 0; i < 4; i++) {
        s.pawns.push(makeRaider(`tur-r-${i}`, `Auto${i}`, 46.5, 22.5 + i * 0.5, 'smg', 'sapper', 140, false));
      }
      markGridDirty(s);
      startHandsFree(s);
      stepDefense(s);

      const ralliedToArc = s.pawns
        .filter((p) => p.faction === 'colony')
        .filter((p) => {
          const dest = p.path.at(-1) ?? p;
          return Math.hypot(dest.x - 28.5, dest.y - 23.5) <= 6 && !isTileEnclosed(s, dest.x, dest.y);
        }).length;
      check(ralliedToArc >= 2, `defenders should rally into powered turret + sandbag arc before contact (got ${ralliedToArc}/3)`);

      // Focus-fire coordination with powered turret's active target
      const [d1] = s.pawns;
      d1.x = 26.5; d1.y = 23.5; d1.path = [];
      const nearTurretTarget = makeRaider('tur-focus', 'FrontSMG', 36.5, 23.5, 'smg', 'sapper', 140, false);
      const farSameTarget = makeRaider('tur-far', 'SideSMG', 36.5, 29.5, 'smg', 'sapper', 140, false);
      s.pawns = [...s.pawns.filter((p) => p.faction === 'colony'), nearTurretTarget, farSameTarget];
      const chosen = defenseTarget(s, d1);
      check(chosen?.id === 'tur-focus', 'defender should coordinate focus fire on powered turret active target');
    }

    // 3. Anti-Blind-Room Outdoor Cover Rally (never lock fireteam inside an enclosed blind room)
    {
      const s = makeHardBiomeArena('desert', 'crashlanded', 92612);
      // Build an enclosed wood room right next to defenders, plus outdoor sandbags facing west
      for (let y = 20; y <= 24; y++) {
        for (let x = 25; x <= 29; x++) {
          if (x === 25 || x === 29 || y === 20 || y === 24) {
            s.tiles[y][x].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
          }
        }
      }
      s.tiles[22][25].structure = { type: 'door', hp: 110, maxHp: 110 };
      // Outdoor sandbags at x=22 facing west
      s.tiles[21][22].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
      s.tiles[22][22].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
      s.tiles[23][22].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
      for (const [i, p] of s.pawns.entries()) {
        p.weapon = 'rifle';
        p.x = 24.5;
        p.y = 21.5 + i;
      }
      // Raiders approaching from the west at x=6.5 (beyond weapon range)
      for (let i = 0; i < 4; i++) {
        s.pawns.push(makeRaider(`west-${i}`, `West${i}`, 6.5, 21.5 + i * 0.5, 'smg', 'sapper', 140, false));
      }
      markGridDirty(s);
      startHandsFree(s);
      stepDefense(s);

      for (const p of s.pawns.filter((q) => q.faction === 'colony')) {
        const dest = p.path.at(-1) ?? p;
        check(!isTileEnclosed(s, dest.x, dest.y), `defender ${p.name} must NOT rally into enclosed blind room`);
        check(
          hasLineOfSight(s, dest.x, dest.y, 6.5, 22.0),
          `defender ${p.name} rally position must retain clear LOS toward approaching flank`
        );
        check(
          computeCoverBonus(s, dest, 6.5, 22.0) >= 0.55,
          `defender ${p.name} should rally onto outdoor sandbag cover (got ${computeCoverBonus(s, dest, 6.5, 22.0)})`
        );
      }
    }

    // 4. Desert Readiness: Armor-First After Armory Unlock + Pre-Armory Vein Preservation
    {
      const s = setupReadinessCamp('desert', 'crashlanded', 92613);
      s.resources.steel = 90; // 60 above keep=30 (enough for 55 carbine OR 15 vest)
      s.resources.wood = 80;
      s.weaponStash = { rifle: 2 }; // all 3 already have long guns -> upgrade phase
      s.pawns[0].weapon = 'rifle';
      s.pawns[1].weapon = 'pistol';
      s.pawns[2].weapon = 'knife';
      s.research.unlocked.armory = true;
      startHandsFree(s);

      const tickR = () => {
        s.gameTime += 3.1;
        reviewReadiness(s);
      };
      // Must fit 15-steel Composite Vests for all 3 unarmored colonists BEFORE spending 55 steel on 1 carbine!
      for (let k = 0; k < 3; k++) {
        tickR();
        check(s.living?.readiness?.order?.item === 'Composite Vest', `expected Composite Vest #${k + 1} before Carbine upgrade`);
        tickR();
      }
      check(s.pawns.filter((p) => p.hasArmor).length === 3, 'all 3 Desert colonists must receive Composite Vests first');
      check(s.resources.steel === 90 - 45, 'exact 45 steel paid for 3 vests (zero free gear)');
      check(s.living?.readiness?.steel === 45, 'readiness ledger tracks exact vest steel spend');

      // Pre-armory vein reservation check: when armory is locked and 7 veins were already marked,
      // readiness must preserve the final 2 veins for post-armory vests/carbines instead of burning all 9 early.
      const s2 = setupReadinessCamp('desert', 'crashlanded', 92614);
      for (const p of s2.pawns) p.hasArmor = true;
      s2.research.unlocked.armory = false;
      s2.weaponStash = { rifle: 2 };
      s2.resources.steel = 70; // 40 above keep (< 55)
      s2.tiles[20][31].natural = 'steel_ore';
      markGridDirty(s2);
      startHandsFree(s2);
      s2.living!.readiness = { next: 0, session: s2.living!.sessions, steel: 64, wood: 24, marked: 7 };
      s2.gameTime += 3.1;
      reviewReadiness(s2);
      check(s2.tiles[20][31].designation === 'none', 'must reserve final 2 veins when armory is still locked');
      // Unlock armory -> now those reserved veins immediately unlock for mining!
      s2.research.unlocked.armory = true;
      s2.gameTime += 3.1;
      reviewReadiness(s2);
      check(s2.tiles[20][31].designation === 'mine', 'reserved veins must immediately unlock once armory is researched');
    }

    // 5. Lost Tribe 5-Colonist Progression: Honest SMG Fallback + Zero-Ore Bow Fallback + Raid Bow->SMG/Pistol Loans
    {
      const s = setupReadinessCamp('tundra', 'lost_tribe', 92615);
      check(s.pawns.length === 5, 'Lost Tribe must have 5 colonists');
      // 5A: Armory unlocked with 48 steel budget remaining (< 55 carbine, >= 36 SMG) -> crafts honest Heavy SMG
      s.research.unlocked.armory = true;
      for (const p of s.pawns) p.hasArmor = true;
      s.weaponStash = { rifle: 2 };
      s.resources.steel = 80; // 50 above keep
      startHandsFree(s);
      s.living!.readiness = { next: 0, session: s.living!.sessions, steel: 194, wood: 24, marked: 9 }; // budget=48 (<55, >=36)
      s.gameTime += 3.1;
      reviewReadiness(s);
      check(s.living?.readiness?.order?.item === 'Heavy SMG', 'Lost Tribe with 48 remaining steel budget should craft Heavy SMG');
      s.gameTime += 3.1;
      reviewReadiness(s);
      check((s.weaponStash?.smg ?? 0) === 1 && s.resources.steel === 44, 'Heavy SMG crafted for exact 36 steel');

      // 5B: Raid weapon loan upgrades Lost Tribe bowmen to stashed SMG & Pistols and returns cleanly
      s.weaponStash = { rifle: 2, smg: 1, pistol: 1 };
      s.pawns[0].weapon = 'bow';
      s.pawns[1].weapon = 'bow';
      s.pawns[2].weapon = 'bow';
      s.pawns[3].weapon = 'club';
      s.pawns[4].weapon = 'knife';
      const origWeapons = s.pawns.map((p) => p.weapon);
      const raider = makeRaider('lt-r1', 'Ash', 38.5, 22.5, 'pistol', 'flanker', 140, false);
      s.pawns.push(raider);
      stepDefense(s);
      const col = s.pawns.filter((p) => p.faction === 'colony');
      check(col.filter((p) => p.weapon === 'rifle').length === 2, '2 Lost Tribe guards draw Bolt Rifles');
      check(col.filter((p) => p.weapon === 'smg').length === 1, 'Lost Tribe bow/melee guard draws Heavy SMG');
      check(col.filter((p) => p.weapon === 'pistol').length === 1, 'Lost Tribe guard draws stashed Autopistol');
      check(col.filter((p) => WEAPONS[p.weapon].melee).length <= 1, 'at most 1 melee guard remains when 4 ranged guns are in stash');
      // Manual takeover returns loaned weapon cleanly
      const smgHolder = col.find((p) => p.weapon === 'smg')!;
      takePlayerControl(s, smgHolder);
      check((s.weaponStash?.smg ?? 0) === 1, 'takePlayerControl returns loaned SMG cleanly');
      // Raid ends -> all remaining loaned weapons return to stash
      raider.dead = true;
      stepDefense(s);
      check(
        (s.weaponStash?.rifle ?? 0) === 2 && (s.weaponStash?.smg ?? 0) === 1 && (s.weaponStash?.pistol ?? 0) === 1,
        'all loaned Lost Tribe weapons return cleanly after raid'
      );
      check(col.every((p, i) => p.weapon === origWeapons[i]), 'original Lost Tribe weapons restored after stand-down');

      // 5C: Zero-ore map fallback crafts 22-wood Recurve Bow for melee guard without minting steel
      const sZero = setupReadinessCamp('tundra', 'lost_tribe', 92616);
      sZero.research.unlocked.armory = false;
      sZero.resources.steel = 20; // below keep=30, zero steel ore on map
      sZero.resources.wood = 110;
      sZero.pawns[3].weapon = 'club';
      startHandsFree(sZero);
      // First review sets oreBlock (no steel ore on map)
      sZero.gameTime += 3.1;
      reviewReadiness(sZero);
      check(Boolean(sZero.living?.readiness?.oreBlock), 'zero-ore map sets oreBlock honestly');
      // Next review proposes 22-wood Recurve Bow for melee guard
      sZero.gameTime += 3.1;
      reviewReadiness(sZero);
      check(sZero.living?.readiness?.order?.item === 'Recurve Bow', 'zero-ore Lost Tribe falls back to crafting 22-wood Recurve Bow');
      sZero.gameTime += 3.1;
      reviewReadiness(sZero);
      check((sZero.weaponStash?.bow ?? 0) === 1 && sZero.resources.wood === 88 && sZero.resources.steel === 20,
        'Recurve Bow costs exact 22 wood and zero free steel');
      endHandsFree(sZero);
    }

    // 6. Crossfire-Safe Triage & Evacuation (rescue.ts)
    {
      const s = makeHardBiomeArena('desert', 'crashlanded', 92617);
      const [medicA, medicB, patient] = s.pawns;
      // Put a bed across an open yard at (36, 22)
      s.tiles[22][36].structure = { type: 'bed', hp: 90, maxHp: 90 };
      medicA.x = 22.5; medicA.y = 22.5; medicA.hasArmor = true; medicA.weapon = 'rifle';
      medicB.x = 22.5; medicB.y = 23.5; medicB.hasArmor = false; medicB.weapon = 'charge_rifle';
      patient.x = 23.5; patient.y = 22.5; patient.downed = false; patient.bleeding = 0;

      // Place 2 SMG Automatons just outside normal 8.5 range (at d=10.5 from mid-yard) covering the open yard
      const auto1 = makeRaider('cf-1', 'Auto1', 30.5, 13.0, 'smg', 'sapper', 140, true);
      const auto2 = makeRaider('cf-2', 'Auto2', 31.5, 13.0, 'smg', 'sapper', 140, true);
      s.pawns.push(auto1, auto2);
      markGridDirty(s);
      startHandsFree(s);

      // Open-field carry across advancing Automaton fireline must pause (return null)
      const blockedEvac = evacuationPath(s, medicA, { x: 36.5, y: 22.5 });
      check(blockedEvac === null, 'evacuationPath must refuse open-field carry through advancing multi-raider crossfire buffer');

      // Once raiders are neutralized, evacuationPath succeeds immediately
      auto1.dead = true;
      auto2.dead = true;
      const safeEvac = evacuationPath(s, medicA, { x: 36.5, y: 22.5 });
      check(Boolean(safeEvac && safeEvac.length > 0), 'evacuationPath must resume cleanly once threats clear');

      // Under active distant fire (safe approach), armored non-carbine medic is preferred over unarmored carbine medic on close tie
      const farAuto = makeRaider('cf-3', 'FarAuto', 42.5, 22.5, 'pistol', 'flanker', 140, false);
      s.pawns.push(farAuto);
      patient.downed = true;
      patient.hp = 35;
      patient.bleeding = 1.0;
      const pick = assessRescue(s, patient, true);
      check(pick.candidate?.medic.id === medicA.id, 'under fire, armored rifle medic preferred over unarmored carbine medic on close tie');

      // Sheltered downed ally behind stone cover prioritized on close tie under fire
      const openPatient = makeRaider('open-col', 'OpenCol', 24.5, 26.5, 'rifle', 'flanker', 35, false);
      openPatient.faction = 'colony';
      openPatient.downed = true;
      openPatient.bleeding = 1.0;
      s.pawns.push(openPatient);
      s.tiles[22][24].structure = { type: 'stone_wall', hp: 340, maxHp: 340 }; // gives patient at (23.5,22.5) 0.82 cover vs farAuto at (42.5,22.5)
      markGridDirty(s);
      const ranked = rankCare(s, [openPatient, patient], [medicA], false);
      check(ranked[0]?.patient.id === patient.id, 'sheltered downed ally behind stone cover prioritized over equal-deadline open ally under fire');

      // coordinateAid must NOT pull an active free defender during 2+ raider firefight for already-stabilized non-bleeding downed ally
      s.pawns = [medicA, medicB, patient, makeRaider('f1', 'F1', 42.5, 20.5, 'smg', 'sapper'), makeRaider('f2', 'F2', 42.5, 24.5, 'smg', 'sapper')];
      patient.downed = true;
      patient.hp = 25;
      patient.bleeding = 0;
      patient.stabilizedWhileDown = true;
      s.defense = {
        version: 1, started: s.gameTime, until: s.gameTime + 20, next: s.gameTime + 5,
        order: 'delegate', controlled: [medicB.id], excluded: [], spent: 0, limit: 2, nextKit: s.gameTime + 5, reconsider: {},
      };
      coordinateAid(s);
      check(!activeMedic(s, patient), 'coordinateAid must not hijack free defender for already-stabilized downed ally during 2+ raider firefight');
    }

    // 7. Live 3v8 Desert Fortified Turret + Sandbag Defense (100% honest, zero cheats)
    {
      const s = makeHardBiomeArena('desert', 'crashlanded', 92618);
      s.hour = 12;
      s.research.unlocked.electricity = true;
      s.research.unlocked.precision_turrets = true;
      s.tiles[18][20].structure = { type: 'solar_panel', hp: 100, maxHp: 100 };
      s.tiles[18][22].structure = { type: 'battery', hp: 100, maxHp: 100 };
      s.tiles[23][28].structure = { type: 'turret', hp: 160, maxHp: 160 };
      for (let y = 21; y <= 25; y++) {
        s.tiles[y][26].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
      }
      const [c1, c2, c3] = s.pawns;
      c1.weapon = 'charge_rifle'; c1.hasArmor = true; c1.skills.shooting = 9;
      c2.weapon = 'charge_rifle'; c2.hasArmor = true; c2.skills.shooting = 9;
      c3.weapon = 'rifle'; c3.hasArmor = true; c3.skills.shooting = 9;
      c1.x = 24.5; c1.y = 22.5;
      c2.x = 24.5; c2.y = 23.5;
      c3.x = 24.5; c3.y = 24.5;

      const raiders = [
        makeRaider('r8-0', 'Auto0', 44.5, 21.5, 'smg', 'sapper', 140, false),
        makeRaider('r8-1', 'Auto1', 44.5, 22.5, 'smg', 'flanker', 140, false),
        makeRaider('r8-2', 'Auto2', 44.5, 23.5, 'smg', 'sapper', 140, true),
        makeRaider('r8-3', 'Auto3', 45.5, 22.5, 'rifle', 'sniper', 140, true),
        makeRaider('r8-4', 'Auto4', 45.5, 23.5, 'smg', 'breacher', 155, true),
        makeRaider('r8-5', 'Auto5', 45.5, 24.5, 'pistol', 'sapper', 140, false),
        makeRaider('r8-6', 'Auto6', 46.5, 22.5, 'club', 'flanker', 140, false),
        makeRaider('r8-7', 'Auto7', 46.5, 23.5, 'knife', 'sapper', 140, false),
      ];
      s.pawns.push(...raiders);
      markGridDirty(s);
      startHandsFree(s);

      const medStart = s.resources.medicine;
      for (let tick = 0; tick < 30 * 55 && !s.gameOver; tick++) {
        stepSimulation(s, 1 / 30);
        if (!s.pawns.some((p) => p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing)) break;
      }
      const aliveCol = s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
      const aliveRaiders = s.pawns.filter((p) => p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing).length;
      check(aliveRaiders === 0 && aliveCol >= 2, `3v8 turret+sandbag Desert defense should defeat 8 raiders honestly (alive=${aliveCol}, raiders=${aliveRaiders})`);
      check(s.resources.medicine <= medStart && s.resources.medicine >= 1, 'honest medicine spend with reserve preserved');
      check((s.defense?.spent ?? 0) <= 2, 'incident field-kit cap never exceeded');
      // Verify all tiles traversed remain valid
      for (const p of s.pawns.filter((q) => q.faction === 'colony' && !q.dead)) {
        const t = s.tiles[Math.floor(p.y)]?.[Math.floor(p.x)];
        check(Boolean(t && isTileWalkable(t)), `survivor ${p.name} stays on valid walkable tile`);
      }
    }

    return {
      assertions,
      detail: 'Turret-arc & outdoor cover rally, anti-blind-room check, Desert armor-first & vein preservation, Lost Tribe SMG/bow progression & raid weapon loans, crossfire-safe evacuation & combat triage, and honest 3v8 Desert defense',
    };
  } finally {
    Math.random = origRandom;
  }
}
