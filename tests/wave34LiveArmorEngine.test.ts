import * as fs from 'fs';
import * as path from 'path';
import {
  applyDamageToPawn,
  craftColonyPowerArmor,
  craftHelmet,
  equipColonyPowerArmor,
  equipColonistHelmet,
  getColonyPowerArmorState,
  getPawnPowerArmorLoadout,
  stepColonyShieldBelts,
  stepSimulation,
  unequipColonyPowerArmor,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { markGridDirty } from '../src/game/colonyIndex';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import { ARMOR_CATALOG, SHIELD_BELT_SPEC } from '../src/game/systems/rimworldWeaponsArmor';
import type { GameState, Pawn, StructureType } from '../src/game/types';

export interface Wave34LiveArmorEngineResult {
  passed: boolean;
  assertions: number;
  detail: string;
}

function createCleanTestColony(seed = 3401): GameState {
  const crew = generateStartingCrew('crashlanded', false);
  const s = createInitialGameState(
    `Wave34Armor-${seed}`,
    'temperate',
    'classic',
    'crashlanded',
    crew,
    [],
    false,
    false,
    false,
    false,
    seed
  );
  s.mapSeed = seed;
  s.simulation = { seed, remainder: 0, sequence: 0 };
  s.nextEventAt = 999999;
  s.speed = 1;
  s.weather = { type: 'clear', endsAt: 999999 };
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  for (let y = cy - 6; y <= cy + 6; y++) {
    for (let x = cx - 6; x <= cx + 6; x++) {
      const tile = s.tiles[y]?.[x];
      if (!tile) continue;
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.structure = undefined;
      tile.blueprint = undefined;
      tile.fire = 0;
      tile.filth = 0;
    }
  }
  markGridDirty(s);
  return s;
}

function placeStructure(s: GameState, x: number, y: number, type: StructureType): void {
  const t = s.tiles[y][x];
  t.terrain = 'grass';
  t.natural = 'none';
  t.naturalHp = 0;
  t.structure = {
    type: type as Exclude<StructureType, 'wood_floor' | 'stone_floor'>,
    hp: 150,
    maxHp: 150,
    brokenDown: false,
  };
  markGridDirty(s);
}

function ensureStorageShim(): void {
  if (typeof globalThis.localStorage !== 'undefined') return;
  const mem = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    get length() {
      return mem.size;
    },
    clear() {
      mem.clear();
    },
    getItem(key: string) {
      return mem.has(key) ? mem.get(key)! : null;
    },
    key(index: number) {
      return Array.from(mem.keys())[index] ?? null;
    },
    removeItem(key: string) {
      mem.delete(key);
    },
    setItem(key: string, value: string) {
      mem.set(key, String(value));
    },
  };
}

function getColonists(s: GameState): Pawn[] {
  return s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
}

