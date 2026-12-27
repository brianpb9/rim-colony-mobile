import { stepDefense } from '../src/game/ai/defense';
import { canWorkHere } from '../src/game/ai/fieldSense';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { outfitLimits, reviewReadiness, witnessHit } from '../src/game/ai/readiness';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { WEAPONS } from '../src/game/constants';
import { applyToolAtTile } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState, Pawn } from '../src/game/types';

function makeCamp(): GameState {
  const s = createInitialGameState(
    'Readiness Survival',
    'temperate',
    'chill',
    'crashlanded',
    generateStartingCrew('crashlanded', true),
    [],
    false,
    false,
    true
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.resources.meal = 18;
  s.resources.wood = 70;
  s.resources.steel = 100;
  s.weaponStash = { knife: 1, pistol: 1 };
  s.research.unlocked.armory = false;
  s.research.unlocked.electricity = false;
  s.gameTime = 200;
  s.nextEventAt = 9000;
  s.speed = 1;
  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        structure: null,
        zone: 'none',
        blueprint: null,
        natural: 'none',
        designation: 'none',
        fire: 0,
        terrain: 'grass',
      });
    }
  }
  for (let y = 14; y <= 17; y++) {
    for (let x = 21; x <= 25; x++) {
      if (x === 21 || x === 25 || y === 14 || y === 17) {
        s.tiles[y][x].structure = { type: 'wood_wall', hp: 90, maxHp: 90 };
      }
    }
  }
  s.tiles[17][23].structure!.type = 'door';
  for (const [i, p] of s.pawns.entries()) {
    s.tiles[15][22 + i].structure = { type: 'bed', hp: 80, maxHp: 80 };
    Object.assign(p, {
      x: 22.5 + i,
      y: 19.5,
      rest: 90,
      food: 92,
      hp: p.maxHp,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      mentalBreakUntil: 0,
      bleeding: 0,
      hasArmor: false,
      carrying: null,
    });
    p.roles.builder = i === 2;
    p.roles.doctor = i === 0;
    p.roles.miner = true;
    if (p.priorities) {
      p.priorities.builder = 1;
      p.priorities.miner = 1;
    }
  }
  s.tiles[18][27].structure = { type: 'campfire', hp: 90, maxHp: 90 };
  s.tiles[20][27].structure = { type: 'table', hp: 90, maxHp: 90 };
  s.tiles[20][26].structure = { type: 'research_bench', hp: 90, maxHp: 90 };
  markGridDirty(s);
  return s;
}

function tickReady(s: GameState) {
  s.gameTime += 3.1;
  reviewReadiness(s);
}

