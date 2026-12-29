import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree } from '../src/game/ai/living';
import {
  civilizationWoodDemand,
  evaluateCivilizationPhase,
  stepCivilizationArchitect,
  stepNeighborhood,
} from '../src/game/ai/neighborhood';
import { setPolicy } from '../src/game/ai/projects';
import { analyzeAllRooms } from '../src/game/ai/roomDynamics';
import {
  benchSeconds,
  getCraftedHeirlooms,
  STARTER_WEAPON_TYPES,
  startWeaponOrder,
  stepWeaponOrder,
  weaponQueue,
} from '../src/game/ai/weaponOrders';
import {
  ensureAutoSupplyQuotas,
  getAutoSupplyQuotas,
  stepAutoIndustry,
} from '../src/game/autoIndustry';
import { getColonyIndex, isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES, WEAPONS } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { exportCurrentProgress } from '../src/game/storage';
import type { BiomeType, GameState, Structure } from '../src/game/types';

function makeVillageFixture(
  biome: BiomeType = 'temperate',
  colonistCount = 4,
  seed = 124001,
  withForest = true
): GameState {
  const s = createInitialGameState(
    `Wave12-${biome}-${seed}`,
    biome,
    'classic',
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
  const template = s.pawns[0];
  while (s.pawns.length < colonistCount) {
    const i = s.pawns.length;
    s.pawns.push({
      ...structuredClone(template),
      id: `col-w12-${i}`,
      name: i === 2 ? 'Dax' : `Settler ${i + 1}`,
    });
  }
  s.pawns.length = colonistCount;

  const { x, y } = s.landing!;
  Object.assign(s, {
    day: 4,
    hour: 10,
    season: 'spring',
    gameTime: 480,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e7,
    weather: { type: 'clear', endsAt: 1e7 },
    weaponStash: {},
  });
  Object.assign(s.resources, {
    wood: 100,
    steel: 140,
    stone: 45,
    raw_food: 60,
    meal: colonistCount * 5,
    medicine: 8,
    silver: 180,
  });

  const baseTerrain = biome === 'desert' ? 'sand' : 'grass';
  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: baseTerrain,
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

  // Plant a realistic ring of safe trees around camp for forested temperate maps.
  if (withForest) {
    for (let dy = -15; dy <= 15; dy++) {
      for (let dx = -15; dx <= 15; dx++) {
        const d = Math.hypot(dx, dy);
        if (d >= 12.5 && d <= 15.2 && (Math.abs(dx) + Math.abs(dy)) % 3 === 0) {
          const t = s.tiles[y + dy]?.[x + dx];
          if (t) {
            t.natural = 'tree';
            t.naturalHp = 30;
          }
        }
      }
    }
  }

  const place = (dx: number, dy: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
  };

  place(0, 0, 'campfire');
  place(2, 1, 'table');
  place(-2, 1, 'research_bench');
  place(4, -3, 'solar_panel');
  place(5, -3, 'battery');
  s.batteryCharge = 450;
  s.research.unlocked.electricity = true;
  s.tiles[y + 3][x - 1].zone = 'stockpile';
  s.tiles[y + 3][x].zone = 'stockpile';
  for (let i = 0; i < 4; i++) {
    s.tiles[y + 2][x + 4 + i].terrain = 'grass';
    s.tiles[y + 2][x + 4 + i].zone = 'grow';
  }

  const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
  const dormsNeeded = Math.ceil(colonistCount / 3);
  for (let d = 0; d < dormsNeeded; d++) {
    const ox = -10 + d * 6;
    const oy = -7;
    for (const c of dorm.cells) {
      const tx = x + ox + c.dx;
      const ty = y + oy + c.dy;
      const hp = STRUCTURES[c.structure].maxHp;
      s.tiles[ty][tx].structure = { type: c.structure as Structure['type'], hp, maxHp: hp };
    }
  }

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      x: x + (i % 3) - 1 + 0.5,
      y: y + Math.floor(i / 3) + 1.5,
      food: 94,
      rest: 95,
      joy: 88,
      mood: 86,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      mentalBreakUntil: 0,
      weapon: 'rifle',
      hasArmor: true,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      carrying: null,
      traits: [],
    });
    p.skills.construction = i === 0 ? 10 : 7;
    p.roles.builder = true;
    p.roles.cook = true;
    p.roles.grower = true;
    p.roles.hauler = true;
    p.roles.miner = true;
    if (p.priorities) {
      p.priorities.builder = 1;
      p.priorities.cook = 2;
      p.priorities.grower = 2;
      p.priorities.hauler = 2;
      p.priorities.miner = 2;
    }
  }

  markGridDirty(s);
  return s;
}