export async function runWave34LiveArmorEngineTests(): Promise<Wave34LiveArmorEngineResult> {
  ensureStorageShim();
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`FAIL [wave34LiveArmorEngine]: ${msg}`);
    assertions += 1;
  };

  // ── 1. Zero-Freebie Crafting, Tech Gates & Workbench Gates ─────────────────
  {
    const s = createCleanTestColony(3401);
    const [crafter] = getColonists(s);
    crafter.skills.construction = 12;
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);

    // Seed ample materials to isolate tech & workbench gates first
    s.resources.wood = 500;
    s.resources.steel = 1000;
    s.resources.chemfuel = 400;
    s.resources.component = 80;
    s.wardrobe = { ...(s.wardrobe ?? { cloth: 0, winter: 0, duster: 0, parkas: 0, dusters: 0 }), cloth: 300 };

    // 1a. Missing 'armory' tech blocks Flak Vest & Shield Belt with ZERO debit
    s.research.unlocked.armory = false;
    const noTechFlak = craftColonyPowerArmor(s, 'flak_vest', crafter.id);
    check(!noTechFlak.ok && noTechFlak.reason === 'missing_tech', 'Flak Vest blocked without armory tech');
    check(noTechFlak.missingTech === 'armory', 'Flak Vest reports missing armory tech');
    check(s.resources.steel === 1000 && s.resources.component === 80 && s.wardrobe.cloth === 300, 'Zero materials debited on tech failure');

    const noTechShield = craftColonyPowerArmor(s, 'shield_belt', crafter.id);
    check(!noTechShield.ok && noTechShield.reason === 'missing_tech', 'Shield Belt blocked without armory tech');

    // 1b. Missing workbench blocks even cloth_duster (no tech) and flak_vest (with armory)
    s.research.unlocked.armory = true;
    const noBenchDuster = craftColonyPowerArmor(s, 'cloth_duster', crafter.id);
    check(!noBenchDuster.ok && noBenchDuster.reason === 'workbench_tier_too_low', 'Cloth Duster blocked without any workbench');
    const noBenchFlak = craftColonyPowerArmor(s, 'flak_vest', crafter.id);
    check(!noBenchFlak.ok && noBenchFlak.reason === 'workbench_tier_too_low', 'Flak Vest blocked without machining workbench');

    // 1c. Forge (smithy tier) unlocks Cloth Duster, still blocks Flak Vest (machining tier)
    placeStructure(s, cx - 2, cy, 'forge');
    const craftDuster = craftColonyPowerArmor(s, 'cloth_duster', crafter.id);
    check(craftDuster.ok && craftDuster.item !== null && craftDuster.item.id === 'cloth_duster', 'Cloth Duster crafts at forge');
    check(s.wardrobe.cloth === 300 - (ARMOR_CATALOG.cloth_duster.craftCost.cloth ?? 0), 'Cloth Duster debits exact cloth');
    const stillNoFlak = craftColonyPowerArmor(s, 'flak_vest', crafter.id);
    check(!stillNoFlak.ok && stillNoFlak.reason === 'workbench_tier_too_low', 'Flak Vest still blocked at smithy tier');

    // 1d. Machining Table unlocks Flak Vest/Pants/Helmet + Shield Belt with exact atomic debits
    placeStructure(s, cx - 1, cy, 'machining_table');
    const steelBefore = s.resources.steel;
    const clothBefore = s.wardrobe.cloth;
    const compBefore = s.resources.component ?? 0;
    const chemBefore = s.resources.chemfuel ?? 0;

    const craftFlakVest = craftColonyPowerArmor(s, 'flak_vest', crafter.id);
    check(craftFlakVest.ok && craftFlakVest.item?.id === 'flak_vest', 'Flak Vest crafts at machining table');
    check(
      s.resources.steel === steelBefore - 60 &&
        s.wardrobe.cloth === clothBefore - 30 &&
        s.resources.component === compBefore - 1,
      'Flak Vest debits exact 60 Steel, 30 Cloth, 1 Component'
    );

    const craftShield = craftColonyPowerArmor(s, 'shield_belt', crafter.id);
    check(craftShield.ok && craftShield.item?.kind === 'shield_belt', 'Shield Belt crafts at machining table');
    check(
      s.resources.steel === steelBefore - 60 - 50 &&
        s.resources.component === compBefore - 1 - 4 &&
        s.resources.chemfuel === chemBefore - 10,
      'Shield Belt debits exact 50 Steel, 4 Components, 10 Chemfuel'
    );
    if (craftShield.item && craftShield.item.kind === 'shield_belt') {
      check(
        craftShield.item.maxEnergy >= SHIELD_BELT_SPEC.minMaxEnergy &&
          craftShield.item.maxEnergy <= SHIELD_BELT_SPEC.maxMaxEnergy,
        `Shield Belt maxEnergy (${craftShield.item.maxEnergy}) within 120-180 HP`
      );
    }

    // 1e. Recon / Marine / Cataphract require fabrication tech + fabrication_bench
    const noFabTech = craftColonyPowerArmor(s, 'recon_armor', crafter.id);
    check(!noFabTech.ok && noFabTech.reason === 'missing_tech', 'Recon Armor blocked without fabrication tech');

    s.research.unlocked.starship = true; // unlocks fabrication
    const noFabBench = craftColonyPowerArmor(s, 'recon_armor', crafter.id);
    check(!noFabBench.ok && noFabBench.reason === 'workbench_tier_too_low', 'Recon Armor blocked without fabrication_bench');

    placeStructure(s, cx, cy, 'fabrication_bench');
    const cRecon = craftColonyPowerArmor(s, 'recon_armor', crafter.id);
    const cMarine = craftColonyPowerArmor(s, 'marine_armor', crafter.id);
    const cCata = craftColonyPowerArmor(s, 'cataphract_armor', crafter.id);
    const cCataHelm = craftColonyPowerArmor(s, 'cataphract_helmet', crafter.id);
    check(cRecon.ok && cMarine.ok && cCata.ok && cCataHelm.ok, 'Recon, Marine, Cataphract Armor & Helmet craft at fabrication_bench');

    // 1f. Insufficient materials -> fails cleanly with ZERO partial debit
    s.resources.steel = 10;
    s.resources.component = 1;
    s.resources.chemfuel = 5;
    const brokeCata = craftColonyPowerArmor(s, 'cataphract_armor', crafter.id);
    check(!brokeCata.ok && brokeCata.reason === 'insufficient_materials', 'Cataphract Armor rejected when materials insufficient');
    check(
      s.resources.steel === 10 && s.resources.component === 1 && s.resources.chemfuel === 5,
      'Zero partial debit on insufficient materials'
    );
  }

  // ── 2. Single-Custody Equip, Layer Displacement & Death Custody Return ─────
  {
    const s = createCleanTestColony(3402);
    const [pawnA, pawnB] = getColonists(s);
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    s.research.unlocked.armory = true;
    s.research.unlocked.starship = true;
    placeStructure(s, cx, cy, 'fabrication_bench');
    s.resources.steel = 2000;
    s.resources.chemfuel = 500;
    s.resources.component = 100;
    s.wardrobe = { ...(s.wardrobe ?? { cloth: 0, winter: 0, duster: 0, parkas: 0, dusters: 0 }), cloth: 400 };

    // Cannot equip unowned item
    const ghostEquip = equipColonyPowerArmor(s, pawnA.id, 'marine_armor');
    check(!ghostEquip.ok && ghostEquip.reason === 'not_in_stockpile', 'Cannot equip unowned Marine Armor');

    const fv = craftColonyPowerArmor(s, 'flak_vest', pawnA.id);
    const fp = craftColonyPowerArmor(s, 'flak_pants', pawnA.id);
    const fh = craftColonyPowerArmor(s, 'flak_helmet', pawnA.id);
    const sb = craftColonyPowerArmor(s, 'shield_belt', pawnA.id);
    const ma = craftColonyPowerArmor(s, 'marine_armor', pawnA.id);
    check(Boolean(fv.item && fp.item && fh.item && sb.item && ma.item), 'All progression pieces crafted');

    // Equip full Flak + Shield Belt set on Pawn A
    check(equipColonyPowerArmor(s, pawnA.id, fv.item!.uid).ok, 'Equip Flak Vest');
    check(equipColonyPowerArmor(s, pawnA.id, fp.item!.uid).ok, 'Equip Flak Pants');
    check(equipColonyPowerArmor(s, pawnA.id, fh.item!.uid).ok, 'Equip Flak Helmet');
    check(equipColonyPowerArmor(s, pawnA.id, sb.item!.uid).ok, 'Equip Shield Belt');

    const loA = getPawnPowerArmorLoadout(s, pawnA.id)!;
    check(loA.armor.length === 3 && loA.shieldBelt !== null, 'Flak Vest + Pants + Helmet + Shield Belt coexist on non-overlapping layers');

    // Single custody: Pawn B CANNOT steal Pawn A's equipped Shield Belt or Flak Vest
    const stealAttempt = equipColonyPowerArmor(s, pawnB.id, sb.item!.uid);
    check(!stealAttempt.ok && stealAttempt.reason === 'already_equipped_by_other', 'Single custody blocks equipping another pawn item uid');

    // Upgrade Pawn A from Flak Vest -> Marine Armor: Flak Vest returns atomically to stockpile, Pants + Helmet + Shield stay!
    const upgradeRes = equipColonyPowerArmor(s, pawnA.id, ma.item!.uid);
    check(upgradeRes.ok, 'Upgrade to Marine Armor succeeds');
    check(upgradeRes.unequipped.some((u) => u.uid === fv.item!.uid), 'Flak Vest displaced by Marine Armor');
    const armoryAfterUpgrade = getColonyPowerArmorState(s);
    check(armoryAfterUpgrade.stockpile.some((it) => it.uid === fv.item!.uid), 'Displaced Flak Vest returned to stockpile');
    const loA2 = getPawnPowerArmorLoadout(s, pawnA.id)!;
    check(
      loA2.armor.some((a) => a.uid === ma.item!.uid) &&
        loA2.armor.some((a) => a.uid === fp.item!.uid) &&
        loA2.armor.some((a) => a.uid === fh.item!.uid) &&
        loA2.shieldBelt?.uid === sb.item!.uid,
      'Marine Armor keeps non-overlapping Flak Pants, Flak Helmet, and Shield Belt'
    );

    // Unequip single item returns it to stockpile
    const removed = unequipColonyPowerArmor(s, pawnA.id, fh.item!.uid);
    check(removed.length === 1 && removed[0].uid === fh.item!.uid, 'Unequipping helmet returns exact item');
    check(getColonyPowerArmorState(s).stockpile.some((it) => it.uid === fh.item!.uid), 'Unequipped helmet present in stockpile');

    // Colonist death returns all remaining Wave 34 gear to stockpile
    pawnA.downed = true;
    pawnA.hp = 1;
    applyDamageToPawn(s, pawnA, 50, false, 'Blunt trauma', undefined, {
      isRanged: false,
      damageType: 'blunt',
      bodyPart: 'head', // head is unarmored now
      rollsOverride: [0.99],
    });
    check(pawnA.dead, 'Lethal unarmored head blow kills already-downed pawn');
    const armoryAfterDeath = getColonyPowerArmorState(s);
    check(
      armoryAfterDeath.stockpile.some((it) => it.uid === ma.item!.uid) &&
        armoryAfterDeath.stockpile.some((it) => it.uid === sb.item!.uid),
      'Dead colonist Marine Armor and Shield Belt returned to stockpile (zero loss)'
    );
  }

  // ── 3. Shield Belt Ranged Absorb, Melee Bypass & EMP Pop + Stagger ─────────
  {
    const s = createCleanTestColony(3403);
    const [defender] = getColonists(s);
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    s.research.unlocked.armory = true;
    placeStructure(s, cx, cy, 'machining_table');
    s.resources.steel = 500;
    s.resources.chemfuel = 100;
    s.resources.component = 20;

    const sb = craftColonyPowerArmor(s, 'shield_belt', defender.id);
    check(sb.ok && sb.item !== null, 'Shield Belt crafted');
    check(equipColonyPowerArmor(s, defender.id, sb.item!.uid).ok, 'Shield Belt equipped');

    const startHp = defender.hp;
    const startEnergy = getPawnPowerArmorLoadout(s, defender.id)!.shieldBelt!.energy;
    check(startEnergy >= 120 && startEnergy <= 180, 'Initial shield energy in 120-180 HP');

    // 3a. Ranged hit absorbed by shield (0 HP damage, 0 bleed!)
    applyDamageToPawn(s, defender, 40, true, 'Gunshot wound', undefined, { isRanged: true });
    const afterRanged = getPawnPowerArmorLoadout(s, defender.id)!.shieldBelt!;
    check(defender.hp === startHp, 'Ranged hit absorbed by Shield Belt deals 0 HP damage');
    check(defender.bleeding === 0, 'Ranged hit absorbed by Shield Belt causes 0 bleeding');
    check(afterRanged.energy === startEnergy - 40 && !afterRanged.broken, 'Shield energy decremented by exact 40');

    // 3b. Melee hit BYPASSES active shield!
    const energyBeforeMelee = afterRanged.energy;
    applyDamageToPawn(s, defender, 12, false, 'Blunt trauma', undefined, {
      isRanged: false,
      damageType: 'blunt',
    });
    const afterMelee = getPawnPowerArmorLoadout(s, defender.id)!.shieldBelt!;
    check(afterMelee.energy === energyBeforeMelee, 'Melee hit bypasses Shield Belt (0 shield energy lost)');
    check(defender.hp === startHp - 12, 'Melee hit bypasses Shield Belt and damages HP directly');

    // 3c. EMP hit immediately pops Shield Belt + applies stagger/stun + 0 flesh HP damage!
    const hpBeforeEmp = defender.hp;
    defender.attackCooldown = 0;
    applyDamageToPawn(s, defender, 0, false, 'EMP pulse', undefined, { damageType: 'emp', isRanged: true });
    const afterEmpLo = getPawnPowerArmorLoadout(s, defender.id)!;
    check(afterEmpLo.shieldBelt!.broken && afterEmpLo.shieldBelt!.energy === 0, 'EMP immediately pops Shield Belt to 0 energy');
    check(afterEmpLo.shieldBelt!.resetCooldownTicks === SHIELD_BELT_SPEC.resetCooldownTicks, 'EMP sets full shield reset cooldown (300 ticks)');
    check(afterEmpLo.stunTicks === SHIELD_BELT_SPEC.empStunTicks, 'EMP applies 120-tick stun on loadout');
    check(defender.attackCooldown >= 1.5, 'EMP applies brief stagger cooldown to pawn');
    check(defender.hp === hpBeforeEmp, 'EMP deals 0 direct flesh HP damage');
  }

  // ── 4. RimWorld 3-Tier Layered Armor Rolls (Deflect / Halved / Full) ───────
  {
    const s = createCleanTestColony(3404);
    const [tank] = getColonists(s);
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    s.research.unlocked.armory = true;
    s.research.unlocked.starship = true;
    placeStructure(s, cx, cy, 'fabrication_bench');
    s.resources.steel = 1000;
    s.resources.chemfuel = 200;
    s.resources.component = 50;

    const cata = craftColonyPowerArmor(s, 'cataphract_armor', tank.id);
    const helm = craftColonyPowerArmor(s, 'cataphract_helmet', tank.id);
    check(cata.ok && helm.ok, 'Cataphract Armor & Helmet crafted');
    check(equipColonyPowerArmor(s, tank.id, cata.item!.uid).ok, 'Cataphract Armor equipped');
    check(equipColonyPowerArmor(s, tank.id, helm.item!.uid).ok, 'Cataphract Helmet equipped');

    const hp0 = tank.hp;
    // 4a. Deflected roll (roll = 0.05 < effectiveArmor * 0.5) -> 0 damage, 0 bleed
    applyDamageToPawn(s, tank, 24, true, 'Gunshot wound', undefined, {
      isRanged: true,
      damageType: 'sharp',
      armorPenetration: 0.15,
      bodyPart: 'torso',
      rollsOverride: [0.05],
    });
    check(tank.hp === hp0 && tank.bleeding === 0, 'Deflected Cataphract roll deals 0 HP damage and 0 bleed');

    // 4b. Halved roll (roll in [effectiveArmor*0.5, effectiveArmor)) -> 50% dmg & sharp->blunt (0 bleed!)
    // Cataphract base sharpArmor = 1.20 (awful=0.96 .. legendary=1.74); AP=0.15 => effective >= 0.81
    // Use roll = 0.72 with AP = 0.30 if needed? Let's compute exact midpoint from effective armor!
    const lo = getPawnPowerArmorLoadout(s, tank.id)!;
    const armorRating = Math.min(2.0, Math.round(ARMOR_CATALOG.cataphract_armor.sharpArmor * (lo.armor[0].quality === 'awful' ? 0.8 : lo.armor[0].quality === 'poor' ? 0.9 : lo.armor[0].quality === 'normal' ? 1.0 : lo.armor[0].quality === 'good' ? 1.1 : lo.armor[0].quality === 'excellent' ? 1.18 : lo.armor[0].quality === 'masterwork' ? 1.25 : 1.45) * 100) / 100);
    const ap = 0.45;
    const eff = Math.max(0, Math.min(2.0, Math.round((armorRating - ap) * 100) / 100));
    const midRoll = eff * 0.75; // strictly in [eff*0.5, eff)

    applyDamageToPawn(s, tank, 20, true, 'Gunshot wound', undefined, {
      isRanged: true,
      damageType: 'sharp',
      armorPenetration: ap,
      bodyPart: 'torso',
      rollsOverride: [midRoll],
    });
    check(tank.hp === hp0 - 10, `Halved Cataphract sharp roll deals exact 50% damage (expected ${hp0 - 10}, got ${tank.hp})`);
    check(tank.bleeding === 0, 'Halved sharp->blunt conversion prevents laceration bleeding');

    // 4c. Full penetration roll (roll = 0.99 with high AP so eff < 0.99) -> 100% damage
    const hpBeforeFull = tank.hp;
    applyDamageToPawn(s, tank, 16, true, 'Gunshot wound', undefined, {
      isRanged: true,
      damageType: 'sharp',
      armorPenetration: Math.max(0.5, armorRating - 0.5),
      bodyPart: 'torso',
      rollsOverride: [0.99],
    });
    check(tank.hp === hpBeforeFull - 16, 'Full penetration roll deals 100% damage');
    check(tank.bleeding > 0, 'Full sharp penetration causes bleeding');

    // 4d. Headshot crit covered by Cataphract Helmet deflects on low roll
    const hpBeforeHead = tank.hp;
    applyDamageToPawn(s, tank, 30, true, 'Gunshot wound', undefined, {
      isRanged: true,
      isCrit: true,
      damageType: 'sharp',
      armorPenetration: 0.2,
      rollsOverride: [0.05],
    });
    check(tank.hp === hpBeforeHead, 'Cataphract Helmet deflects headshot crit on low roll');

    // 4e. Heat damage (Mortar shrapnel) uses heatArmor tier
    const hpBeforeHeat = tank.hp;
    applyDamageToPawn(s, tank, 20, false, 'Mortar shrapnel', undefined, {
      isRanged: true,
      damageType: 'heat',
      armorPenetration: 0.1,
      bodyPart: 'torso',
      rollsOverride: [0.05],
    });
    check(tank.hp === hpBeforeHeat, 'Cataphract heat armor deflects mortar heat hit on low roll');
  }

  // ── 5. Exact 1-Second Bucket Shield Recharge & 30Hz === 60Hz Parity ────────
  {
    const s30 = createCleanTestColony(3405);
    const s60 = createCleanTestColony(3405);
    for (const s of [s30, s60]) {
      const [p] = getColonists(s);
      p.id = 'shield_parity_pawn';
      p.skills.construction = 10;
      const cx = Math.floor(s.width / 2);
      const cy = Math.floor(s.height / 2);
      s.research.unlocked.armory = true;
      placeStructure(s, cx, cy, 'machining_table');
      s.resources.steel = 500;
      s.resources.chemfuel = 100;
      s.resources.component = 20;
      const sb = craftColonyPowerArmor(s, 'shield_belt', p.id);
      equipColonyPowerArmor(s, p.id, sb.item!.uid);
      // Pop shield with EMP at t=0
      applyDamageToPawn(s, p, 0, false, 'EMP pulse', undefined, { damageType: 'emp', isRanged: true });
    }

    // Advance 8 full seconds: 5s reset cooldown (boots at 20%) + 3s passive recharge
    for (let i = 0; i < 8 * 30; i++) {
      s30.gameTime += 1 / 30;
      stepColonyShieldBelts(s30, 1 / 30);
    }
    for (let i = 0; i < 8 * 60; i++) {
      s60.gameTime += 1 / 60;
      stepColonyShieldBelts(s60, 1 / 60);
    }

    const p30 = getColonists(s30)[0];
    const p60 = getColonists(s60)[0];
    const lo30 = getPawnPowerArmorLoadout(s30, p30.id)!;
    const lo60 = getPawnPowerArmorLoadout(s60, p60.id)!;

    check(!lo30.shieldBelt!.broken && !lo60.shieldBelt!.broken, 'Popped Shield Belt recovers after 5s reset cooldown');
    check(lo30.shieldBelt!.energy > lo30.shieldBelt!.maxEnergy * 0.2, 'Shield Belt actively recharges past 20% boot charge');
    check(lo30.stunTicks === 0 && lo60.stunTicks === 0, 'EMP stun ticks expire cleanly after 2s');
    check(
      lo30.shieldBelt!.energy === lo60.shieldBelt!.energy &&
        lo30.shieldBelt!.broken === lo60.shieldBelt!.broken &&
        lo30.shieldBelt!.resetCooldownTicks === lo60.shieldBelt!.resetCooldownTicks &&
        lo30.shieldBelt!.empStunTicks === lo60.shieldBelt!.empStunTicks &&
        lo30.stunTicks === lo60.stunTicks &&
        lo30.staggerTicks === lo60.staggerTicks,
      `30Hz === 60Hz bit-for-bit parity (30Hz=${lo30.shieldBelt!.energy}, 60Hz=${lo60.shieldBelt!.energy})`
    );
  }

  // ── 6. Legacy Wave 22 Armor/Helmet Untouched + Save Roundtrip (<120KB) + Perf ──
  {
    const sLegacy = createCleanTestColony(3406);
    const [pLegacy] = getColonists(sLegacy);
    sLegacy.research.unlocked.armory = true;
    sLegacy.resources.wood = 200;
    sLegacy.resources.steel = 200;
    const helm = craftHelmet(sLegacy, 'flak_helmet', pLegacy);
    check(helm !== null && equipColonistHelmet(sLegacy, pLegacy.id, helm.id, true), 'Legacy Wave 22 Flak Helmet crafts & equips');
    const hpBefore = pLegacy.hp;
    applyDamageToPawn(sLegacy, pLegacy, 20, true, 'Gunshot wound');
    check(pLegacy.hp < hpBefore && pLegacy.hp > hpBefore - 20, 'Legacy Wave 22 helmet mitigates damage normally');
    check(
      (sLegacy as GameState & { rimworldArmory?: unknown }).rimworldArmory === undefined,
      'Untouched legacy colony has ZERO rimworldArmory save overhead'
    );

    // Full Wave 34 save/load roundtrip + < 120 KB check + < 4.0ms/tick perf
    const sLive = createCleanTestColony(3407);
    const [pLive] = getColonists(sLive);
    const cx = Math.floor(sLive.width / 2);
    const cy = Math.floor(sLive.height / 2);
    sLive.research.unlocked.armory = true;
    sLive.research.unlocked.starship = true;
    placeStructure(sLive, cx, cy, 'fabrication_bench');
    sLive.resources.steel = 1000;
    sLive.resources.chemfuel = 200;
    sLive.resources.component = 50;

    const ma = craftColonyPowerArmor(sLive, 'marine_armor', pLive.id);
    const sb = craftColonyPowerArmor(sLive, 'shield_belt', pLive.id);
    equipColonyPowerArmor(sLive, pLive.id, ma.item!.uid);
    equipColonyPowerArmor(sLive, pLive.id, sb.item!.uid);
    applyDamageToPawn(sLive, pLive, 35, true, 'Gunshot wound', undefined, { isRanged: true });
    const expectedEnergy = getPawnPowerArmorLoadout(sLive, pLive.id)!.shieldBelt!.energy;

    const saveRes = saveGame(sLive);
    check(saveRes.ok && saveRes.bytes < 120_000, `Save succeeds under 120 KB budget (${saveRes.bytes} bytes)`);
    const loaded = loadSaveSlot(sLive.colonyId);
    check(loaded !== null, 'Saved colony reloads cleanly');
    if (loaded) {
      const loLoaded = getPawnPowerArmorLoadout(loaded, pLive.id);
      check(
        Boolean(loLoaded && loLoaded.armor.some((a) => a.id === 'marine_armor') && loLoaded.shieldBelt?.energy === expectedEnergy),
        'Wave 34 Marine Armor & Shield Belt energy survive save/load roundtrip'
      );
    }
    deleteSaveSlot(sLive.colonyId);

    // 180-tick live performance check (< 4.0ms/tick)
    const t0 = performance.now();
    for (let i = 0; i < 180; i++) {
      stepSimulation(sLive, 1 / 30);
    }
    const avgMs = (performance.now() - t0) / 180;
    check(avgMs < 4.0, `Live tick perf under 4.0ms/tick (measured ${avgMs.toFixed(3)}ms/tick)`);
  }

  // ── 7. Static Audit: 0 Math.random() & 0 simulationRandom() in Wave 34 Block ─
  {
    const enginePath = path.resolve(process.cwd(), 'src/game/engine.ts');
    const engineSrc = fs.readFileSync(enginePath, 'utf8');
    const startIdx = engineSrc.indexOf('// ── WAVE 34 LIVE RIMWORLD POWER ARMOR');
    const endIdx = engineSrc.indexOf('export function evaluateBatteryZzztRisk');
    check(startIdx > 0 && endIdx > startIdx, 'Located Wave 34 block in src/game/engine.ts');
    const block = engineSrc.slice(startIdx, endIdx);
    check(!/Math\.random\b/.test(block), 'Static audit: 0 Math.random() in Wave 34 engine block');
    check(!/simulationRandom\b/.test(block), 'Static audit: 0 simulationRandom() in Wave 34 engine block');
  }

  return {
    passed: true,
    assertions,
    detail: `Wave 34 Live Power Armor & Shield Belt engine verified (${assertions} assertions: craft/tech/workbench gates, single-custody equip, ranged absorb, melee bypass, EMP pop+stagger, 3-tier Sharp/Blunt/Heat armor rolls, 30Hz===60Hz 1s-bucket parity, Wave 22 untouched, <120KB save, <4.0ms/tick).`,
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave34LiveArmorEngine')) {
  runWave34LiveArmorEngineTests()
    .then((res) => {
      console.log(`PASS [wave34LiveArmorEngine]: ${res.assertions} assertions — ${res.detail}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
