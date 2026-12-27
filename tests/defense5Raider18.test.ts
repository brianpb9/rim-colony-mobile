import { defenseTarget, stepDefense } from '../src/game/ai/defense';
import { startHandsFree } from '../src/game/ai/living';
import { activeMedic } from '../src/game/ai/rescue';
import { markGridDirty } from '../src/game/colonyIndex';
import { WEAPONS } from '../src/game/constants';
import { spottingBonus, stepSimulation } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { isTileWalkable } from '../src/game/pathfinding';
import type { GameState, Pawn } from '../src/game/types';

function makeArena(seed = 81201): GameState {
  const s = createInitialGameState(
    'Five Raider Tactics',
    'temperate',
    'chill',
    'crashlanded',
    generateStartingCrew('crashlanded', true),
    [],
    false,
    false,
    true
  );
  s.speed = 1;
  s.nextEventAt = 99999;
  s.simulation = { rng: seed, sequence: 0, remainder: 0 };
  s.resources.medicine = 6;
  s.weaponStash = { rifle: 0, pistol: 0, charge_rifle: 0, smg: 0, bow: 0, knife: 0, club: 0 };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
      });
    }
  }
  for (const [i, p] of s.pawns.entries()) {
    Object.assign(p, {
      x: 20.5,
      y: 20.5 + i * 2,
      hp: 100,
      maxHp: 100,
      dead: false,
      downed: false,
      drafted: false,
      bleeding: 0,
      rest: 95,
      food: 95,
      weapon: 'rifle' as const,
      hasArmor: true,
      attackCooldown: 0,
      path: [],
      carrying: null,
      mentalBreakUntil: 0,
      job: { type: 'idle' as const, label: 'Idle' },
    });
    p.skills.shooting = 9;
    p.skills.medical = 8;
    p.roles.doctor = true;
    if (p.priorities) p.priorities.doctor = 1;
  }
  markGridDirty(s);
  startHandsFree(s);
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
    ...createColonist(x, y, 6, weapon, new Set()),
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