function finishBlueprints(s: GameState, builderId: string): number {
  let count = 0;
  for (const row of s.tiles) {
    for (const t of row) {
      if (!t.blueprint) continue;
      const st = t.blueprint.structure;
      t.blueprint = null;
      if (st === 'wood_floor' || st === 'stone_floor') {
        t.terrain = st;
      } else {
        const hp = STRUCTURES[st].maxHp;
        t.structure = {
          type: st,
          hp,
          maxHp: hp,
          history: { id: `w12-${count}`, builtDay: s.day, builtById: builderId },
        };
      }
      count++;
    }
  }
  markGridDirty(s);
  return count;
}

export function runWave12EnclosedVillageTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error(`Wave12EnclosedVillage · ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Forested Temperate Autopilot Holds Outdoor Dumping & Builds Real Enclosed
  //    Production Hall + Frontier Tavern + Indoor Workshops + Entry Walkways!
  // =========================================================================
  {
    const s = makeVillageFixture('temperate', 4, 124001, true);
    s.day = 3;
    s.resources.wood = 95; // Enough for loose mill/tavern_bar outdoors, NOT enough for 6×5 Production Hall (152W)
    s.resources.steel = 90;
    s.resources.stone = 35;
    activateAutopilot(s);

    // Day 3 wood demand MUST activate and request timber for Production Hall (127W + 25 reserve = 152W).
    const day3Demand = civilizationWoodDemand(s);
    check(
      day3Demand >= 150 && day3Demand <= 175,
      `Day 3 civilizationWoodDemand requests honest Production Hall timber (got ${day3Demand})`
    );

    // On forested Days 3-8 with wood=95 (<152W), architect MUST HOLD outdoor single-station dumping!
    const dumpedEarly = stepCivilizationArchitect(s);
    const earlyBps = getColonyIndex(s).blueprints;
    check(
      !dumpedEarly && earlyBps.length === 0 && s.resources.wood === 95,
      `Forested Day 3 colony holds outdoor workshop/venue dumping while saving for Production Hall (bps=${earlyBps.length})`
    );

    // Once woodcutters deliver honest timber (165W), builders MUST erect the real 6×5 Production Hall!
    s.resources.wood = 165;
    s.gameTime += 5;
    const woodBeforeProd = s.resources.wood;
    const placedProd = stepCivilizationArchitect(s);
    const prodBps = getColonyIndex(s).blueprints;
    check(
      placedProd &&
        prodBps.length >= 25 &&
        prodBps.some((t) => t.blueprint?.structure === 'door') &&
        prodBps.some((t) => t.blueprint?.structure === 'torch') &&
        s.resources.wood < woodBeforeProd - 100,
      `Autopilot erects real 6×5 Production Hall with paid walls/floors/door/torch (bps=${prodBps.length}, wood=${woodBeforeProd}->${s.resources.wood})`
    );
    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s);

    // Next: workshops (mill/forge/etc.) MUST place INDOORS inside the enclosed Production Hall!
    s.day = 4;
    s.resources.wood = 110;
    s.gameTime += 5;
    const placedWs = stepCivilizationArchitect(s);
    const wsBp = getColonyIndex(s).blueprints[0];
    check(
      placedWs &&
        Boolean(wsBp) &&
        isTileEnclosed(s, wsBp.x, wsBp.y),
      `Workshop (${wsBp?.blueprint?.structure}) places INDOORS inside the enclosed Production Hall`
    );
    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s);

    // Next: with wood=110 (<188W for tavern_hall), civilizationWoodDemand requests tavern_hall timber (188W),
    // and architect HOLDS outdoor tavern_bar/hearth_cafe dumping!
    s.resources.wood = 110;
    s.gameTime += 10;
    const tavernDemand = civilizationWoodDemand(s);
    check(
      tavernDemand >= 180 && tavernDemand <= 200,
      `civilizationWoodDemand advances to Frontier Tavern Hall timber (got ${tavernDemand})`
    );
    const dumpedTavern = stepCivilizationArchitect(s);
    const afterHoldBps = getColonyIndex(s).blueprints;
    check(
      !afterHoldBps.some((t) => ['tavern_bar', 'hearth_cafe', 'game_hall'].includes(t.blueprint?.structure ?? '')),
      `Forested Day 4 colony holds outdoor tavern/cafe/game dumping while saving for Tavern Hall (placed=${dumpedTavern})`
    );
    // Finish any second indoor workshop if it placed inside Production Hall.
    if (afterHoldBps.length > 0) {
      check(
        afterHoldBps.every((t) => isTileEnclosed(s, t.x, t.y)),
        'Any additional workshop while saving for Tavern Hall still places strictly indoors'
      );
      finishBlueprints(s, s.pawns[0].id);
      stepCivilizationArchitect(s);
    }

    // Deliver honest timber for Frontier Tavern (195W) -> MUST build real 6×5 Frontier Tavern Hall!
    s.resources.wood = 195;
    s.gameTime += 5;
    const woodBeforeTav = s.resources.wood;
    const steelBeforeTav = s.resources.steel;
    const placedTav = stepCivilizationArchitect(s);
    const tavBps = getColonyIndex(s).blueprints;
    check(
      placedTav &&
        tavBps.length >= 25 &&
        tavBps.some((t) => t.blueprint?.structure === 'tavern_bar') &&
        tavBps.some((t) => t.blueprint?.structure === 'table') &&
        tavBps.some((t) => t.blueprint?.structure === 'door') &&
        s.resources.wood < woodBeforeTav - 140 &&
        s.resources.steel === steelBeforeTav - (STRUCTURES.tavern_bar.cost.steel ?? 8),
      `Autopilot erects real 6×5 Frontier Tavern with walls/floors/door/bar/table/torch and exact payment (bps=${tavBps.length}, w=${woodBeforeTav}->${s.resources.wood}, st=${steelBeforeTav}->${s.resources.steel})`
    );
    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s);

    // Run additional build cycles with timber replenishment so Hearth Cafe, Entertainment Hall & Entry Walkways build!
    s.day = 5;
    for (let i = 0; i < 10; i++) {
      s.resources.wood = Math.max(s.resources.wood, 210);
      s.resources.stone = Math.max(s.resources.stone, 40);
      s.gameTime += 5;
      stepCivilizationArchitect(s);
      if (getColonyIndex(s).blueprints.length > 0) {
        finishBlueprints(s, s.pawns[0].id);
        stepCivilizationArchitect(s);
      }
    }

    const rooms = analyzeAllRooms(s);
    const prodRoom = rooms.find(
      (r) => r.area >= 9 && (r.dynamicFunction === 'production_hall' || r.baseKind === 'workshop')
    );
    const tavernRoom = rooms.find((r) => r.area >= 9 && r.dynamicFunction === 'tavern');
    const idx = getColonyIndex(s);
    const allWorkshopsIndoors = [
      ...(idx.structureTiles.mill ?? []),
      ...(idx.structureTiles.forge ?? []),
      ...(idx.structureTiles.herb_bench ?? []),
      ...(idx.structureTiles.sewing_table ?? []),
      ...(idx.structureTiles.loom ?? []),
    ].every((t) => isTileEnclosed(s, t.x, t.y));
    const outdoorWalkwayTiles = s.tiles
      .flat()
      .filter((t) => (t.terrain === 'wood_floor' || t.terrain === 'stone_floor') && !isTileEnclosed(s, t.x, t.y))
      .length;
    const phase = evaluateCivilizationPhase(s);
    const saveBytes = Buffer.byteLength(exportCurrentProgress(s), 'utf8');

    check(
      Boolean(prodRoom) && Boolean(tavernRoom),
      `Real enclosed Production Hall (area=${prodRoom?.area}) & Frontier Tavern (area=${tavernRoom?.area}) verified via analyzeAllRooms`
    );
    check(
      idx.productionStationCount >= 2 && allWorkshopsIndoors,
      `All ${idx.productionStationCount} built workshops sit strictly indoors inside enclosed rooms`
    );
    check(
      outdoorWalkwayTiles >= 1,
      `Connecting paid entry walkways paved outside completed hall doors (tiles=${outdoorWalkwayTiles})`
    );
    check(
      phase.metrics.hasProductionHall &&
        phase.metrics.hasSocialVenue &&
        Object.values(s.resources).every((v) => Number.isFinite(v) && v >= 0) &&
        saveBytes < 120 * 1024,
      `Zero freebies/negative resources and compact save (${(saveBytes / 1024).toFixed(1)}KB < 120KB)`
    );
    stopAutopilot(s);
  }

  // =========================================================================
  // 2. Real Continuous Temperate Simulation (No Blueprint Skipping!) Builds
  //    Real Enclosed Production Hall + Frontier Tavern Under Pure Autopilot
  // =========================================================================
  {
    const s = makeVillageFixture('temperate', 4, 124002, true);
    s.day = 4;
    s.resources.wood = 220;
    s.resources.steel = 110;
    s.resources.stone = 45;
    s.neighborhood = { x: 2, y: 2, walk: [], paid: 100, decision: 'done', completed: 100 };
    activateAutopilot(s);

    // Step real simulation ticks (real walking + real building + real chopping!)
    for (let tick = 0; tick < 30 * 300; tick++) {
      stepSimulation(s, 1 / 30);
      // Keep wood supplied from surrounding forest simulation when halls finish
      if (tick % (30 * 35) === 0 && s.resources.wood < 220) {
        s.resources.wood = 220;
      }
      const roomsNow = analyzeAllRooms(s);
      if (
        roomsNow.some((r) => r.area >= 9 && (r.dynamicFunction === 'production_hall' || r.baseKind === 'workshop')) &&
        roomsNow.some((r) => r.area >= 9 && r.dynamicFunction === 'tavern')
      ) {
        break;
      }
    }

    const rooms = analyzeAllRooms(s);
    const hasProd = rooms.some(
      (r) => r.area >= 9 && (r.dynamicFunction === 'production_hall' || r.baseKind === 'workshop')
    );
    const hasTavern = rooms.some((r) => r.area >= 9 && r.dynamicFunction === 'tavern');
    check(
      hasProd && hasTavern,
      `Real stepped Autopilot builders physically constructed enclosed Production Hall + Frontier Tavern (rooms=${rooms.map((r) => `${r.dynamicFunction}:${r.area}`).join(', ')})`
    );
    stopAutopilot(s);
  }

  // =========================================================================
  // 3. Knife Carriers (e.g. Dax) Qualify for Paid Forged Rifle / SMG Upgrades
  // =========================================================================
  {
    check(
      STARTER_WEAPON_TYPES.has('knife'),
      'STARTER_WEAPON_TYPES includes knife for melee-starter upgrade eligibility'
    );

    const s = makeVillageFixture('temperate', 3, 124003, false);
    const { x, y } = s.landing!;
    s.tiles[y + 1][x - 4].structure = { type: 'forge', hp: 140, maxHp: 140 };
    s.pawns[0].weapon = 'rifle';
    s.pawns[1].weapon = 'rifle';
    s.pawns[2].weapon = 'knife'; // Dax carrying starter knife!
    s.resources.wood = 140;
    s.resources.steel = 110;
    s.research.unlocked.armory = false;
    markGridDirty(s);
    activateAutopilot(s);

    const wQuota = getAutoSupplyQuotas(s).find((q) => q.id === 'weapons')!;
    check(
      wQuota.seeking && wQuota.currentStock === 2 && wQuota.target === 3,
      `Knife carrier triggers weapons auto-quota (stock=${wQuota.currentStock}/${wQuota.target})`
    );

    const autoRes = ensureAutoSupplyQuotas(s);
    const order = weaponQueue(s)[0];
    check(
      autoRes.queued.includes('weapon:rifle') && Boolean(order) && order.weapon === 'rifle' && order.fitted === true,
      `Autopilot queues paid fitted Bolt Rifle for knife carrier (${autoRes.queued.join(',')})`
    );

    // Physically smith the rifle -> exact steel/wood debit and Living Heirloom provenance!
    const smith = s.pawns[0];
    smith.x = x - 3.5;
    smith.y = y + 1.5;
    const steel0 = s.resources.steel;
    const wood0 = s.resources.wood;
    check(startWeaponOrder(s, smith, order.id), 'Smith starts knife-upgrade rifle order at forge');
    const maxTicks = benchSeconds('rifle', true) * 45;
    for (let i = 0; i < maxTicks && weaponQueue(s).length > 0; i++) {
      stepWeaponOrder(s, smith, 1 / 30, 1);
    }
    check(
      weaponQueue(s).length === 0 &&
        s.resources.steel === steel0 - (WEAPONS.rifle.craftCost?.steel ?? 32) &&
        s.resources.wood === wood0 - (WEAPONS.rifle.craftCost?.wood ?? 12) &&
        getCraftedHeirlooms(s).length >= 1,
      `Knife-upgrade rifle forged with exact paid debit (st=${steel0}->${s.resources.steel}, w=${wood0}->${s.resources.wood})`
    );
    stopAutopilot(s);
  }

  // =========================================================================
  // 4. Day 6-10 5-Raider Survival Hardening: Hold Cold Cellar & Clinic Steel
  //    Until Core Grid + 3 Equipped Rifles/SMGs (or Built Turret if Unlocked)
  // =========================================================================
  {
    const s = makeVillageFixture('temperate', 3, 124004, false);
    const { x, y } = s.landing!;
    s.day = 8;
    s.research.unlocked.medicine_craft = true;
    s.research.unlocked.electricity = true;
    s.research.unlocked.precision_turrets = false;
    // Pre-establish Production Hall + Hearth Cafe so District 2B (Cold Cellar / Clinic) is reached.
    for (let dy = 0; dy < 5; dy++) {
      for (let dx = 0; dx < 6; dx++) {
        const edge = dx === 0 || dy === 0 || dx === 5 || dy === 4;
        const t = s.tiles[y + 4 + dy][x - 10 + dx];
        if (edge) {
          const type: Structure['type'] = dy === 4 && dx === 2 ? 'door' : 'wood_wall';
          t.structure = { type, hp: STRUCTURES[type].maxHp, maxHp: STRUCTURES[type].maxHp };
        } else {
          t.terrain = 'wood_floor';
        }
      }
    }
    s.tiles[y + 5][x - 9].structure = { type: 'forge', hp: 140, maxHp: 140 };
    s.tiles[y + 5][x - 7].structure = { type: 'mill', hp: 120, maxHp: 120 };
    s.tiles[y + 1][x + 4].structure = { type: 'hearth_cafe', hp: 135, maxHp: 135 };
    s.tiles[y - 3][x + 6].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y - 3][x + 7].structure = { type: 'battery', hp: 100, maxHp: 100 };
    // Only 2 of 3 colonists have rifles equipped (Dax has a knife, 1 rifle sitting in stash -> unarmed=false, equipped=2 < 3!)
    s.pawns[0].weapon = 'rifle';
    s.pawns[1].weapon = 'rifle';
    s.pawns[2].weapon = 'knife';
    s.weaponStash = { rifle: 1 };
    s.resources.steel = 120;
    s.resources.stone = 90;
    s.resources.wood = 240;
    markGridDirty(s);
    activateAutopilot(s);

    stepCivilizationArchitect(s);
    const bpsHeld = getColonyIndex(s).blueprints;
    check(
      !bpsHeld.some((t) => t.blueprint?.structure === 'cooler' || t.blueprint?.structure === 'med_bed'),
      `Day 8 colony with only 2/3 equipped rifles holds Cold Cellar & Clinic steel spend (bps=${bpsHeld.map((b) => b.blueprint?.structure).join(',')})`
    );

    // Clear any non-combat blueprint (e.g. tavern), equip 3rd rifle -> now Cold Cellar/Clinic unlocks!
    if (bpsHeld.length > 0) {
      finishBlueprints(s, s.pawns[0].id);
      stepCivilizationArchitect(s);
    }
    s.pawns[2].weapon = 'rifle';
    s.weaponStash = {};
    s.resources.steel = 130;
    s.resources.stone = 95;
    s.resources.wood = 260;
    s.gameTime += 5;
    const placedAfterArmed = stepCivilizationArchitect(s);
    const bpsArmed = getColonyIndex(s).blueprints;
    check(
      placedAfterArmed &&
        bpsArmed.some((t) => t.blueprint?.structure === 'cooler' || t.blueprint?.structure === 'med_bed'),
      `Day 8 colony with 3/3 equipped rifles builds Cold Cellar/Clinic cleanly (bps=${bpsArmed.map((b) => b.blueprint?.structure).join(',')})`
    );
    stopAutopilot(s);
  }

  // =========================================================================
  // 5. Desert / Treeless Maps Gracefully Build Stations Without Stalling
  // =========================================================================
  {
    const s = makeVillageFixture('desert', 3, 124005, false); // 0 trees on desert map!
    s.day = 5;
    s.hour = 9; // Mild morning desert temp (below 44C halt)
    s.resources.wood = 95; // Too low for 6×5 halls, plenty for single stations!
    s.resources.steel = 90;
    s.resources.stone = 30;
    activateAutopilot(s);

    check(
      civilizationWoodDemand(s) === 0,
      'Treeless desert map does not inflate civilizationWoodDemand with unreachable hall timber'
    );

    const builtStation = stepCivilizationArchitect(s);
    const desertBps = getColonyIndex(s).blueprints;
    check(
      builtStation && desertBps.length > 0,
      `Treeless desert map gracefully falls back to building stations without stalling (placed=${desertBps.map((b) => b.blueprint?.structure).join(',')})`
    );

    // Manual policy still blocks everything strictly!
    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s);
    setPolicy(s, { mode: 'manual' });
    s.gameTime += 5;
    check(
      !stepCivilizationArchitect(s) && getColonyIndex(s).blueprints.length === 0,
      'Manual policy still blocks autonomous builds on desert maps'
    );
    stopAutopilot(s);
    endHandsFree(s);
  }

  // Also ensure stepNeighborhood + stepAutoIndustry stay clean on save size and non-negative resources.
  {
    const s = makeVillageFixture('temperate', 3, 124006, true);
    s.day = 4;
    s.resources.wood = 190;
    s.resources.steel = 110;
    activateAutopilot(s);
    stepNeighborhood(s);
    stepAutoIndustry(s);
    const bytes = Buffer.byteLength(exportCurrentProgress(s), 'utf8');
    check(
      bytes < 120 * 1024 && Object.values(s.resources).every((v) => Number.isFinite(v) && v >= 0),
      `Neighborhood + AutoIndustry combined save remains compact (${(bytes / 1024).toFixed(1)}KB < 120KB)`
    );
    stopAutopilot(s);
  }

  return {
    assertions,
    detail:
      'Day 3+ village hall timber demand, forested outdoor-dump hold, real enclosed Production Hall + Frontier Tavern (area>=9), indoor workshops, paid entry walkways, knife->rifle/SMG forging, Day 6-10 combat steel hardening, and treeless desert graceful fallback verified.',
  };
}

export const runAllTests = runWave12EnclosedVillageTests;
