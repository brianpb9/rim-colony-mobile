import { buildCivilizationEraViewModel } from '../src/components/EraForgeRoadmapModal';
import { applyCivDirectives, clearAdvice, getCivDirectives } from '../src/game/ai/adviser';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import {
  civilizationWoodDemand,
  evaluateCivilizationPhase,
  stepCivilizationArchitect,
  stepNeighborhood,
} from '../src/game/ai/neighborhood';
import { assessColonyDistrictSurplus, setPolicy } from '../src/game/ai/projects';
import { analyzeAllRooms, getRoomTemperature } from '../src/game/ai/roomDynamics';
import {
  benchSeconds,
  getCraftedHeirlooms,
  getPawnEquippedHeirloom,
  hasWeaponCraftStation,
  selectAutoHeirloomWeapon,
  startWeaponOrder,
  stepWeaponOrder,
  weaponQueue,
} from '../src/game/ai/weaponOrders';
import {
  computeWeaponForgeSteelShield,
  ensureAutoSupplyQuotas,
  getAutoSupplyQuotas,
  stepAutoIndustry,
} from '../src/game/autoIndustry';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES, WEAPONS } from '../src/game/constants';
import { equipColonistWeapon, stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { RIM_QUALITY_TIERS } from '../src/game/production/itemLineage';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState, Structure } from '../src/game/types';
import { computeCellarShelfLife } from '../src/game/world/pantryCare';

function makeEraColony(
  colonistCount = 4,
  seed = 114001,
  difficulty: 'chill' | 'classic' = 'classic'
): GameState {
  const s = createInitialGameState(
    `Wave11Era-${seed}`,
    'temperate',
    difficulty,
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
      id: `col-w11-${i}`,
      name: `Pioneer ${i + 1}`,
    });
  }
  s.pawns.length = colonistCount;

  const { x, y } = s.landing!;
  Object.assign(s, {
    day: 12,
    hour: 10,
    season: 'spring',
    gameTime: 1400,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e7,
    weather: { type: 'clear', endsAt: 1e7 },
    weaponStash: {},
  });
  Object.assign(s.resources, {
    wood: 340,
    steel: 220,
    stone: 140,
    raw_food: 60,
    meal: colonistCount * 5,
    medicine: 8,
    silver: 250,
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

  const place = (dx: number, dy: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
  };

  place(0, 0, 'campfire');
  place(2, 1, 'table');
  place(-2, 1, 'research_bench');
  place(4, -3, 'solar_panel');
  place(5, -3, 'battery');
  place(4, 3, 'sandbag');
  place(6, 3, 'sandbag');
  s.batteryCharge = 450;
  s.research.unlocked.electricity = true;
  s.research.unlocked.medicine_craft = true;
  s.tiles[y + 3][x - 1].zone = 'stockpile';
  s.tiles[y + 3][x].zone = 'stockpile';
  for (let i = 0; i < 4; i++) {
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
    });
    p.skills.construction = i === 0 ? 11 : 7;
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

function buildBoxRoom(
  s: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor'
): void {
  const doorDx = Math.floor((w - 1) / 2);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const t = s.tiles[y0 + dy][x0 + dx];
      if (edge) {
        const type: Structure['type'] = dy === h - 1 && dx === doorDx ? 'door' : wall;
        t.structure = { type, hp: STRUCTURES[type].maxHp, maxHp: STRUCTURES[type].maxHp };
      } else {
        t.terrain = floor;
      }
    }
  }
  markGridDirty(s);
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
          history: { id: `w11-${count}`, builtDay: s.day, builtById: builderId },
        };
      }
      count++;
    }
  }
  markGridDirty(s);
  return count;
}