export function runDefense5Raider18Tests() {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`defense5Raider18 · ${msg}`);
    assertions++;
  };
  const origRandom = Math.random;
  let rng = 905121;
  Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);

  try {
    // 1. Focus fire: body-blocked back-row sniper vs front unarmored wounded SMG + spotting bonus
    {
      const s = makeArena(81201);
      const [d1, d2, d3] = s.pawns;
      d1.x = 20.5; d1.y = 20.5;
      d2.x = 20.5; d2.y = 22.5;
      d3.x = 20.5; d3.y = 24.5;
      // Front-row unarmored SMG raider standing directly in front of back-row sniper
      const frontSmg = makeRaider('r-front', 'Krill', 27.5, 22.5, 'smg', 'sapper', 140, false);
      const blockedSniper = makeRaider('r-sniper', 'Ash', 29.5, 22.5, 'rifle', 'sniper', 140, false);
      const armoredBreacher = makeRaider('r-armor', 'Strider', 27.5, 24.5, 'smg', 'breacher', 155, true);
      const coveredPistol = makeRaider('r-cover', 'Bane', 27.5, 20.5, 'pistol', 'flanker', 140, false);
      const finishableSmg = makeRaider('r-low', 'Viper', 27.5, 23.5, 'smg', 'flanker', 24, false);
      s.tiles[20][26].structure = { type: 'stone_wall', hp: 300, maxHp: 300 };
      s.pawns.push(frontSmg, blockedSniper, armoredBreacher, coveredPistol, finishableSmg);
      markGridDirty(s);
      stepDefense(s);

      // All 3 defenders must focus-fire the 1-shot-killable SMG raider first to cut enemy DPS immediately
      check(defenseTarget(s, d1)?.id === 'r-low', 'd1 must prioritize 1-shot killable SMG over sniper');
      check(defenseTarget(s, d2)?.id === 'r-low', 'd2 must prioritize 1-shot killable SMG over sniper');
      check(defenseTarget(s, d3)?.id === 'r-low', 'd3 must prioritize 1-shot killable SMG over sniper');

      // Remove finishable raider and mark frontSmg with an active spotter fireCall from d1
      finishableSmg.dead = true;
      frontSmg.fireCall = { from: d1.id, time: s.gameTime, x: frontSmg.x, y: frontSmg.y };
      d1.job = { type: 'attack', targetId: frontSmg.id, label: 'Firing at Krill' };
      check(spottingBonus(s, d2, frontSmg) > 0, 'spottingBonus must activate for ally firing on spotted raider');
      // d2 is directly aligned with frontSmg -> blockedSniper, so d2 must target frontSmg (NOT body-blocked sniper!)
      check(
        defenseTarget(s, d2)?.id === 'r-front',
        'd2 must target spotted front-row SMG rather than body-blocked back-row sniper'
      );
      check(
        defenseTarget(s, d3)?.id === 'r-front',
        'd3 must focus-fire spotted front-row SMG with ally instead of splitting onto armored or covered targets'
      );

      // Close melee charger within 2.5 tiles overrides distant targets
      const knifeCharger = makeRaider('r-knife', 'Gorge', 22.3, 22.5, 'knife', 'flanker', 100, false);
      s.pawns.push(knifeCharger);
      check(
        defenseTarget(s, d2)?.id === 'r-knife',
        'defender must urgently target adjacent melee charger at <2.5 tiles'
      );
    }

    // 2. Anti-1v5 blind-wall support & squad cohesion against 5 ranged raiders
    {
      const s = makeArena(81202);
      const [pinnedAlly, support1, support2] = s.pawns;
      // Wall at x=22 blocking LOS for support1 and support2 at x=21, with open lane at y=18..19
      for (let y = 20; y <= 26; y++) {
        s.tiles[y][22].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
      }
      pinnedAlly.x = 23.5; pinnedAlly.y = 22.5;
      support1.x = 21.5; support1.y = 21.5;
      support2.x = 21.5; support2.y = 22.5;
      // 5 ranged raiders in the yard (exposing open tiles to > 2.4 total exposure!)
      for (let i = 0; i < 5; i++) {
        s.pawns.push(
          makeRaider(`r5-${i}`, `Raider${i}`, 29.5, 20.5 + i, i === 4 ? 'rifle' : 'smg', i === 4 ? 'sniper' : 'sapper', 140, false)
        );
      }
      markGridDirty(s);
      stepDefense(s);
      check(
        support1.path.length > 0 || support2.path.length > 0,
        'healthy riflemen behind a wall must mobilize to support an ally pinned by 5 raiders (no >2.4 exposure freeze)'
      );
      for (const p of [support1, support2]) {
        check(
          p.path.every((pt) => isTileWalkable(s.tiles[Math.floor(pt.y)][Math.floor(pt.x)])),
          'support path must stay on valid walkable tiles'
        );
      }
    }

    // 3. Opening rifle-advantage skirmish & SMG-outrange kiting during reload
    {
      const s = makeArena(81203);
      const [d1, d2, d3] = s.pawns;
      d1.x = 20.5; d1.y = 22.5;
      d2.x = 20.5; d2.y = 23.5;
      d3.x = 20.5; d3.y = 24.5;
      // Place 3 SMG raiders inside SMG range (d=7.5) and 2 more approaching
      for (let i = 0; i < 5; i++) {
        s.pawns.push(makeRaider(`smg-${i}`, `SMG${i}`, 28.0, 21.5 + i, 'smg', 'sapper', 140, false));
      }
      stepDefense(s);
      // After firing, riflemen on reload inside 8.5 SMG range should kite back toward rifle sweet spot (>8.5)
      d1.attackCooldown = 1.4;
      d1.path = [];
      s.defense!.next = 0;
      s.defense!.reconsider[d1.id] = 0;
      stepDefense(s);
      const dest = d1.path.at(-1);
      check(
        Boolean(dest && dest.x < d1.x && d1.job.label === 'Falling back to reload'),
        'reloading rifleman inside SMG range must step back toward rifle range advantage'
      );
    }

    // 4. Cover-trap escape & critically wounded fallback behind cover while healthy allies hold
    {
      const s = makeArena(81204);
      const [wounded, healthy1, healthy2] = s.pawns;
      // Wounded defender on a 0.30 cover tile at point-blank (d=2.8) from 4 raiders
      wounded.x = 24.5; wounded.y = 22.5;
      wounded.hp = 24; wounded.bleeding = 1.3;
      wounded.attackCooldown = 0; // Ready to shoot, yet critically wounded with healthy allies!
      s.tiles[22][24].structure = { type: 'door', hp: 110, maxHp: 110 }; // 0.30 cover trap!
      healthy1.x = 21.5; healthy1.y = 20.5; healthy1.hp = 100;
      healthy2.x = 21.5; healthy2.y = 24.5; healthy2.hp = 100;
      for (let i = 0; i < 4; i++) {
        s.pawns.push(makeRaider(`trap-${i}`, `Trap${i}`, 27.3, 21.5 + i * 0.6, 'smg', 'breacher', 140, false));
      }
      markGridDirty(s);
      stepDefense(s);
      const dest = wounded.path.at(-1);
      check(
        Boolean(dest && wounded.job.label === 'Falling back to recover'),
        'critically wounded defender on low-cover tile at point-blank must disengage to recover when healthy allies cover'
      );
      check(
        Boolean(dest && Math.hypot(dest.x - 27.3, dest.y - 22.5) >= Math.hypot(wounded.x - 27.3, wounded.y - 22.5)),
        'wounded disengage must move away from enemies, never closer'
      );
    }

    // 5. SMG-volley shot discipline: ready-to-fire stationary rifleman shoots before sidestepping
    {
      const s = makeArena(81205);
      const [d1, d2, d3] = s.pawns;
      d1.x = 20.5; d1.y = 22.5; d1.attackCooldown = 0;
      d2.x = 20.5; d2.y = 20.5; d2.attackCooldown = 1.2;
      d3.x = 20.5; d3.y = 24.5; d3.attackCooldown = 1.2;
      const r1 = makeRaider('v-1', 'Viper', 28.5, 22.5, 'smg', 'sapper', 140, false);
      s.pawns.push(r1);
      stepDefense(s);
      d1.path = [];
      d1.attackCooldown = 0;
      d2.path = [];
      d2.attackCooldown = 1.2;
      // Incoming SMG rounds aimed at both d1 (ready to fire) and d2 (reloading)
      s.projectiles = [
        {
          id: 'smg-shot-1', x: 27.5, y: 22.5, vx: -25, vy: 0, targetX: 20.5, targetY: 22.5,
          damage: 11, life: 0.4, color: '#38bdf8', sourceId: r1.id, sourceFaction: 'raider',
        },
        {
          id: 'smg-shot-2', x: 27.5, y: 20.5, vx: -25, vy: 0, targetX: 20.5, targetY: 20.5,
          damage: 11, life: 0.4, color: '#38bdf8', sourceId: r1.id, sourceFaction: 'raider',
        },
      ];
      s.defense!.next = s.gameTime + 1;
      stepDefense(s);
      check(
        d1.path.length === 0,
        'stationary ready-to-fire rifleman must not abort instant 1-tick shot to dodge SMG volley'
      );
      check(
        d2.path.length === 1 && d2.job.label === 'Sidestepping fire',
        'reloading rifleman must still sidestep incoming fire cleanly'
      );
      // One tick later: d1 fires its rifle shot (attackCooldown jumps > 0) and then can dodge!
      stepSimulation(s, 1 / 30);
      check(d1.attackCooldown > 0, 'ready rifleman must actually fire on the tick rather than stalling');
    }

    // 6. Multi-raider aid() non-abandonment for stabilized downed ally + honest medkit accounting
    {
      const s = makeArena(81206);
      const [downedStable, fighter1, fighter2] = s.pawns;
      downedStable.x = 12.5; downedStable.y = 22.5;
      downedStable.downed = true;
      downedStable.hp = 24;
      downedStable.bleeding = 0;
      downedStable.stabilizedWhileDown = true;
      fighter1.x = 20.5; fighter1.y = 21.5;
      fighter2.x = 20.5; fighter2.y = 23.5;
      for (let i = 0; i < 4; i++) {
        s.pawns.push(makeRaider(`aid-${i}`, `Aid${i}`, 29.5, 21.5 + i, 'smg', 'sapper', 140, false));
      }
      const medBefore = s.resources.medicine;
      stepDefense(s);
      check(
        !activeMedic(s, downedStable) && fighter1.drafted && fighter2.drafted,
        'must not pull riflemen off a 2v4 firefight to haul an already-stabilized downed ally'
      );
      check(s.resources.medicine === medBefore, 'stabilized ally must not spend extra medicine');
    }

    // 7. Full live 3v5 raid honesty & zero-cheat verification (zero free gear, zero enemy nerfs)
    {
      const s = makeArena(81207);
      const [d1, d2, d3] = s.pawns;
      d1.x = 20.5; d1.y = 21.5; d1.weapon = 'charge_rifle';
      d2.x = 20.5; d2.y = 22.5; d2.weapon = 'rifle';
      d3.x = 20.5; d3.y = 23.5; d3.weapon = 'rifle';
      for (let y = 20; y <= 24; y++) {
        s.tiles[y][21].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
      }
      const raiders = [
        makeRaider('live-0', 'Krill', 34.5, 21.5, 'smg', 'sapper', 140, false),
        makeRaider('live-1', 'Viper', 34.5, 22.5, 'smg', 'flanker', 140, false),
        makeRaider('live-2', 'Gorge', 34.5, 23.5, 'knife', 'sapper', 140, false),
        makeRaider('live-3', 'Ash', 35.5, 22.5, 'rifle', 'sniper', 140, false),
        makeRaider('live-4', 'Strider', 35.5, 21.5, 'smg', 'breacher', 155, true),
      ];
      s.pawns.push(...raiders);
      markGridDirty(s);

      // Verify exact canonical weapon stats & raider HP untouched
      check(WEAPONS.smg.damage === 11 && WEAPONS.rifle.damage === 25, 'canonical weapon stats must remain unmodified');
      const medStart = s.resources.medicine;
      const stashStart = JSON.stringify(s.weaponStash);
      const colonistWeaponsBefore = s.pawns.filter((p) => p.faction === 'colony').map((p) => p.weapon);
      stepDefense(s);
      check(
        JSON.stringify(s.weaponStash) === stashStart &&
          JSON.stringify(s.pawns.filter((p) => p.faction === 'colony').map((p) => p.weapon)) ===
            JSON.stringify(colonistWeaponsBefore),
        'stepDefense must not mint free weapons or alter gear without stash inventory'
      );

      for (let tick = 0; tick < 30 * 45 && !s.gameOver; tick++) {
        stepSimulation(s, 1 / 30);
        if (!s.pawns.some((p) => p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing)) break;
      }
      const aliveCol = s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
      const activeRaiders = s.pawns.filter((p) => p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing).length;
      check(activeRaiders === 0 && aliveCol >= 2, `3v5 sandbag defense should defeat 5 raiders cleanly (alive=${aliveCol}, activeRaiders=${activeRaiders})`);
      check(s.resources.medicine <= medStart && s.resources.medicine >= 1, 'medicine must never increase for free or drop below reserve');
      check((s.defense?.spent ?? 0) <= (s.defense?.limit ?? 2), 'emergency medicine spend must remain within incident limit');
      // Stand down cleanly after threat clears
      stepSimulation(s, 1 / 30);
      check(!s.defense && !s.pawns.some((p) => p.faction === 'colony' && p.drafted), 'defenders must stand down cleanly after 5-raider victory');
    }

    return {
      assertions,
      detail: '5-raider focus-fire/spotting, body-block avoidance, anti-1v5 blind-wall support, SMG-outrange kiting, wounded cover-trap escape, SMG-volley shot discipline, stabilized-ally non-abandonment, and honest 3v5 raid victory',
    };
  } finally {
    Math.random = origRandom;
  }
}
