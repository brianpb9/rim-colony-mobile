import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree } from '../src/game/ai/living';
import {
  computeWeaponSalvageRefund,
  queueWeapon,
  refurbishColonistHelmet,
  salvageSurplusWeapon,
  weaponQueue,
} from '../src/game/ai/weaponOrders';
import {
  AUTO_GEAR_MAINT_COOLDOWN_SEC,
  stepAutoIndustry,
  stepAutonomousGearMaintenance,
} from '../src/game/autoIndustry';
import {
  clothStock,
  mendColonistApparel,
} from '../src/game/character/wardrobe';
import { markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES, WEAPONS } from '../src/game/constants';
import { computePawnCombatArmor } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew, uid } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Structure, WeaponType } from '../src/game/types';

function makeWorkshopCamp(seed = 242001): GameState {
  const s = runWithClock({ rng: seed, sequence: 140000, remainder: 0 }, () =>
    createInitialGameState(
      'AnvilStitch',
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
    day: 5,
    hour: 11,
    season: 'spring',
    gameTime: 480,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e7,
    weather: { type: 'clear', endsAt: 1e7 },
    weaponStash: {},
    helmetStash: [],
  });
  Object.assign(s.resources, {
    wood: 80,
    steel: 80,
    stone: 40,
    raw_food: 30,
    meal: 24,
    medicine: 8,
    silver: 140,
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
      food: 92,
      rest: 92,
      joy: 88,
      mood: 84,
      age: 26,
      weapon: 'rifle',
      hasArmor: false,
      worn: undefined,
      workGear: undefined,
      helmet: undefined,
      sewingRequest: undefined,
      layerLocked: false,
      gearLocked: false,
      path: [],
      job: { type: 'idle', label: 'Idle' },
      mentalBreakUntil: 0,
      thoughts: [],
    });
    p.skills.construction = i === 0 ? 8 : 5;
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
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 2,
    };
  }
  markGridDirty(s);
  return s;
}

