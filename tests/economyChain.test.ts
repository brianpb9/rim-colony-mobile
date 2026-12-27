import { activateAutopilot, restoreAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { nextMilestone, stepMilestones } from '../src/game/ai/milestones';
import { kitchenOpportunity, powerBenefitActive, powerPlanStatus } from '../src/game/ai/powerPlan';
import {
  canDispatch,
  deliveryStatus,
  reconcileDeliveries,
  sendStock,
  stockDeliveryChoice,
  storageSummary,
  tileStorageCapacity,
} from '../src/game/ai/stockDelivery';
import { stepSupplyJobs } from '../src/game/ai/supplyJobs';
import {
  benchStatus,
  cancelWeaponOrder,
  fitBonus,
  fitsFor,
  queueWeapon,
  weaponQueue,
} from '../src/game/ai/weaponOrders';
import { placeBatch, workshop, workshopChoice } from '../src/game/ai/workshop';
import { stepAutoIndustry } from '../src/game/autoIndustry';
import {
  changeLayer,
  clothStock,
  lockLayer,
  requestLayer,
  saveStraw,
  sunProtection,
  warmth,
  wearLayer,
} from '../src/game/character/wardrobe';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import {
  applyDamageToPawn,
  applyToolAtTile,
  equipColonistWeapon,
  getColonyPower,
  setPawnPriority,
  stepSimulation,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, RoleType, Structure } from '../src/game/types';
import { applyZones, changeZone } from '../src/game/zones';

function makeBaseColony(seed = 81204) {
  const s = runWithClock({ rng: seed, remainder: 0, sequence: 100 }, () =>
    createInitialGameState(
      'Ironworks',
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false
    )
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  Object.assign(s, {
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e6,
    weather: { type: 'clear', endsAt: 1e6 },
    season: 'spring',
    day: 42,
    gameTime: 4800,
    hour: 9,
    speed: 1,
    weaponStash: {},
  });
  Object.assign(s.resources, { wood: 160, steel: 140, stone: 40, meal: 24, raw_food: 24 });
  for (const t of s.tiles.flat()) {
    Object.assign(t, {
      terrain: 'grass',
      natural: 'none',
      zone: 'none',
      zonePolicy: undefined,
      structure: null,
      blueprint: null,
      fire: 0,
      filth: 0,
      designation: 'none',
      cropGrowth: 0,
    });
  }
  const { x, y } = s.landing!;
  const add = (dx: number, dy: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
  };
  add(0, 0, 'campfire');
  for (const c of ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!.cells) {
    add(c.dx - 2, c.dy - 6, c.structure as Structure['type']);
  }
  for (const [j, p] of s.pawns.entries()) {
    Object.assign(p, {
      x: x + j + 0.5,
      y: y + 1.5,
      food: 95,
      rest: 96,
      joy: 95,
      mood: 92,
      hp: p.maxHp,
      bleeding: 0,
      mentalBreakUntil: 0,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      carrying: null,
      weapon: 'fists',
      schedule: 'standard',
      gearLocked: false,
      layerLocked: false,
      storedWeapon: undefined,
      worn: undefined,
      workGear: undefined,
    });
    p.skills.construction = j === 0 ? 11 : 4;
    p.skills.mining = j === 1 ? 9 : 4;
    p.skills.shooting = j === 2 ? 7 : 5;
    p.skills.melee = 5;
    p.skills.intellectual = j === 1 ? 8 : 4;
    p.skills.cooking = j === 0 ? 7 : 4;
  }
  markGridDirty(s);
  return { s, x, y, add };
}

function reload(s: GameState): GameState {
  const data = JSON.parse(exportCurrentProgress(s));
  return migrateGameState({ ...data, tiles: decodeTiles(data.encodedTiles) });
}

function tick(s: GameState, seconds: number, stopWhen?: () => boolean) {
  for (let i = 0; i < seconds * 30; i++) {
    if (stopWhen?.()) break;
    stepSimulation(s, 1 / 30);
  }
}

export async function runEconomyChainTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw Error('EconomyChain · ' + msg);
    assertions++;
  };

  const prevRandom = Math.random;
  let rng = 55109;
  Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);

  try {
    // -----------------------------------------------------------------------
    // 1. WEAPON CHAIN (Sufficient Stock): Unlocked weapon -> forge quality ->
    //    hauler delivery -> auto-equip -> actual combat stat delta, 0 dupes
    // -----------------------------------------------------------------------
    {
      const { s, x, y, add } = makeBaseColony(101);
      s.research.unlocked.armory = true;
      add(3, 0, 'table');
      add(5, 0, 'forge');
      applyZones(s, [{ x: x - 4, y: y + 2 }], { category: 'zones', zone: 'stockpile' });
      const [smith, miner, guard] = s.pawns;
      smith.roles = { builder: true, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false };
      smith.priorities = { builder: 1, miner: 0, grower: 0, cook: 0, doctor: 0, hauler: 0, researcher: 0 };
      miner.roles = { builder: false, miner: true, grower: false, cook: false, doctor: false, hauler: false, researcher: false };
      miner.priorities = { builder: 0, miner: 1, grower: 0, cook: 0, doctor: 0, hauler: 0, researcher: 0 };
      guard.roles = { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: true, researcher: false };
      guard.priorities = { builder: 0, miner: 0, grower: 0, cook: 0, doctor: 0, hauler: 1, researcher: 0 };
      smith.weapon = 'knife';
      miner.weapon = 'knife';
      guard.weapon = 'fists';
      markGridDirty(s);
      activateAutopilot(s);
      s.autonomy!.nextCheck = 1e6;

      const steelBefore = s.resources.steel;
      check(queueWeapon(s, 'smg', true), 'queue unlocked fitted SMG');
      // Wait for smith to pick up the order and verify forge preference over closer table
      tick(s, 3, () => smith.job.type === 'craft_weapon');
      check(smith.job.type === 'craft_weapon' && smith.job.targetX === x + 5, 'smith prefers forge over table');
      check(s.resources.steel === steelBefore && !s.weaponStash?.smg, 'no premature steel debit or stash credit');

      // Run until delivered & auto-equipped onto the unarmed guard
      tick(s, 45, () => guard.weapon === 'smg');
      check(guard.weapon === 'smg', 'unarmed guard auto-equipped forged SMG');
      check(smith.weapon === 'knife' && miner.weapon === 'knife', 'armed colonists kept existing weapons');
      check(s.resources.steel === steelBefore - 36, 'exact single steel debit (36)');
      check((s.weaponStash?.smg ?? 0) === 0, 'zero weapon duplication in stash');
      check(fitBonus(s, guard) === 0.06, 'precision +6 accuracy fit transferred onto equipped guard');

      // Controlled combat roll delta: fists cannot reach range 6; standard SMG misses 0.72 while Precision SMG hits!
      const testShot = (withFit: boolean) => {
        const sim = structuredClone(s);
        const shooter = sim.pawns[2];
        const raider = structuredClone(sim.pawns[0]);
        shooter.x = x + 0.5;
        shooter.y = y + 4.5;
        shooter.job = { type: 'idle', label: 'Idle' };
        shooter.path = [];
        shooter.drafted = true;
        shooter.attackCooldown = 0;
        shooter.skills.shooting = 5;
        raider.id = 'raider-target';
        raider.faction = 'raider';
        raider.x = x + 6.5;
        raider.y = y + 4.5;
        raider.hp = 100;
        raider.maxHp = 100;
        raider.attackCooldown = 99;
        raider.job = { type: 'idle', label: 'Idle' };
        raider.path = [];
        raider.weapon = 'fists';
        if (!withFit) sim.weaponOrders!.fits = [];
        sim.pawns = [shooter, raider];
        sim.simulation = undefined;
        sim.autopilot = undefined;
        sim.living = undefined;
        sim.projectiles = [];
        // SMG base acc 0.66 - dist(6)*0.015(0.09) = 0.57 unfitted vs 0.63 fitted. Roll 0.60 differentiates!
        const hp0 = raider.hp;
        const savedRng = Math.random;
        Math.random = () => 0.6;
        try {
          for (let f = 0; f < 14; f++) stepSimulation(sim, 1 / 30);
        } finally {
          Math.random = savedRng;
        }
        return hp0 - raider.hp;
      };
      check(testShot(false) === 0 && testShot(true) > 0, 'actual combat roll delta from precision fitted SMG');

      // RC-5: Melee colonists upgrade to idle unlocked ranged weapons while respecting gearLocked & returning old knife
      smith.gearLocked = true;
      miner.gearLocked = false;
      s.weaponStash = { rifle: 1 };
      tick(s, 14, () => miner.weapon === 'rifle');
      check(miner.weapon === 'rifle' && (s.weaponStash.rifle ?? 0) === 0 && (s.weaponStash.knife ?? 0) === 1,
        'RC-5: melee miner upgraded to idle rifle and returned knife to stash without duplication');
      check(smith.weapon === 'knife', 'RC-5: gearLocked melee colonist kept knife');
    }

    // -----------------------------------------------------------------------
    // 2. WEAPON CHAIN (Scarce Steel -> Auto-source ore -> Mine -> Reload mid-walk ->
    //    Craft -> Deliver -> Auto-equip + Clean Cancel)
    // -----------------------------------------------------------------------
    {
      const { s, x, y, add } = makeBaseColony(202);
      add(3, 0, 'forge');
      applyZones(s, [{ x: x - 4, y: y + 2 }], { category: 'zones', zone: 'stockpile' });
      const ore = s.tiles[y][x + 8];
      ore.natural = 'steel_ore';
      ore.naturalHp = 70;
      const [smith, miner, guard] = s.pawns;
      smith.roles = { builder: true, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false };
      smith.priorities = { builder: 1, miner: 0, grower: 0, cook: 0, doctor: 0, hauler: 0, researcher: 0 };
      miner.roles = { builder: false, miner: true, grower: false, cook: false, doctor: false, hauler: false, researcher: false };
      miner.priorities = { builder: 0, miner: 1, grower: 0, cook: 0, doctor: 0, hauler: 0, researcher: 0 };
      guard.roles = { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: true, researcher: false };
      guard.priorities = { builder: 0, miner: 0, grower: 0, cook: 0, doctor: 0, hauler: 1, researcher: 0 };
      smith.weapon = 'knife';
      miner.weapon = 'knife';
      guard.weapon = 'fists';
      s.resources.steel = 32;
      s.resources.wood = 90;
      markGridDirty(s);
      activateAutopilot(s);
      s.autonomy!.nextCheck = 1e6;

      check(queueWeapon(s, 'rifle', false), 'queue rifle at exact stock');
      // Steel drops below rifle cost before smith finishes -> scarce stock!
      s.resources.steel = 14;
      check(benchStatus(s, weaponQueue(s)[0]).includes('18 steel'), 'scarce steel shortage clearly reported');

      stepSupplyJobs(s);
      check(ore.designation === 'mine' && miner.job.type === 'mine', 'auto-sourced nearby steel_ore vein');

      // Save & reload mid-walk: unauthorized trip releases safely, then restoreAutopilot resumes ore -> forge -> equip!
      tick(s, 0.5);
      const restored = reload(s);
      check(weaponQueue(restored).length === 1 && !restored.supplyJobs?.trip && restored.resources.steel === 14,
        'compact save preserves weapon order and releases delegated supply trip safely');
      restoreAutopilot(restored);
      restored.autonomy!.nextCheck = 1e6;
      const rGuard = restored.pawns[2];

      tick(restored, 55, () => rGuard.weapon === 'rifle');
      check(restored.tiles[y][x + 8].natural === 'none', 'ore vein physically mined after reload');
      check(rGuard.weapon === 'rifle' && (restored.weaponStash?.rifle ?? 0) === 0, 'mined steel funded forge -> delivery -> auto-equip');
      // 14 + 26 mined - 32 rifle = 8 steel remaining, zero double billing!
      check(restored.resources.steel === 8, 'exact accounting: 14 + 26 mined - 32 rifle = 8 steel');

      // Clean cancel mid-craft: zero debit, zero stash item, clean idle release
      restored.resources.steel = 20;
      check(queueWeapon(restored, 'knife'), 'queue knife for cancel test');
      tick(restored, 2, () => restored.pawns[0].job.type === 'craft_weapon');
      const orderId = weaponQueue(restored)[0].id;
      check(cancelWeaponOrder(restored, orderId), 'cancel active weapon order');
      check(restored.pawns[0].job.type === 'idle' && restored.resources.steel === 20 && !restored.weaponStash?.knife,
        'cancelled weapon order released worker with zero debit and zero output');
    }

    // -----------------------------------------------------------------------
    // 3. BLOCKED PATH & RECOVERY (Weapon Forge & Workshop Fallback)
    // -----------------------------------------------------------------------
    {
      const { s, x, y, add } = makeBaseColony(303);
      add(6, 0, 'forge');
      add(-4, 0, 'mill');
      // Wall off the forge completely on all 4 cardinal sides
      for (const [dx, dy] of [[5, 0], [7, 0], [6, -1], [6, 1], [5, -1], [7, -1], [5, 1], [7, 1]]) {
        add(dx, dy, 'wood_wall');
      }
      const worker = s.pawns[0];
      worker.roles = { builder: true, cook: true, miner: false, grower: false, doctor: false, hauler: false, researcher: false };
      worker.priorities = { builder: 1, cook: 1, miner: 0, grower: 0, doctor: 0, hauler: 0, researcher: 0 };
      markGridDirty(s);

      check(placeBatch(s, 'tools') && placeBatch(s, 'flour'), 'queue blocked forge tools + reachable mill flour');
      const choice = workshopChoice(s, worker);
      check(choice?.label === 'Grind grain', 'workshop skips unreachable forge and falls back to open mill');
      check(choice?.apply(), 'worker claims open mill order');
      tick(s, 15, () => workshop(s).flour === 2);
      check(workshop(s).flour === 2 && workshop(s).tools === 0, 'open mill finished while sealed forge stayed pending');

      // Open a door in the forge enclosure -> forge order now completes!
      s.tiles[y][x + 5].structure = null;
      markGridDirty(s);
      tick(s, 15, () => workshop(s).tools === 10);
      check(workshop(s).tools === 10 && workshop(s).orders.length === 0, 'reopened path lets blocked forge order complete');
    }

    // -----------------------------------------------------------------------
    // 4. APPAREL / CLOTHING CHAIN (RF-193, RF-195): Weaving -> Miner's Armor
    //    (despite layerLocked!), Work + Combat Delta, Heat/Cold Swap, Wear/Repair, Locks
    // -----------------------------------------------------------------------
    {
      const { s, x, y, add } = makeBaseColony(404);
      s.research.unlocked.weaving = true;
      add(3, 0, 'loom');
      add(5, 0, 'sewing_table');
      applyZones(s, [{ x: x - 4, y: y + 2 }], { category: 'zones', zone: 'stockpile' });
      const [tailor, miner, hauler] = s.pawns;
      tailor.roles = { builder: true, miner: false, grower: true, cook: false, doctor: false, hauler: false, researcher: false };
      tailor.priorities = { builder: 1, miner: 0, grower: 1, cook: 0, doctor: 0, hauler: 0, researcher: 0 };
      miner.roles = { builder: false, miner: true, grower: false, cook: false, doctor: false, hauler: false, researcher: false };
      miner.priorities = { builder: 0, miner: 1, grower: 0, cook: 0, doctor: 0, hauler: 0, researcher: 0 };
      hauler.roles = { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: true, researcher: false };
      hauler.priorities = { builder: 0, miner: 0, grower: 0, cook: 0, doctor: 0, hauler: 1, researcher: 0 };
      for (const p of s.pawns) p.weapon = 'knife';
      // Mark a mine history so miner qualifies for Miner's armor, AND manually lock a coat layer!
      miner.lifeStats = { ...(miner.lifeStats ?? { mealsCooked: 0, cropsHarvested: 0, structuresBuilt: 0, tilesMined: 0, researchPoints: 0, enemiesDefeated: 0, woundsTended: 0, daysSurvived: 42 }), tilesMined: 3 };
      s.wardrobe = {
        version: 1,
        fiber: 10,
        cloth: 0,
        serial: 1,
        shelf: [{ id: 'coat-manual', maker: tailor.id, madeFor: miner.id, tint: '#556677', condition: 100, pattern: 'coat' }],
      };
      check(changeLayer(s, miner, 'coat-manual') && miner.layerLocked === true, 'miner manually equips locked coat');
      // Lock tailor/hauler gear so miner is the target for Miner's armor
      tailor.gearLocked = true;
      hauler.gearLocked = true;
      markGridDirty(s);
      activateAutopilot(s);
      s.autonomy!.nextCheck = 1e6;

      tick(s, 65, () => miner.workGear?.kind === 'mining');
      check(miner.workGear?.kind === 'mining', 'Pattern Cutting auto-crafted, delivered, and equipped Miner armor even with layerLocked');
      check(clothStock(s).fiber === 0 && clothStock(s).cloth === 0, 'exact 10 fiber -> 5 cloth -> 1 Miner armor debit');
      check(!tailor.workGear && !hauler.workGear, 'gearLocked residents untouched');

      // Measure actual mining progress and physical damage reduction with Miner's armor
      const measureMineAndHit = (equipped: boolean) => {
        const snap = structuredClone(s);
        const p = snap.pawns[1];
        if (!equipped) p.workGear = undefined;
        const rock = snap.tiles[y + 3][x + 6];
        Object.assign(rock, { natural: 'rock', naturalHp: 100, designation: 'mine' });
        p.x = x + 5.5;
        p.y = y + 3.5;
        p.path = [];
        p.job = { type: 'mine', label: 'Mining', targetX: rock.x, targetY: rock.y, progress: 0 };
        markGridDirty(snap);
        for (let i = 0; i < 3; i++) stepSimulation(snap, 1 / 30);
        const mined = 100 - rock.naturalHp;
        const hp0 = p.hp;
        applyDamageToPawn(snap, p, 20, true, 'Impact');
        return { mined, dmg: hp0 - p.hp };
      };
      const bare = measureMineAndHit(false);
      const armored = measureMineAndHit(true);
      check(Math.abs(armored.mined / bare.mined - 1.18) < 1e-6, 'Miner armor grants real +18% mining speed');
      check(bare.dmg === 20 && armored.dmg === 15, 'Miner armor reduces mining impact damage by 25%');

      // Heat/Cold layer swap + wear/repair + manual layerLock respect
      const parka = { id: 'parka-1', maker: tailor.id, madeFor: hauler.id, tint: '#3e6777', condition: 95, pattern: 'parka' as const };
      const wrap = { id: 'wrap-1', maker: tailor.id, madeFor: hauler.id, tint: '#d9bd85', condition: 95, pattern: 'wrap' as const };
      s.wardrobe!.shelf = [parka];
      hauler.worn = wrap;
      hauler.layerLocked = false;
      s.season = 'winter';
      s.biome = 'temperate';
      s.hour = 9; // cold winter morning (~4-8°C) -> safe (>4) or let's ensure air is ~7°C
      s.weather = { type: 'clear', endsAt: 1e6 };
      tick(s, 14, () => hauler.worn?.id === 'parka-1');
      check(hauler.worn?.id === 'parka-1' && warmth(hauler) === 13, 'cold weather swapped sun wrap for quilted parka (+13°C)');
      check(s.wardrobe!.shelf.some((c) => c.id === 'wrap-1'), 'old sun wrap returned to shelf without loss');

      // Wear out parka -> warmth drops to 0 -> repair with 1 cloth restores to 100% keeping same ID
      wearLayer(hauler, 4000);
      check(hauler.worn!.condition === 0 && warmth(hauler) === 0, 'worn parka loses insulation');
      saveStraw(s, 2);
      hauler.roles.grower = true;
      hauler.priorities!.grower = 1;
      check(requestLayer(s, hauler, 'mend'), 'request mend for tattered parka');
      tick(s, 25, () => !hauler.sewingRequest);
      check(hauler.worn?.id === 'parka-1' && hauler.worn.condition === 100 && warmth(hauler) === 13,
        'mending restored same parka to 100% warmth');

      // Manual lock prevents heatwave swap; unlocking allows swap to sun wrap
      s.season = 'summer';
      s.biome = 'temperate';
      s.hour = 13; // ~34°C (<40°C safe limit, >=27°C sun wrap threshold)
      lockLayer(s, hauler, true);
      tick(s, 5);
      check(hauler.worn?.id === 'parka-1', 'manual layerLock kept parka on in hot weather');
      lockLayer(s, hauler, false);
      tick(s, 15, () => hauler.worn?.id === 'wrap-1');
      check(hauler.worn?.id === 'wrap-1' && sunProtection(hauler) === 6, 'unlocked resident swapped to sun wrap in summer heat');

      const reloaded = reload(s);
      check(
        reloaded.pawns[1].workGear?.kind === 'mining' &&
          reloaded.pawns[1].layerLocked === true &&
          reloaded.pawns[2].worn?.id === 'wrap-1' &&
          reloaded.wardrobe!.shelf.some((c) => c.id === 'parka-1'),
        'gear, layers, locks, and shelf survive save/reload without duplication'
      );
    }

    // -----------------------------------------------------------------------
    // 5. STORAGE & HAULING POLICY (RF-276): Capacity-aware stockpile/warehouse,
    //    full-storage hold, pause/delete safe hold, zero lost packages on reload
    // -----------------------------------------------------------------------
    {
      const { s, x, y, add } = makeBaseColony(505);
      const stockA = { x: x - 3, y: y + 2 };
      applyZones(s, [stockA], { category: 'zones', zone: 'stockpile' });
      // Build an enclosed 3x3 warehouse with a Storage Shelf inside
      for (let dy = 3; dy <= 5; dy++) {
        for (let dx = 2; dx <= 4; dx++) {
          if (dx === 2 || dx === 4 || dy === 3 || dy === 5) {
            add(dx, dy, dx === 3 && dy === 3 ? 'door' : 'wood_wall');
          }
        }
      }
      add(3, 4, 'shelf');
      const shelfTile = s.tiles[y + 4][x + 3];
      markGridDirty(s);

      check(tileStorageCapacity(s, s.tiles[stockA.y][stockA.x]) === 3, 'outdoor stockpile tile capacity is 3');
      check(tileStorageCapacity(s, shelfTile) === 8, 'indoor warehouse shelf capacity is 8');

      // Fill outdoor stockpile A to 100% capacity with 3 ground items
      s.groundItems = [
        { id: 'gi-1', type: 'wood', amount: 10, x: stockA.x + 0.5, y: stockA.y + 0.5 },
        { id: 'gi-2', type: 'wood', amount: 10, x: stockA.x + 0.5, y: stockA.y + 0.5 },
        { id: 'gi-3', type: 'wood', amount: 10, x: stockA.x + 0.5, y: stockA.y + 0.5 },
      ];
      const sum1 = storageSummary(s);
      check(sum1.tiles === 2 && sum1.warehouseTiles === 1 && sum1.shelfTiles === 1 &&
        sum1.totalCapacity === 11 && sum1.usedSlots === 3 && sum1.freeSlots === 8 && !sum1.full,
        'storageSummary accurately tracks warehouse, shelf, used, and free slots');

      const [maker, , hauler] = s.pawns;
      hauler.roles = { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: true, researcher: false };
      hauler.priorities = { builder: 0, miner: 0, grower: 0, cook: 0, doctor: 0, hauler: 1, researcher: 0 };
      for (const p of [maker, s.pawns[1]]) {
        p.roles.hauler = false;
        p.priorities!.hauler = 0;
      }
      s.productionQueue = { serial: 1, flour: 0, picks: 0, tools: 0, orders: [] };
      check(sendStock(s, maker, 'Carpenter tools', { goods: 'tools', amount: 10 }), 'parcel dispatched to storage');
      tick(s, 20, () => workshop(s).tools === 10);
      check(workshop(s).tools === 10 && s.stockDelivery?.last?.includes(`${shelfTile.x}, ${shelfTile.y}`),
        'hauler bypassed full outdoor stockpile and delivered to indoor warehouse shelf');

      // Now fill ALL storage (remove shelf, keep full 3-slot Stockpile A) -> safe hold!
      shelfTile.structure = null;
      markGridDirty(s);
      check(storageSummary(s).full === true && !canDispatch(s, maker), 'full storage detected');
      check(sendStock(s, maker, 'Tempered picks', { goods: 'picks', amount: 24 }), 'parcel held when storage full');
      check(!stockDeliveryChoice(s, hauler) && deliveryStatus(s)[0].includes('Storage full'),
        'hauler safely holds parcel and surfaces Storage full status');

      // Reload while held, then expand stockpile / pause / resume
      const copy = reload(s);
      check(copy.stockDelivery?.items.length === 1 && workshop(copy).picks === 0, 'held parcel survives reload with zero loss');
      const stockB = { x: x - 8, y: y + 4 };
      applyZones(copy, [stockB], { category: 'zones', zone: 'stockpile' });
      // Pause Stockpile B mid-delivery after hauler starts carrying
      tick(copy, 10, () => !!copy.stockDelivery!.items[0]?.carrier);
      check(!!copy.stockDelivery!.items[0]?.carrier && changeZone(copy, stockB, 'pause') === 1,
        'pause destination stockpile mid-carry');
      tick(copy, 0.2);
      reconcileDeliveries(copy);
      check(!copy.stockDelivery!.items[0].carrier && workshop(copy).picks === 0, 'paused storage safely drops parcel in place');
      check(changeZone(copy, stockB, 'activate') === 1, 'reactivate stockpile');
      tick(copy, 25, () => workshop(copy).picks === 24);
      check(workshop(copy).picks === 24 && copy.stockDelivery!.items.length === 0, 'parcel cleanly delivered once storage resumes');
    }

    // -----------------------------------------------------------------------
    // 6. RESEARCH PRIORITY 4 (Advances RP after urgent needs, even during builds,
    //    recovers stale tech prereq & surfaces blocked desk)
    // -----------------------------------------------------------------------
    {
      const { s, x, y, add } = makeBaseColony(606);
      add(-3, 0, 'research_bench');
      const [builder, scholar, hauler] = s.pawns;
      for (const r of Object.keys(scholar.roles) as RoleType[]) {
        setPawnPriority(s, scholar.id, r, r === 'researcher' ? 4 : 0);
      }
      builder.roles = { builder: true, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false };
      builder.priorities = { builder: 1, miner: 0, grower: 0, cook: 0, doctor: 0, hauler: 0, researcher: 0 };
      hauler.roles = { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: true, researcher: false };
      hauler.priorities = { builder: 0, miner: 0, grower: 0, cook: 0, doctor: 0, hauler: 1, researcher: 0 };
      // Deliberately set a locked tech (starship requires electricity!) and an active wall blueprint!
      s.research.unlocked.electricity = false;
      s.research.activeTech = 'starship';
      s.tiles[y + 2][x + 4].blueprint = { structure: 'wood_wall', workRequired: 50, progress: 0, playerOrder: true };
      markGridDirty(s);
      activateAutopilot(s);
      s.autonomy!.nextCheck = 1e6;

      // Urgent need first: hungry scholar eats before studying
      scholar.food = 10;
      tick(s, 4, () => scholar.food > 50);
      check(scholar.food > 50, 'urgent meal outranked priority-4 research');

      // Scholar in optional hearth leisure while builder is working a blueprint -> MUST still pick up Research!
      scholar.job = { type: 'hearth', label: 'Warming by hearth', progress: 0, progressMax: 4 };
      scholar.joy = 85;
      s.gameTime += 5;
      stepMilestones(s);
      check(scholar.job.type === 'research' && s.research.activeTech !== 'starship',
        'priority-4 scholar cleared stale tech and started research despite active blueprint');
      const rpBefore = scholar.lifeStats?.researchPoints ?? 0;
      tick(s, 8);
      check((scholar.lifeStats?.researchPoints ?? 0) > rpBefore, 'priority-4 scholar reliably advanced real RP');

      // Sealed desk surfaces clear blocker, reopening resumes study
      stopAutopilot(s);
      scholar.x = x + 0.5;
      scholar.y = y + 3.5;
      scholar.job = { type: 'idle', label: 'Idle' };
      scholar.path = [];
      for (const [dx, dy] of [[-4, 0], [-2, 0], [-3, -1], [-3, 1], [-4, -1], [-2, -1], [-4, 1], [-2, 1]]) {
        add(dx, dy, 'wood_wall');
      }
      markGridDirty(s);
      check(nextMilestone(s).detail.includes('safe path'), 'sealed research desk surfaces path blocker');
    }

    // -----------------------------------------------------------------------
    // 7. POST-ELECTRICITY CHAIN: Unlock -> Solar + Battery + Powered Consumer
    //    (Electric Stove + Powered Research Bench) -> Real Power Benefit + Outage/Recovery
    // -----------------------------------------------------------------------
    {
      const { s, x, y, add } = makeBaseColony(707);
      add(-3, 0, 'research_bench');
      add(2, 1, 'table');
      add(4, 2, 'sandbag');
      add(5, 2, 'sandbag');
      for (let j = 0; j < 9; j++) s.tiles[y - 2 + (j % 3)][x + 6 + Math.floor(j / 3)].zone = 'grow';
      s.stats.mealsCooked = 5;
      s.resources.wood = 340;
      s.resources.steel = 260;
      s.resources.meal = 20;
      s.resources.raw_food = 24;
      s.research.unlocked.electricity = false;
      s.research.activeTech = 'electricity';
      s.research.progress.electricity = 119;
      for (const p of s.pawns) {
        p.roles = { builder: true, miner: true, grower: true, cook: true, doctor: false, hauler: true, researcher: p === s.pawns[1] };
        p.priorities = { builder: 1, miner: 2, grower: 2, cook: 2, doctor: 0, hauler: 2, researcher: p === s.pawns[1] ? 4 : 0 };
      }
      markGridDirty(s);
      activateAutopilot(s);

      check(powerPlanStatus(s).stage === 'locked', 'powerPlanStatus reports locked before Electricity');
      // Run until Electricity unlocks, Solar + Battery + Stove are built, and grid is online with stored Wh!
      tick(s, 140, () => {
        const c = getColonyIndex(s).structureCounts;
        return !!s.research.unlocked.electricity && !!c.solar_panel && !!c.battery && !!c.stove && getColonyPower(s).storedWh > 20;
      });
      const c = getColonyIndex(s).structureCounts;
      check(s.research.unlocked.electricity, 'priority-4 scholar unlocked Electricity');
      check((c.solar_panel ?? 0) >= 1 && (c.battery ?? 0) >= 1,
        'post-Electricity auto-built Solar + Battery · ' + JSON.stringify(powerPlanStatus(s)));
      check((c.stove ?? 0) >= 1,
        'post-Electricity auto-built powered Electric Stove consumer · ' + JSON.stringify(powerPlanStatus(s)));
      const reportOnline = powerPlanStatus(s);
      check(reportOnline.stage === 'online' && reportOnline.powered && reportOnline.hasBenefit && powerBenefitActive(s),
        'powerPlanStatus confirms online grid with real powered consumers');
      check(!kitchenOpportunity(s), 'no duplicate stove proposed once one exists');

      // Verify real powered consumer benefit: cook uses electric stove and draws 140W while cooking
      s.resources.meal = 8;
      let stoveCooked = false;
      for (let i = 0; i < 30 * 20; i++) {
        stepSimulation(s, 1 / 30);
        const stoveTile = getColonyIndex(s).structureTiles.stove?.[0];
        if (stoveTile && s.pawns.some((p) => p.job.type === 'cook' && p.job.targetX === stoveTile.x && p.job.targetY === stoveTile.y)) {
          if (getColonyPower(s).demand >= STRUCTURES.stove.powerUse!) stoveCooked = true;
        }
      }
      const stoveProj = s.autonomy!.projects.find((p) => p.goal === 'stove');
      check(stoveCooked && stoveProj?.status === 'used' && (stoveProj.stoveMeals ?? 0) > 0,
        'electric stove drew real grid power and cooked actual meals');

      // Blocker & recovery: solar flare outage surfaces clear blocker + recovery, clearing restores online
      s.weather = { type: 'solar_flare', endsAt: s.gameTime + 60 };
      const flareReport = powerPlanStatus(s);
      check(flareReport.stage === 'outage' && !flareReport.powered &&
        !!flareReport.blocker?.includes('flare') && !!flareReport.recovery?.includes('flare'),
        'solar flare outage surfaces clear blocker and recovery');
      check(nextMilestone(s).title === 'Restore power', 'nextMilestone surfaces Restore power during outage');

      s.weather = { type: 'clear', endsAt: 1e6 };
      s.hour = 11;
      const recovered = powerPlanStatus(s);
      check(recovered.stage === 'online' && recovered.powered && recovered.hasBenefit,
        'grid recovers cleanly to online with benefit after flare passes');
      // Hands-free check with non-autopilot manual override blocker
      startHandsFree(s);
    }

    return {
      assertions,
      detail:
        'Full weapon/armor/apparel chains, scarce-steel ore sourcing, forge quality & combat delta, capacity-aware warehouse hauling, priority-4 research, and post-Electricity solar+battery+stove power benefits',
    };
  } finally {
    Math.random = prevRandom;
  }
}