export function runWave11AutoEraGrowthTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error(`Wave11AutoEraGrowth · ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Autonomous Stone Cold Cellar (<5°C, 6.7×/freezer shelf life) & Clinic Completion
  // =========================================================================
  {
    const s = makeEraColony(4, 114001, 'classic');
    const { x, y } = s.landing!;
    // Pre-establish Production Hall (with 2 workshops) + first Social Venue (Hearth Cafe) + 2nd Solar/Battery
    // so District 2B immediately prioritizes Stone Cold Cellar and Clinic!
    buildBoxRoom(s, x - 11, y + 4, 6, 5, 'wood_wall', 'wood_floor');
    s.tiles[y + 5][x - 10].structure = { type: 'forge', hp: 140, maxHp: 140 };
    s.tiles[y + 5][x - 8].structure = { type: 'mill', hp: 120, maxHp: 120 };
    buildBoxRoom(s, x - 4, y + 4, 5, 5, 'wood_wall', 'wood_floor');
    s.tiles[y + 5][x - 3].structure = { type: 'hearth_cafe', hp: 135, maxHp: 135 };
    s.tiles[y - 3][x + 6].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y - 3][x + 7].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.tiles[y + 3][x + 8].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
    s.resources.stone = 95;
    s.resources.steel = 130;
    s.resources.wood = 260;
    markGridDirty(s);

    const surplusBefore = assessColonyDistrictSurplus(s);
    check(
      surplusBefore.needsColdCellar &&
        surplusBefore.needsClinic &&
        surplusBefore.recommendedDistricts.includes('cold_cellar') &&
        surplusBefore.recommendedDistricts.includes('clinic'),
      `Surplus planner flags both cold_cellar and clinic (${surplusBefore.recommendedDistricts.join(', ')})`
    );

    activateAutopilot(s);
    const stoneBefore = s.resources.stone;
    const steelBefore = s.resources.steel;
    const woodBefore = s.resources.wood;

    // Step 1: Must prioritize a real 4×4 Stone Cold Cellar (11 stone_wall + door + shelf + cooler + 2 stone_floor)
    const placedCellar = stepCivilizationArchitect(s);
    const cellarBps = getColonyIndex(s).blueprints;
    const hasStoneWallBp = cellarBps.filter((t) => t.blueprint?.structure === 'stone_wall').length === 11;
    const hasCoolerBp = cellarBps.some((t) => t.blueprint?.structure === 'cooler');
    const hasShelfBp = cellarBps.some((t) => t.blueprint?.structure === 'shelf');
    const expectedCellarStone =
      11 * (STRUCTURES.stone_wall.cost.stone ?? 0) + 2 * (STRUCTURES.stone_floor.cost.stone ?? 0);
    const expectedCellarWood =
      (STRUCTURES.door.cost.wood ?? 0) + (STRUCTURES.shelf.cost.wood ?? 0);
    const expectedCellarSteel = STRUCTURES.cooler.cost.steel ?? 0;
    check(
      placedCellar &&
        hasStoneWallBp &&
        hasCoolerBp &&
        hasShelfBp &&
        s.resources.stone === stoneBefore - expectedCellarStone &&
        s.resources.steel === steelBefore - expectedCellarSteel &&
        s.resources.wood === woodBefore - expectedCellarWood,
      `Autopilot prioritizes Stone Cold Cellar with exact paid costs (sto=${stoneBefore}->${s.resources.stone}, st=${steelBefore}->${s.resources.steel}, w=${woodBefore}->${s.resources.wood})`
    );
    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s);

    const cellarRooms = analyzeAllRooms(s);
    const coldRoom = cellarRooms.find(
      (r) => r.dynamicFunction === 'cold_storage' && getRoomTemperature(s, r.roomId).insulation >= 0.8
    );
    const shelfLife = computeCellarShelfLife(s);
    const eraAfterCellar = buildCivilizationEraViewModel(s);
    const phaseAfterCellar = evaluateCivilizationPhase(s);
    check(
      Boolean(coldRoom) &&
        shelfLife.isColdCellar &&
        shelfLife.roomTemp < 5 &&
        (shelfLife.shelfLifeMultiplier >= 6.6 || !Number.isFinite(shelfLife.shelfLifeMultiplier)),
      `Completed Stone Cold Cellar cools below 5°C with real Cold Cellar preservation (temp=${shelfLife.roomTemp}°C, mult=${shelfLife.shelfLifeMultiplier})`
    );
    check(
      phaseAfterCellar.metrics.hasColdCellar &&
        eraAfterCellar.storageBonus.coldCellarActive &&
        eraAfterCellar.milestones.some((m) => m.id === 'cold_cellar' && m.completed),
      `Phase & Era Roadmap recognize completed Cold Cellar (<5°C) milestone`
    );

    // Step 2: Next cycle must prioritize Clinic (med_bed) with exact real payment!
    s.gameTime += 5;
    const steelBeforeClinic = s.resources.steel;
    const woodBeforeClinic = s.resources.wood;
    const placedClinic = stepCivilizationArchitect(s);
    const clinicBps = getColonyIndex(s).blueprints;
    const hasMedBedBp = clinicBps.some((t) => t.blueprint?.structure === 'med_bed');
    check(
      placedClinic &&
        hasMedBedBp &&
        s.resources.steel === steelBeforeClinic - (STRUCTURES.med_bed.cost.steel ?? 15) &&
        s.resources.wood < woodBeforeClinic,
      `Autopilot next builds dedicated Infirmary Clinic (med_bed) with exact real payment (st=${steelBeforeClinic}->${s.resources.steel}, w=${woodBeforeClinic}->${s.resources.wood})`
    );
    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s);

    const eraAfterClinic = buildCivilizationEraViewModel(s);
    check(
      (getColonyIndex(s).structureCounts.med_bed ?? 0) === 1 &&
        eraAfterClinic.milestones.some((m) => m.id === 'clinic_prosthetics' && m.completed),
      `Completed Infirmary Clinic unlocks Clinic & Prosthetics milestone`
    );
    stopAutopilot(s);
  }

  // =========================================================================
  // 2. Existing Passive Stone Cellar Upgraded with Single 18-Steel Cooler (Zero Wasted Stone!)
  // =========================================================================
  {
    const s = makeEraColony(4, 114002, 'classic');
    const { x, y } = s.landing!;
    buildBoxRoom(s, x - 11, y + 4, 6, 5, 'wood_wall', 'wood_floor');
    s.tiles[y + 5][x - 10].structure = { type: 'forge', hp: 140, maxHp: 140 };
    s.tiles[y + 5][x - 8].structure = { type: 'mill', hp: 120, maxHp: 120 };
    buildBoxRoom(s, x - 4, y + 4, 5, 5, 'wood_wall', 'wood_floor');
    s.tiles[y + 5][x - 3].structure = { type: 'hearth_cafe', hp: 135, maxHp: 135 };
    // Existing 4×4 stone storage cellar (no cooler yet)
    buildBoxRoom(s, x + 3, y + 5, 4, 4, 'stone_wall', 'stone_floor');
    s.tiles[y + 6][x + 4].structure = { type: 'shelf', hp: 80, maxHp: 80 };
    s.tiles[y + 6][x + 5].structure = { type: 'shelf', hp: 80, maxHp: 80 };
    s.tiles[y - 3][x + 6].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y - 3][x + 7].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.tiles[y + 3][x + 8].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
    s.resources.stone = 20; // Not enough for a new stone room, plenty to drop a cooler into existing stone cellar!
    s.resources.steel = 90;
    s.resources.wood = 200;
    markGridDirty(s);

    activateAutopilot(s);
    const steel0 = s.resources.steel;
    const stone0 = s.resources.stone;
    const wood0 = s.resources.wood;
    const placed = stepCivilizationArchitect(s);
    const bps = getColonyIndex(s).blueprints;
    check(
      placed &&
        bps.length === 1 &&
        bps[0].blueprint?.structure === 'cooler' &&
        s.resources.steel === steel0 - 18 &&
        s.resources.stone === stone0 &&
        s.resources.wood === wood0,
      `Existing passive stone cellar receives single 18-steel Cooler inside it with 0 wasted stone/wood`
    );
    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s);
    const shelfLife = computeCellarShelfLife(s);
    check(
      shelfLife.isColdCellar && shelfLife.roomTemp < 5,
      `Upgraded passive stone cellar immediately becomes a <5°C Cold Cellar (temp=${shelfLife.roomTemp}°C)`
    );
    stopAutopilot(s);
  }

  // =========================================================================
  // 3. Leader AI `district_focus` Directly Drives stepCivilizationArchitect Priority!
  // =========================================================================
  {
    // 3A: Focus Tavern -> builds Frontier Tavern NEXT (ahead of Production Hall / Solar 2 / Sandbags!)
    const sTav = makeEraColony(4, 114003, 'classic');
    sTav.research.unlocked.medicine_craft = false;
    sTav.resources.wood = 280;
    sTav.resources.steel = 140;
    sTav.resources.stone = 45;
    activateAutopilot(sTav);
    const dirRes = applyCivDirectives(sTav, { district_focus: 'tavern' });
    check(
      dirRes.ok && getCivDirectives(sTav)?.districtFocus === 'tavern',
      'Leader directive district_focus: tavern applied cleanly'
    );
    const surplusTav = assessColonyDistrictSurplus(sTav);
    check(
      surplusTav.districtFocus === 'tavern' && surplusTav.recommendedDistricts[0] === 'tavern_hall',
      `assessColonyDistrictSurplus promotes tavern_hall to #1 (${surplusTav.recommendedDistricts.join(',')})`
    );
    const woodBefore = sTav.resources.wood;
    const steelBefore = sTav.resources.steel;
    const builtTav = stepCivilizationArchitect(sTav);
    const tavBps = getColonyIndex(sTav).blueprints;
    check(
      builtTav &&
        tavBps.some((t) => t.blueprint?.structure === 'tavern_bar') &&
        sTav.resources.wood < woodBefore &&
        sTav.resources.steel < steelBefore,
      `district_focus='tavern' immediately builds Frontier Tavern with honest material cost`
    );
    clearAdvice(sTav);
    stopAutopilot(sTav);

    // 3B: Focus Fortify -> builds Stone Fortification / Auto-Turret NEXT (ahead of Production Hall / Tavern!)
    const sFort = makeEraColony(4, 114004, 'classic');
    sFort.research.unlocked.medicine_craft = false;
    sFort.research.unlocked.precision_turrets = false;
    sFort.resources.wood = 260;
    sFort.resources.steel = 140;
    sFort.resources.stone = 60;
    activateAutopilot(sFort);
    applyCivDirectives(sFort, { district_focus: 'fortify' });
    const surplusFort = assessColonyDistrictSurplus(sFort);
    check(
      surplusFort.districtFocus === 'fortify' && surplusFort.recommendedDistricts[0] === 'stone_fortification',
      `assessColonyDistrictSurplus promotes stone_fortification to #1 under fortify focus`
    );
    const stoneBefore = sFort.resources.stone;
    const builtFort = stepCivilizationArchitect(sFort);
    const fortBps = getColonyIndex(sFort).blueprints;
    check(
      builtFort &&
        fortBps.length > 0 &&
        fortBps.every((t) => t.blueprint?.structure === 'stone_wall') &&
        sFort.resources.stone === stoneBefore - fortBps.length * 5,
      `district_focus='fortify' immediately builds Stone Fortification walls with exact stone cost (${stoneBefore}->${sFort.resources.stone})`
    );
    clearAdvice(sFort);
    stopAutopilot(sFort);

    // 3C: Focus Hearth Cafe & Focus Entertainment & Focus Production Hall
    const sCafe = makeEraColony(4, 114005, 'classic');
    sCafe.research.unlocked.medicine_craft = false;
    sCafe.resources.wood = 240;
    sCafe.resources.stone = 45;
    activateAutopilot(sCafe);
    applyCivDirectives(sCafe, { district_focus: 'hearth_cafe' });
    const builtCafe = stepCivilizationArchitect(sCafe);
    check(
      builtCafe && getColonyIndex(sCafe).blueprints.some((t) => t.blueprint?.structure === 'hearth_cafe'),
      `district_focus='hearth_cafe' prioritizes Hearth Cafe next`
    );
    clearAdvice(sCafe);
    stopAutopilot(sCafe);

    const sEnt = makeEraColony(4, 114006, 'classic');
    sEnt.day = 4;
    sEnt.research.unlocked.medicine_craft = false;
    sEnt.resources.wood = 240;
    sEnt.resources.steel = 130;
    activateAutopilot(sEnt);
    applyCivDirectives(sEnt, { district_focus: 'entertainment' });
    const builtEnt = stepCivilizationArchitect(sEnt);
    check(
      builtEnt && getColonyIndex(sEnt).blueprints.some((t) => t.blueprint?.structure === 'game_hall'),
      `district_focus='entertainment' prioritizes Entertainment Hall / Game Table next`
    );
    const demEnt = civilizationWoodDemand(sEnt);
    check(demEnt === 0, 'civilizationWoodDemand returns 0 while blueprint is active');
    clearAdvice(sEnt);
    stopAutopilot(sEnt);

    // 3D: Manual policy STILL blocks district_focus completely (zero bypass!)
    const sMan = makeEraColony(4, 114007, 'classic');
    activateAutopilot(sMan);
    applyCivDirectives(sMan, { district_focus: 'tavern' });
    setPolicy(sMan, { mode: 'manual' });
    check(
      !stepCivilizationArchitect(sMan) && getColonyIndex(sMan).blueprints.length === 0,
      'Manual policy still blocks district_focus builds completely'
    );
  }

  // =========================================================================
  // 4. Autonomous Living Heirloom Weapon Forging (weaponOrders.ts + autoIndustry.ts)
  // =========================================================================
  {
    // 4A: Starter pistol/bow/club carriers with built forge + spare steel -> queues fitted rifle -> forges real Living Heirloom!
    const s = makeEraColony(3, 114008, 'classic');
    const { x, y } = s.landing!;
    s.tiles[y + 1][x - 4].structure = { type: 'forge', hp: 140, maxHp: 140 };
    s.pawns[0].weapon = 'rifle';
    s.pawns[1].weapon = 'pistol';
    s.pawns[2].weapon = 'bow';
    s.resources.wood = 140;
    s.resources.steel = 110;
    s.research.unlocked.armory = false;
    markGridDirty(s);
    activateAutopilot(s);

    const stations = hasWeaponCraftStation(s);
    check(stations.hasForge && stations.hasTable && stations.any, 'hasWeaponCraftStation detects built forge and table');

    const shield = computeWeaponForgeSteelShield(s);
    check(shield.baseReserve === 30 && shield.powerShield === 0 && shield.totalFloor === 30, `Steel shield clean when grid online (floor=${shield.totalFloor})`);

    const weaponQBefore = getAutoSupplyQuotas(s).find((q) => q.id === 'weapons')!;
    check(
      weaponQBefore.seeking && weaponQBefore.currentStock === 1 && weaponQBefore.target === 3,
      `Starter pistol/bow carriers trigger weapons auto-quota (stock=${weaponQBefore.currentStock}/${weaponQBefore.target})`
    );

    const autoRes = ensureAutoSupplyQuotas(s);
    const queuedOrder = weaponQueue(s)[0];
    check(
      autoRes.queued.includes('weapon:rifle') &&
        Boolean(queuedOrder) &&
        queuedOrder.weapon === 'rifle' &&
        queuedOrder.fitted === true &&
        queuedOrder.autoQuota === true,
      `Autopilot auto-queues fitted Bolt Rifle for starter weapon carriers (${autoRes.queued.join(',')})`
    );

    // Real physical smithing at the forge -> exact paid cost + real Living Heirloom with Maker's Mark & 7-tier quality!
    const smith = s.pawns[0];
    smith.x = x - 3.5;
    smith.y = y + 1.5;
    const steelBefore = s.resources.steel;
    const woodBefore = s.resources.wood;
    check(startWeaponOrder(s, smith, queuedOrder.id), 'Smith starts auto-queued heirloom rifle order');
    const maxTicks = benchSeconds('rifle', true) * 45;
    for (let i = 0; i < maxTicks && weaponQueue(s).length > 0; i++) {
      stepWeaponOrder(s, smith, 1 / 30, 1);
    }
    check(
      weaponQueue(s).length === 0 &&
        s.resources.steel === steelBefore - (WEAPONS.rifle.craftCost?.steel ?? 32) &&
        s.resources.wood === woodBefore - (WEAPONS.rifle.craftCost?.wood ?? 12),
      `Smith completed fitted rifle with exact real debit (st=${steelBefore}->${s.resources.steel}, w=${woodBefore}->${s.resources.wood})`
    );
    // Let haulers deliver the parcel to storage
    for (let i = 0; i < 300 && (s.stockDelivery?.items?.length ?? 0) > 0; i++) {
      stepSimulation(s, 1 / 30);
    }
    const heirlooms = getCraftedHeirlooms(s);
    const forged = heirlooms[0];
    check(
      heirlooms.length >= 1 &&
        forged.baseKind === 'rifle' &&
        Boolean(forged.makersMark && forged.makersMark.includes(smith.name)) &&
        Boolean(forged.qualityTier && RIM_QUALITY_TIERS.includes(forged.qualityTier)),
      `Forged weapon registered real Living Heirloom provenance (mark="${forged?.makersMark}", tier=${forged?.qualityTier})`
    );
    // Equip onto starter pistol holder -> single-custody Fit & TrackedItem sync cleanly!
    check(
      equipColonistWeapon(s, s.pawns[1].id, 'rifle', true) &&
        getPawnEquippedHeirloom(s, s.pawns[1])?.id === forged.id,
      'Equipping auto-forged heirloom rifle syncs single-custody TrackedItem and Fit lineage'
    );

    // 4B: Armory tech unlocked -> selects charge_rifle when steel allows, smg when steel is mid-range!
    const sArm = makeEraColony(3, 114012, 'classic');
    const larm = sArm.landing!;
    sArm.tiles[larm.y + 1][larm.x - 4].structure = { type: 'forge', hp: 140, maxHp: 140 };
    sArm.research.unlocked.armory = true;
    sArm.pawns[0].weapon = 'rifle';
    sArm.pawns[1].weapon = 'rifle';
    sArm.pawns[2].weapon = 'bow';
    sArm.resources.steel = 130;
    sArm.resources.wood = 140;
    markGridDirty(sArm);
    activateAutopilot(sArm);
    check(
      selectAutoHeirloomWeapon(sArm, 90, 90) === 'charge_rifle',
      'Armory unlocked with high spare steel selects charge_rifle (Arc-Rail Carbine)'
    );
    check(
      selectAutoHeirloomWeapon(sArm, 90, 42) === 'smg',
      'Armory unlocked with mid spare steel selects smg (Heavy SMG)'
    );
    const armoryRes = ensureAutoSupplyQuotas(sArm);
    check(
      armoryRes.queued.includes('weapon:charge_rifle') && weaponQueue(sArm)[0]?.fitted === true,
      `Armory unlocked queues fitted Arc-Rail Carbine for remaining bow carrier (${armoryRes.queued.join(',')})`
    );
    stopAutopilot(sArm);
    stopAutopilot(s);

    // 4C: Combat-Readiness Steel Shield strictly protects Power Grid & Composite Vest steel!
    const sPower = makeEraColony(3, 114009, 'classic');
    const lp = sPower.landing!;
    sPower.tiles[lp.y + 1][lp.x - 4].structure = { type: 'forge', hp: 140, maxHp: 140 };
    sPower.tiles[lp.y - 3][lp.x + 4].structure = null; // remove solar_panel
    sPower.tiles[lp.y - 3][lp.x + 5].structure = null; // remove battery
    sPower.pawns[1].weapon = 'club';
    sPower.resources.steel = 80; // Below 30 base + 55 solar/battery power shield = 85!
    sPower.resources.wood = 140;
    markGridDirty(sPower);
    activateAutopilot(sPower);
    const powerShield = computeWeaponForgeSteelShield(sPower);
    const powerRes = ensureAutoSupplyQuotas(sPower);
    check(
      powerShield.powerShield === 55 &&
        powerShield.totalFloor === 85 &&
        !powerRes.queued.some((q) => q.startsWith('weapon:')) &&
        weaponQueue(sPower).length === 0,
      `Combat-Readiness Steel Shield blocks auto weapon forging from stealing Solar+Battery steel (floor=${powerShield.totalFloor})`
    );
    stopAutopilot(sPower);

    // 4D: Armor shield protects Composite Vests on classic difficulty!
    const sArmor = makeEraColony(3, 114010, 'classic');
    const la = sArmor.landing!;
    sArmor.tiles[la.y + 1][la.x - 4].structure = { type: 'forge', hp: 140, maxHp: 140 };
    sArmor.research.unlocked.armory = true;
    sArmor.pawns[0].hasArmor = false;
    sArmor.pawns[1].weapon = 'pistol';
    sArmor.resources.steel = 70; // 70 - (30 base + 20 armor) = 20 spare < 32 rifle!
    sArmor.resources.wood = 140;
    markGridDirty(sArmor);
    activateAutopilot(sArmor);
    const armorShield = computeWeaponForgeSteelShield(sArmor);
    const armorRes = ensureAutoSupplyQuotas(sArmor);
    check(
      armorShield.armorShield === 20 &&
        !armorRes.queued.some((q) => q.startsWith('weapon:')) &&
        weaponQueue(sArmor).length === 0,
      `Combat-Readiness Steel Shield protects Composite Vest steel on classic (floor=${armorShield.totalFloor})`
    );
    stopAutopilot(sArmor);
  }

  // =========================================================================
  // 5. End-to-End Multi-Era Growth: Camp/Homestead -> Era 4 (Industrial Outpost)
  //    with Cold Cellar, Clinic, Stone Perimeter, Workshops, Venues & Living Heirlooms!
  // =========================================================================
  {
    const s = makeEraColony(5, 114011, 'classic');
    s.day = 15;
    s.stats.raidersDefeated = 3;
    s.research.unlocked.electricity = true;
    s.research.unlocked.medicine_craft = true;
    s.research.unlocked.metallurgy = true;
    s.research.unlocked.milling = true;
    s.research.unlocked.herbalism = true;
    s.research.unlocked.weaving = true;
    s.research.unlocked.armory = true;
    s.research.unlocked.precision_turrets = true;
    s.resources.wood = 1200;
    s.resources.steel = 620;
    s.resources.stone = 290;
    s.pawns[1].weapon = 'pistol';
    s.pawns[2].weapon = 'club';
    s.pawns[3].weapon = 'bow';
    markGridDirty(s);

    const eraStart = buildCivilizationEraViewModel(s);
    check(
      eraStart.eraRank <= 3,
      `Starting colony begins below Industrial Outpost (era=${eraStart.eraId}, rank=${eraStart.eraRank})`
    );

    activateAutopilot(s);
    for (let cycle = 0; cycle < 28; cycle++) {
      s.gameTime += 5;
      stepNeighborhood(s);
      if (getColonyIndex(s).blueprints.length > 0) {
        finishBlueprints(s, s.pawns[0].id);
        stepNeighborhood(s);
      }
      stepAutoIndustry(s);
      // Physically forge any queued heirloom weapons using real smith work
      const wq = weaponQueue(s);
      if (wq.length > 0 && getCraftedHeirlooms(s).length < 2) {
        const smith = s.pawns[0];
        const forgeTile = getColonyIndex(s).structureTiles.forge?.[0] ?? getColonyIndex(s).structureTiles.table?.[0];
        if (forgeTile) {
          smith.x = forgeTile.x + 0.5;
          smith.y = forgeTile.y + 1.5;
          if (startWeaponOrder(s, smith, wq[0].id)) {
            const ticks = benchSeconds(wq[0].weapon, wq[0].fitted) * 45;
            for (let t = 0; t < ticks && weaponQueue(s).some((o) => o.id === wq[0].id); t++) {
              stepWeaponOrder(s, smith, 1 / 30, 1);
            }
          }
        }
      }
    }

    const idx = getColonyIndex(s);
    const c = idx.structureCounts;
    const eraEnd = buildCivilizationEraViewModel(s);
    const shelfLife = computeCellarShelfLife(s);
    const heirlooms = getCraftedHeirlooms(s);
    const saveBytes = Buffer.byteLength(exportCurrentProgress(s), 'utf8');

    check(
      eraEnd.eraRank >= 4 && (eraEnd.eraId === 'industrial_outpost' || eraEnd.eraId === 'sovereign_city'),
      `Colony naturally graduated to Era 4+ Industrial Outpost (era=${eraEnd.eraId}, rank=${eraEnd.eraRank}, milestones=${eraEnd.completedMilestones}/${eraEnd.totalMilestones})`
    );
    check(
      eraEnd.storageBonus.coldCellarActive && shelfLife.isColdCellar && shelfLife.roomTemp < 5,
      `Era 4 colony built live <5°C Stone Cold Cellar (temp=${shelfLife.roomTemp}°C)`
    );
    check((c.med_bed ?? 0) >= 1, `Era 4 colony built Infirmary Clinic (med_bed=${c.med_bed ?? 0})`);
    check((c.stone_wall ?? 0) >= 8, `Era 4 colony built Stone Perimeter / Masonry (stone_wall=${c.stone_wall ?? 0})`);
    check(
      (c.tavern_bar ?? 0) >= 1 && (c.hearth_cafe ?? 0) >= 1 && (c.game_hall ?? 0) >= 1,
      `Era 4 colony built all 3 Social Venues (tavern=${c.tavern_bar ?? 0}, cafe=${c.hearth_cafe ?? 0}, games=${c.game_hall ?? 0})`
    );
    check(
      idx.productionStationCount >= 4,
      `Era 4 colony built core Production Suite (stations=${idx.productionStationCount})`
    );
    check(
      heirlooms.length >= 1 && heirlooms.every((h) => Boolean(h.makersMark && h.qualityTier)),
      `Era 4 colony organically forged ${heirlooms.length} Living Heirloom weapon(s) with Maker's Marks & 7-tier quality`
    );
    check(
      Object.values(s.resources).every((v) => Number.isFinite(v) && v >= 0) && saveBytes < 120 * 1024,
      `All resources non-negative and save compact (${(saveBytes / 1024).toFixed(1)}KB < 120KB)`
    );

    stopAutopilot(s);
    endHandsFree(s);
  }

  return {
    assertions,
    detail:
      'Autonomous Stone Cold Cellar (<5°C / 6.7× shelf life), Infirmary Clinic, Leader AI district_focus execution, Combat-Readiness-shielded Living Heirloom weapon forging (rifle/smg/charge_rifle), and Era 1->4 Industrial Outpost growth verified.',
  };
}