export async function runWave24GearMaintenanceSalvageTests(): Promise<{
  assertions: number;
  detail: string;
}> {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error(`Wave 24 Gear Maintenance & Salvage: ${msg}`);
    assertions += 1;
  };

  // =========================================================================
  // 1. Real Paid Apparel Mending (`mendColonistApparel`)
  // =========================================================================
  {
    const s = makeWorkshopCamp(242010);
    const { x, y } = s.landing!;
    const [tailor, wearer] = s.pawns;
    wearer.worn = {
      id: 'parka-tattered-1',
      maker: tailor.id,
      madeFor: wearer.id,
      tint: '#3e6777',
      condition: 35,
      pattern: 'parka',
    };
    s.wardrobe = { version: 1, fiber: 0, cloth: 3, serial: 1, shelf: [] };
    s.resources.wood = 20;

    // Missing operational bench -> fails cleanly, ZERO free repair
    const noBench = mendColonistApparel(s, wearer.id, tailor.id);
    check(
      !noBench.ok &&
        wearer.worn.condition === 35 &&
        clothStock(s).cloth === 3 &&
        s.resources.wood === 20,
      'mendColonistApparel fails cleanly without an operational sewing_table/loom/workbench'
    );

    // Place a burning sewing_table -> non-operational, must fail cleanly
    s.tiles[y + 2][x + 2].structure = {
      type: 'sewing_table',
      hp: STRUCTURES.sewing_table.maxHp,
      maxHp: STRUCTURES.sewing_table.maxHp,
    };
    s.tiles[y + 2][x + 2].fire = 1;
    markGridDirty(s);
    const burningBench = mendColonistApparel(s, wearer.id, tailor.id);
    check(
      !burningBench.ok && wearer.worn.condition === 35 && clothStock(s).cloth === 3,
      'Burning sewing_table is rejected with zero free repair'
    );
    s.tiles[y + 2][x + 2].fire = 0;

    // Insufficient materials (cloth < 2 AND wood < 4) -> ZERO free repair
    s.wardrobe.cloth = 1;
    s.resources.wood = 3;
    const poorRes = mendColonistApparel(s, wearer.id, tailor.id);
    check(
      !poorRes.ok &&
        wearer.worn.condition === 35 &&
        clothStock(s).cloth === 1 &&
        s.resources.wood === 3,
      'mendColonistApparel refuses free repair when cloth < 2 and wood < 4'
    );

    // Real cloth repair on tattered parka (< 50%): lifts tattered combat armor penalty (7% -> 14%)!
    s.wardrobe.cloth = 3;
    s.resources.wood = 20;
    const armorBefore = computePawnCombatArmor(s, wearer);
    check(
      armorBefore.coatArmorPct === 7 && armorBefore.totalArmorPct === 7,
      `Tattered parka before mend has halved 7% armor (got ${armorBefore.coatArmorPct}%)`
    );

    const historyBefore = s.eventHistory?.length ?? 0;
    const clothMend = runWithClock(s.simulation!, () =>
      mendColonistApparel(s, wearer.id, tailor.id)
    );
    const armorAfter = computePawnCombatArmor(s, wearer);
    check(
      clothMend.ok &&
        wearer.worn.condition === 100 &&
        clothMend.beforeCondition === 35 &&
        clothMend.afterCondition === 100 &&
        clothMend.rescuedTattered === true &&
        clothMend.costPaid?.cloth === 2 &&
        clothMend.costPaid?.wood === 0 &&
        clothStock(s).cloth === 1 &&
        s.resources.wood === 20,
      'mendColonistApparel debits exact 2 cloth and restores tattered coat condition to 100%'
    );
    check(
      armorAfter.coatArmorPct === 14 &&
        armorAfter.totalArmorPct === 14 &&
        !armorAfter.breakdown.some((line) => line.includes('[tattered]')),
      `Mended parka lifts tattered armor penalty back to full 14% (got ${armorAfter.coatArmorPct}%)`
    );
    check(
      wearer.thoughts.some((t) => t.id === 'mended_apparel' && t.moodDelta > 0) &&
        (s.eventHistory?.length ?? 0) === historyBefore + 1 &&
        Boolean(s.eventHistory?.[0]?.title.toLowerCase().includes('mended')),
      'Rescuing a tattered coat (<50%) grants positive thought & bounded chronicle note'
    );
    check(
      tailor.skills.construction <= 18 &&
        Boolean(tailor.practice?.skills?.construction && tailor.practice.skills.construction.attempts >= 1),
      'mendColonistApparel tracks bounded Crafting XP on the actor'
    );

    // Garment at condition >= 90 fails cleanly without charging resources
    wearer.worn.condition = 92;
    const healthyReject = mendColonistApparel(s, wearer.id, tailor.id);
    check(
      !healthyReject.ok && clothStock(s).cloth === 1 && s.resources.wood === 20,
      'Garment with condition >= 90% is not needlessly mended'
    );

    // Wood fallback (cloth < 2, wood >= 4) at an operational loom; also verify skill cap <= 18
    s.tiles[y + 2][x + 2].structure = {
      type: 'loom',
      hp: STRUCTURES.loom.maxHp,
      maxHp: STRUCTURES.loom.maxHp,
    };
    markGridDirty(s);
    tailor.skills.construction = 18;
    wearer.worn.condition = 70;
    const woodMend = runWithClock(s.simulation!, () =>
      mendColonistApparel(s, wearer.id, tailor.id)
    );
    check(
      woodMend.ok &&
        wearer.worn.condition === 100 &&
        woodMend.rescuedTattered === false &&
        woodMend.costPaid?.cloth === 0 &&
        woodMend.costPaid?.wood === 4 &&
        clothStock(s).cloth === 1 &&
        s.resources.wood === 16 &&
        tailor.skills.construction === 18,
      'mendColonistApparel uses 4-wood fallback when cloth < 2 at a loom and keeps Crafting skill <= 18'
    );
  }

  // =========================================================================
  // 2. Real Paid Helmet Refurbishing (`refurbishColonistHelmet`)
  // =========================================================================
  {
    const s = makeWorkshopCamp(242020);
    const { x, y } = s.landing!;
    const [smith, guard] = s.pawns;
    s.wardrobe = { version: 1, fiber: 0, cloth: 3, serial: 1, shelf: [] };
    s.resources.steel = 20;

    guard.helmet = { id: uid('hlm'), kind: 'steel_helmet', quality: 'good', condition: 38 };

    // Missing forge / workbench -> fails cleanly, ZERO freebie
    const noForge = refurbishColonistHelmet(s, guard.id, smith.id);
    check(
      !noForge.ok && guard.helmet.condition === 38 && s.resources.steel === 20,
      'refurbishColonistHelmet fails cleanly without an operational forge or workbench'
    );

    // Place operational workbench (`table`) -> test cloth_hood (2 cloth, ZERO freebies)
    s.tiles[y + 2][x + 3].structure = {
      type: 'table',
      hp: STRUCTURES.table.maxHp,
      maxHp: STRUCTURES.table.maxHp,
    };
    markGridDirty(s);
    guard.helmet = { id: uid('hlm'), kind: 'cloth_hood', quality: 'normal', condition: 40 };
    s.wardrobe.cloth = 1;
    check(
      !refurbishColonistHelmet(s, guard.id, smith.id).ok &&
        guard.helmet.condition === 40 &&
        s.wardrobe.cloth === 1,
      'cloth_hood refurbish rejects cloth < 2 with zero freebie'
    );
    s.wardrobe.cloth = 2;
    const hoodArmorBefore = computePawnCombatArmor(s, guard);
    const hoodRes = runWithClock(s.simulation!, () =>
      refurbishColonistHelmet(s, guard.id, smith.id)
    );
    const hoodArmorAfter = computePawnCombatArmor(s, guard);
    check(
      hoodRes.ok &&
        guard.helmet.condition === 100 &&
        hoodRes.costPaid?.cloth === 2 &&
        hoodRes.costPaid?.steel === 0 &&
        s.wardrobe.cloth === 0 &&
        hoodArmorBefore.helmetArmorPct === 3 &&
        hoodArmorAfter.helmetArmorPct === 6 &&
        hoodArmorAfter.headshotMitigationPct === 20,
      'cloth_hood refurbish spends exact 2 cloth, restores 100% condition, and restores full armor'
    );

    // Place operational forge -> test steel_helmet (4 steel) & flak_helmet (6 steel)
    s.tiles[y + 2][x + 4].structure = {
      type: 'forge',
      hp: STRUCTURES.forge.maxHp,
      maxHp: STRUCTURES.forge.maxHp,
    };
    markGridDirty(s);

    guard.helmet = { id: uid('hlm'), kind: 'steel_helmet', quality: 'good', condition: 42 };
    s.resources.steel = 3;
    check(
      !refurbishColonistHelmet(s, guard.id, smith.id).ok &&
        guard.helmet.condition === 42 &&
        s.resources.steel === 3,
      'steel_helmet refurbish rejects steel < 4 with zero freebie'
    );
    s.resources.steel = 10;
    const steelArmorBefore = computePawnCombatArmor(s, guard);
    const steelRes = runWithClock(s.simulation!, () =>
      refurbishColonistHelmet(s, guard.id, smith.id)
    );
    const steelArmorAfter = computePawnCombatArmor(s, guard);
    check(
      steelRes.ok &&
        guard.helmet.condition === 100 &&
        steelRes.station === 'forge' &&
        steelRes.costPaid?.steel === 4 &&
        s.resources.steel === 6 &&
        steelArmorBefore.helmetArmorPct === 10 &&
        steelArmorAfter.helmetArmorPct === 20,
      'steel_helmet refurbish spends exact 4 steel and restores full +20% good helmet armor'
    );

    guard.helmet = { id: uid('hlm'), kind: 'flak_helmet', quality: 'masterwork', condition: 44 };
    s.resources.steel = 5;
    check(
      !refurbishColonistHelmet(s, guard.id, smith.id).ok &&
        guard.helmet.condition === 44 &&
        s.resources.steel === 5,
      'flak_helmet refurbish rejects steel < 6 with zero freebie'
    );
    s.resources.steel = 12;
    const flakArmorBefore = computePawnCombatArmor(s, guard);
    const flakRes = runWithClock(s.simulation!, () =>
      refurbishColonistHelmet(s, guard.id, smith.id)
    );
    const flakArmorAfter = computePawnCombatArmor(s, guard);
    check(
      flakRes.ok &&
        guard.helmet.condition === 100 &&
        flakRes.costPaid?.steel === 6 &&
        s.resources.steel === 6 &&
        flakArmorBefore.helmetArmorPct === 16 &&
        flakArmorAfter.helmetArmorPct === 32 &&
        flakArmorAfter.combatAccuracyBonus === 0.07 &&
        smith.skills.construction <= 18,
      'flak_helmet refurbish spends exact 6 steel and restores full +32% masterwork helmet armor'
    );

    // Condition >= 90 rejected cleanly
    guard.helmet.condition = 95;
    check(
      !refurbishColonistHelmet(s, guard.id, smith.id).ok && s.resources.steel === 6,
      'Healthy helmet (>= 90%) is rejected without charging steel'
    );
  }

  // =========================================================================
  // 3. Surplus Weapon Salvage (`salvageSurplusWeapon`) — Zero Arbitrage Proof
  // =========================================================================
  {
    const s = makeWorkshopCamp(242030);
    const { x, y } = s.landing!;
    s.resources.steel = 10;
    s.resources.wood = 10;
    s.weaponStash = { rifle: 1, fists: 2 };

    // Missing forge / workbench -> rejected cleanly
    const noBench = salvageSurplusWeapon(s, 'rifle');
    check(
      !noBench.ok && s.weaponStash.rifle === 1 && s.resources.steel === 10 && s.resources.wood === 10,
      'salvageSurplusWeapon requires operational forge or workbench'
    );

    // Place operational forge
    s.tiles[y + 2][x + 4].structure = {
      type: 'forge',
      hp: STRUCTURES.forge.maxHp,
      maxHp: STRUCTURES.forge.maxHp,
    };
    markGridDirty(s);

    // Rejects `fists` and missing weapons
    check(
      !salvageSurplusWeapon(s, 'fists').ok && s.resources.steel === 10 && s.resources.wood === 10,
      'salvageSurplusWeapon strictly rejects fists'
    );
    check(
      !salvageSurplusWeapon(s, 'smg').ok && s.resources.steel === 10 && s.resources.wood === 10,
      'salvageSurplusWeapon strictly rejects missing weapon in weaponStash'
    );

    // Prove strictly < 50% craft cost & ZERO craft-salvage arbitrage across ALL craftable weapon types!
    const craftableWeapons = (Object.keys(WEAPONS) as WeaponType[]).filter((w) => w !== 'fists');
    for (const w of craftableWeapons) {
      const def = WEAPONS[w];
      const baseSteel = def.craftCost?.steel ?? 0;
      const baseWood = def.craftCost?.wood ?? 0;
      const expectedSteel = baseSteel > 0 ? Math.max(1, Math.floor(baseSteel * 0.45)) : 0;
      const expectedWood = baseWood > 0 ? Math.max(1, Math.floor(baseWood * 0.4)) : 0;

      const pureRefund = computeWeaponSalvageRefund(w);
      check(
        pureRefund !== null &&
          pureRefund.steel === expectedSteel &&
          pureRefund.wood === expectedWood,
        `computeWeaponSalvageRefund(${w}) matches expected partial scrap`
      );

      s.weaponStash = { [w]: 2 };
      const steelBefore = s.resources.steel;
      const woodBefore = s.resources.wood;
      const res = salvageSurplusWeapon(s, w);
      check(
        res.ok &&
          s.weaponStash[w] === 1 &&
          res.remainingStash === 1 &&
          s.resources.steel === steelBefore + expectedSteel &&
          s.resources.wood === woodBefore + expectedWood &&
          (baseSteel === 0 ? expectedSteel === 0 : expectedSteel > 0 && expectedSteel < baseSteel * 0.5) &&
          (baseWood === 0 ? expectedWood === 0 : expectedWood > 0 && expectedWood < baseWood * 0.5) &&
          expectedSteel + expectedWood < baseSteel + baseWood,
        `Salvaging ${w} decrements weaponStash (2->1) and refunds strictly <50% craft cost (${expectedSteel}s/${expectedWood}w vs ${baseSteel}s/${baseWood}w craft)`
      );
    }
  }

  // =========================================================================
  // 4. Autonomous Autopilot Gear Maintenance + WeaponQueue Steel Shield + <120 KB Save
  // =========================================================================
  {
    const s = makeWorkshopCamp(242040);
    const { x, y } = s.landing!;
    const [, wearer, guard] = s.pawns;
    s.tiles[y + 2][x + 2].structure = {
      type: 'sewing_table',
      hp: STRUCTURES.sewing_table.maxHp,
      maxHp: STRUCTURES.sewing_table.maxHp,
    };
    s.tiles[y + 2][x + 4].structure = {
      type: 'forge',
      hp: STRUCTURES.forge.maxHp,
      maxHp: STRUCTURES.forge.maxHp,
    };
    markGridDirty(s);

    wearer.worn = {
      id: 'auto-parka-1',
      maker: wearer.id,
      madeFor: wearer.id,
      tint: '#3e6777',
      condition: 32,
      pattern: 'parka',
    };
    guard.helmet = {
      id: uid('hlm'),
      kind: 'flak_helmet',
      quality: 'good',
      condition: 42,
    };
    s.wardrobe = { version: 1, fiber: 0, cloth: 4, serial: 2, shelf: [] };
    s.resources.steel = 90;
    s.resources.wood = 90;

    // Manual mode (Autopilot OFF): zero autonomous maintenance!
    const manualRes = stepAutonomousGearMaintenance(s);
    stepAutoIndustry(s);
    check(
      !manualRes.acted &&
        wearer.worn.condition === 32 &&
        guard.helmet.condition === 42 &&
        clothStock(s).cloth === 4 &&
        s.resources.steel === 90,
      'Manual mode strictly blocks autonomous gear maintenance'
    );

    // Enable Autopilot AND queue a rifle weapon order -> steel shield MUST protect steel from helmet refurbish!
    activateAutopilot(s);
    check(queueWeapon(s, 'rifle', false), 'Queued rifle weapon order');
    check(weaponQueue(s).length === 1, 'weaponQueue has 1 active order');

    const steelBeforeQueueStep = s.resources.steel;
    const clothBeforeQueueStep = clothStock(s).cloth;
    runWithClock(s.simulation!, () => stepAutoIndustry(s));

    // Helmet refurbish MUST be shielded while weaponQueue > 0, while cloth apparel mending proceeds cleanly!
    check(
      guard.helmet.condition === 42 &&
        s.resources.steel === steelBeforeQueueStep &&
        wearer.worn.condition === 100 &&
        clothStock(s).cloth === clothBeforeQueueStep - 2,
      `weaponQueue steel shield blocks steel helmet refurbish (helm=${guard.helmet.condition}, steel=${s.resources.steel}) while cloth apparel mending restores tattered coat (coat=${wearer.worn.condition}, cloth=${clothStock(s).cloth})`
    );

    // Immediate re-invocation respects cooldown
    s.weaponOrders!.items = [];
    const cdRes = stepAutonomousGearMaintenance(s);
    check(
      !cdRes.acted && cdRes.reason === 'cooldown' && guard.helmet.condition === 42,
      'Autonomous gear maintenance enforces bounded cooldown'
    );

    // Advance past cooldown with LOW steel buffer (32 - 6 = 26 < 30 baseReserve) -> skips helmet refurbish!
    s.gameTime += AUTO_GEAR_MAINT_COOLDOWN_SEC + 2;
    s.resources.steel = 32;
    const lowSteelRes = stepAutonomousGearMaintenance(s);
    check(
      !lowSteelRes.acted && guard.helmet.condition === 42 && s.resources.steel === 32,
      'Low steel buffer blocks autonomous steel helmet refurbishing'
    );

    // Restore healthy steel buffer (70) -> Autopilot refurbishes battered flak_helmet (<55%) with exact 6 steel debit!
    s.resources.steel = 70;
    s.gameTime += 2;
    runWithClock(s.simulation!, () => stepAutoIndustry(s));
    check(
      guard.helmet.condition === 100 && s.resources.steel === 64,
      `Autopilot refurbishes battered flak_helmet (42%->100%) with healthy steel buffer (70->${s.resources.steel})`
    );

    // Save payload < 120 KB and round-trips cleanly
    const json = exportCurrentProgress(s);
    const bytes = new TextEncoder().encode(json).length;
    check(bytes < 120_000, `Save payload after gear maintenance must stay < 120 KB (got ${bytes} bytes)`);

    const parsed = JSON.parse(json);
    parsed.tiles = decodeTiles(parsed.encodedTiles);
    const reloaded = migrateGameState(parsed);
    const rWearer = reloaded.pawns.find((p) => p.id === wearer.id)!;
    const rGuard = reloaded.pawns.find((p) => p.id === guard.id)!;
    check(
      rWearer.worn?.condition === 100 && rGuard.helmet?.condition === 100,
      'Repaired apparel & refurbished helmet persist at 100% across save/reload'
    );

    stopAutopilot(s);
    endHandsFree(s);
  }

  return {
    assertions,
    detail:
      'Wave 24 paid apparel mending (bench gate, cloth/wood costs, tattered armor recovery, chronicle & XP), tier-accurate helmet refurbishing, zero-arbitrage surplus weapon salvage across all weapon types, and autonomous Autopilot maintenance with weaponQueue steel shield & <120 KB save verified.',
  };
}

export const runAllTests = runWave24GearMaintenanceSalvageTests;