export function runReadinessSurvival14Tests() {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error(msg);
    assertions++;
  };

  // 1. Disclosed outfitLimits contract remains intact.
  check(outfitLimits.steel === 242, 'outfitLimits.steel must remain 242');
  check(outfitLimits.wood === 24, 'outfitLimits.wood must remain 24');
  check(outfitLimits.keep === 30, 'outfitLimits.keep must remain 30');
  check(outfitLimits.veins === 9, 'outfitLimits.veins must remain 9');
  check(outfitLimits.radius === 24, 'outfitLimits.radius must remain 24');

  // 2. Two Bolt Rifles crafted within outfitLimits.wood (24 = 2 * 12) for 3 guards,
  //    strict honest steel/wood accounting, hard cap at 24 wood, and clean defense loan.
  {
    const s = makeCamp();
    check(getColonyIndex(s).shelteredBeds === 3, 'Expected 3 sheltered beds');
    startHandsFree(s);
    const rifleSteel = WEAPONS.rifle.craftCost!.steel!;
    const rifleWood = WEAPONS.rifle.craftCost!.wood!;
    check(rifleSteel === 32 && rifleWood === 12, 'Unexpected rifle cost');

    // First Bolt Rifle: propose then execute.
    tickReady(s);
    check(s.living?.readiness?.order?.item === 'Bolt Rifle', 'Expected first Bolt Rifle order');
    check(s.resources.steel === 100 && s.resources.wood === 70, 'No premature spend before completion');
    tickReady(s);
    check((s.weaponStash?.rifle ?? 0) === 1, 'First Bolt Rifle should be stored');
    check(s.resources.steel === 100 - rifleSteel, 'Exact steel cost for first Bolt Rifle');
    check(s.resources.wood === 70 - rifleWood, 'Exact wood cost for first Bolt Rifle');
    check(s.living?.readiness?.steel === 32 && s.living?.readiness?.wood === 12, 'Ledger tracks first rifle spend');

    // Second Bolt Rifle: must NOT be blocked by book.wood === 12 when outfitLimits.wood === 24!
    tickReady(s);
    check(s.living?.readiness?.order?.item === 'Bolt Rifle', 'Expected second Bolt Rifle order within wood cap');
    check(s.resources.steel === 68 && s.resources.wood === 58, 'No premature spend on second rifle');
    tickReady(s);
    check((s.weaponStash?.rifle ?? 0) === 2, 'Second Bolt Rifle should be stored');
    check(s.resources.steel === 100 - 2 * rifleSteel, 'Exact steel cost for second Bolt Rifle');
    check(s.resources.wood === 70 - 2 * rifleWood, 'Exact wood cost for second Bolt Rifle');
    check(s.living?.readiness?.steel === 64 && s.living?.readiness?.wood === 24, 'Ledger tracks both rifles');

    // Wood cap check: even with a 4th unequipped guard and plenty of steel/wood,
    // a 3rd Bolt Rifle must NOT exceed outfitLimits.wood (24).
    const fourth: Pawn = {
      ...structuredClone(s.pawns[2]),
      id: 'guard-4',
      name: 'Nora',
      x: 25.5,
      y: 19.5,
      weapon: 'knife',
    };
    s.pawns.push(fourth);
    s.tiles[16][22].structure = { type: 'bed', hp: 80, maxHp: 80 };
    markGridDirty(s);
    s.resources.steel = 150;
    s.resources.wood = 120;
    tickReady(s);
    tickReady(s);
    check((s.weaponStash?.rifle ?? 0) === 2, 'Must not exceed outfitLimits.wood (24) for 3rd Bolt Rifle');
    check(s.living?.readiness?.wood === 24, 'Wood ledger stays capped at 24');
    check(s.resources.steel === 150 && s.resources.wood === 120, 'No spend past wood cap');

    // Defense loan check: all 3 original guards draw long guns during raid, return cleanly after.
    s.pawns.pop();
    s.tiles[16][22].structure = null;
    markGridDirty(s);
    const beforeWeapons = s.pawns.map((p) => p.weapon);
    s.pawns.push({ ...structuredClone(s.pawns[0]), id: 'raider-1', faction: 'raider', x: 35.5, y: 19.5 });
    stepDefense(s);
    const equippedRifles = s.pawns.filter((p) => p.faction === 'colony' && p.weapon === 'rifle').length;
    check(equippedRifles === 3 && (s.weaponStash?.rifle ?? 0) === 0, 'All 3 guards should wield Bolt Rifles in raid');
    s.pawns.pop();
    stepDefense(s);
    check((s.weaponStash?.rifle ?? 0) === 2, 'Both borrowed rifles must return to stash');
    check(s.pawns.every((p, i) => p.weapon === beforeWeapons[i]), 'Original weapons restored after raid');
  }

  // 3. Closed-corner steel vein skipping, manual closed-corner non-suppression,
  //    and automatic release if an active mine becomes sealed on all 4 cardinal sides.
  {
    const s = makeCamp();
    s.resources.steel = 61; // 31 above keep=30 (< 32 needed for rifle) -> triggers seekOre
    // Build exact closed-corner geometry at (29, 18): all 4 cardinal neighbors are rock/ore,
    // while diagonal SW (28, 19) is open grass.
    s.tiles[18][29].natural = 'steel_ore';
    s.tiles[17][29].natural = 'rock';
    s.tiles[19][29].natural = 'rock';
    s.tiles[18][28].natural = 'rock';
    s.tiles[18][30].natural = 'rock';
    // Place a workable cardinal-accessible vein slightly farther away at (33, 18).
    s.tiles[18][33].natural = 'steel_ore';
    markGridDirty(s);

    startHandsFree(s);
    check(!canWorkHere(s, s.pawns[2], s.tiles[18][29]), 'Closed-corner vein must not be workable');
    check(canWorkHere(s, s.pawns[2], s.tiles[18][33]), 'Open-cardinal vein must be workable');

    tickReady(s);
    check(s.resources.steel === 61, 'Must never spend below keep=30 or grant free steel');
    check(s.tiles[18][29].designation === 'none', 'seekOre must skip closed-corner unmineable vein');
    check(s.tiles[18][33].designation === 'mine', 'seekOre must mark workable vein instead');
    check(s.living?.readiness?.mine?.x === 33 && s.living?.readiness?.mine?.y === 18, 'book.mine points to workable vein');

    // Cancel and verify manual cancel still stops autonomous mining for the session.
    applyToolAtTile(s, 33, 18, { category: 'orders', action: 'cancel' });
    tickReady(s);
    check(s.tiles[18][33].designation === 'none' && s.living?.readiness?.stopMining === true, 'Manual cancel respected');

    // Restart session: manual closed-corner mark at (29, 18) must stay untouched and NOT block (33, 18).
    endHandsFree(s);
    s.tiles[18][29].designation = 'mine';
    markGridDirty(s);
    startHandsFree(s);
    tickReady(s);
    check(s.tiles[18][29].designation === 'mine', 'Manual closed-corner order must not be erased');
    check(s.tiles[18][33].designation === 'mine', 'Unworkable manual mark must not block workable ore run');

    // If the active mine (33, 18) later becomes sealed on all 4 cardinal sides,
    // reviewReadiness must release it cleanly and mark another workable vein (35, 18).
    s.tiles[17][33].natural = 'rock';
    s.tiles[19][33].natural = 'rock';
    s.tiles[18][32].natural = 'rock';
    s.tiles[18][34].natural = 'rock';
    s.tiles[18][36].natural = 'steel_ore';
    markGridDirty(s);
    tickReady(s);
    check(s.tiles[18][33].designation === 'none', 'Newly sealed active mine must be released');
    tickReady(s);
    check(s.tiles[18][36].designation === 'mine', 'Must pivot to remaining workable vein after sealing');
  }

  // 4. Nearby unarmored colonist vest fitting & non-stalling ore sourcing when target is distant.
  {
    const s = makeCamp();
    s.research.unlocked.armory = true;
    s.resources.steel = 50; // 20 above keep=30 (enough for 15-steel vest, < 55 carbine)
    s.weaponStash = { rifle: 2, pistol: 1, knife: 1 }; // no rifle shortage
    s.tiles[18][31].natural = 'steel_ore';
    // Move doctor (pawns[0]) far away (>4 tiles from builder pawns[2]), keep pawns[1] and pawns[2] adjacent.
    s.pawns[0].x = 12.5;
    s.pawns[0].y = 19.5;
    markGridDirty(s);

    startHandsFree(s);
    tickReady(s);
    const chosenTarget = s.living?.readiness?.order?.target;
    check(chosenTarget === s.pawns[1].id || chosenTarget === s.pawns[2].id, 'Should fit nearby unarmored colonist instead of stalling on distant doctor');
    tickReady(s);
    check(s.pawns.filter((p) => p.hasArmor).length === 1 && s.resources.steel === 35, 'Nearby vest crafted for exact 15 steel');

    // Now test eyewitness priority when injured pawn walked >4 tiles away:
    // must NOT fit someone else over injured eyewitness target, AND must still trigger seekOre for carbine steel!
    const s2 = makeCamp();
    s2.research.unlocked.armory = true;
    s2.resources.steel = 50;
    s2.weaponStash = { rifle: 2, pistol: 1, knife: 1 };
    s2.tiles[18][31].natural = 'steel_ore';
    markGridDirty(s2);
    startHandsFree(s2);
    const raider: Pawn = { ...structuredClone(s2.pawns[0]), id: 'raider-vis', faction: 'raider', x: 29.5, y: 19.5, weapon: 'rifle' };
    s2.pawns.push(raider);
    stepDefense(s2);
    witnessHit(s2, s2.pawns[1], raider.id);
    raider.fleeing = true;
    stepDefense(s2);
    s2.pawns.pop();
    // Builder hears eyewitness while adjacent, then injured pawn walks far away (>4 tiles).
    s2.pawns[1].x = 12.5;
    s2.pawns[1].y = 19.5;
    tickReady(s2);
    check(!s2.living?.readiness?.order, 'Must not fit distant injured pawn out of range');
    check(s2.tiles[18][31].designation === 'mine', 'Must still seek ore for carbine while waiting for distant vest target');
  }

  // 5. Save/reload round-trip safety: authority stays out of save, zero double spend on re-grant,
  //    and closed-corner mine recovery after reload.
  {
    const s = makeCamp();
    s.resources.steel = 100;
    s.resources.wood = 70;
    startHandsFree(s);
    tickReady(s);
    check(s.living?.readiness?.order?.item === 'Bolt Rifle', 'Pending rifle order before save');

    // Simulate JSON save/reload round-trip without re-granting handsFree authority.
    const reloaded: GameState = JSON.parse(JSON.stringify(s));
    markGridDirty(reloaded);
    tickReady(reloaded);
    check((reloaded.weaponStash?.rifle ?? 0) === 0, 'Reloaded save must not craft before explicit grant');
    check(reloaded.resources.steel === 100 && reloaded.resources.wood === 70, 'No spend without active session');

    // Re-grant handsFree on reloaded save: stale order resets cleanly, new cycle crafts once with exact cost.
    startHandsFree(reloaded);
    tickReady(reloaded);
    check(reloaded.living?.readiness?.order?.item === 'Bolt Rifle', 'Fresh order queued after reload grant');
    tickReady(reloaded);
    check((reloaded.weaponStash?.rifle ?? 0) === 1, 'Rifle crafted cleanly after reload');
    check(reloaded.resources.steel === 68 && reloaded.resources.wood === 58, 'Zero double spend across save/reload');

    // Simulate a legacy save whose book.mine is stuck on a closed-corner vein in the active session.
    const stuck: GameState = JSON.parse(JSON.stringify(reloaded));
    stuck.tiles[18][29].natural = 'steel_ore';
    stuck.tiles[18][29].designation = 'mine';
    stuck.tiles[17][29].natural = 'rock';
    stuck.tiles[19][29].natural = 'rock';
    stuck.tiles[18][28].natural = 'rock';
    stuck.tiles[18][30].natural = 'rock';
    stuck.tiles[18][33].natural = 'steel_ore';
    stuck.resources.steel = 40;
    markGridDirty(stuck);
    startHandsFree(stuck);
    // Inject closed-corner mine into the live session's ledger to verify active-session recovery too.
    stuck.living!.readiness!.session = stuck.living!.sessions;
    stuck.living!.readiness!.mine = { x: 29, y: 18, plan: 'ore-legacy', decision: 'life-legacy' };
    tickReady(stuck);
    check(String(stuck.tiles[18][29].designation) === 'none', 'Legacy closed-corner mine cleared on review');
    tickReady(stuck);
    check(String(stuck.tiles[18][33].designation) === 'mine', 'Recovered to workable vein after reload');
  }

  return {
    assertions,
    detail: '2nd bolt rifle within wood cap, closed-corner ore deadlock fix, nearby vest fitting, honest reserves, and save/reload safety',
  };
}
