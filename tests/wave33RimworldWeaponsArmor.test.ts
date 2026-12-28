import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_EQUIPMENT_IDS,
  ARMOR_CATALOG,
  ARMOR_IDS,
  ARMORY_SAVE_MAX_BYTES,
  QUALITY_SPECS,
  QUALITY_TIERS,
  SHIELD_BELT_SPEC,
  WEAPON_CATALOG,
  WEAPON_IDS,
  advanceCraftingOrder,
  canCraftEquipment,
  canFireRangedWeapon,
  createArmorInstance,
  createColonistLoadout,
  createInitialArmoryState,
  createShieldBeltInstance,
  createWeaponInstance,
  deserializeArmoryState,
  equipItemOnLoadout,
  getCraftCostSilver,
  getEffectiveArmorStats,
  getEffectiveWeaponStats,
  getItemSellValue,
  getShieldBeltMaxEnergy,
  getTotalArmorMovePenalty,
  measureArmorySaveBytes,
  resolveIncomingHit,
  resolveSingleArmorRoll,
  resolveWeaponAttack,
  rollCraftQuality,
  serializeArmoryState,
  startCraftingOrder,
  tickColonistLoadout,
  tickShieldBelt,
  verifyZeroArbitrageCatalog,
  type ArmorId,
  type QualityTier,
  type ResourceBag,
  type WeaponId,
} from '../src/game/systems/rimworldWeaponsArmor';

export async function runWave33RimworldWeaponsArmorTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(message);
    }
  };

  // --------------------------------------------------------------------------
  // 1. 10 Iconic Weapons & 7 Quality Tiers
  // --------------------------------------------------------------------------
  check(WEAPON_IDS.length === 10, `Expected exactly 10 iconic weapons, got ${WEAPON_IDS.length}`);
  check(QUALITY_TIERS.length === 7, `Expected 7 quality tiers, got ${QUALITY_TIERS.length}`);
  check(QUALITY_SPECS.awful.statMultiplier === 0.8, 'Awful quality multiplier must be 0.80x');
  check(QUALITY_SPECS.normal.statMultiplier === 1.0, 'Normal quality multiplier must be 1.00x');
  check(QUALITY_SPECS.masterwork.statMultiplier === 1.25, 'Masterwork quality multiplier must be 1.25x');
  check(QUALITY_SPECS.legendary.statMultiplier === 1.45, 'Legendary quality multiplier must be 1.45x');

  const smithyWeapons = WEAPON_IDS.filter((id) => WEAPON_CATALOG[id].workbenchTier === 'smithy');
  const machiningWeapons = WEAPON_IDS.filter((id) => WEAPON_CATALOG[id].workbenchTier === 'machining');
  const fabricationWeapons = WEAPON_IDS.filter((id) => WEAPON_CATALOG[id].workbenchTier === 'fabrication');
  check(smithyWeapons.length === 4, `Smithy tier should have 4 weapons, got ${smithyWeapons.length}`);
  check(machiningWeapons.length === 5, `Machining tier should have 5 weapons, got ${machiningWeapons.length}`);
  check(fabricationWeapons.length === 1 && fabricationWeapons[0] === 'charge_rifle', 'Fabrication tier should contain Charge Rifle');

  for (const wid of WEAPON_IDS) {
    const spec = WEAPON_CATALOG[wid];
    check(spec.damage > 0 && spec.armorPenetration > 0, `${wid}: positive damage & AP`);
    check(spec.stoppingPower > 0 && spec.burstCount >= 1, `${wid}: positive stopping power & burstCount >= 1`);
    check(spec.cooldownTicks > 0 && spec.range > 0, `${wid}: positive cooldown & range`);
    check(spec.workTicks > 0, `${wid}: positive workTicks`);

    // Strictly monotonic quality scaling from Awful -> Legendary
    let prevDamage = 0;
    let prevAp = 0;
    for (const q of QUALITY_TIERS) {
      const eff = getEffectiveWeaponStats(wid, q);
      check(eff.damage > prevDamage, `${wid} (${q}): damage must strictly increase with quality`);
      check(eff.armorPenetration >= prevAp, `${wid} (${q}): AP must not decrease with quality`);
      prevDamage = eff.damage;
      prevAp = eff.armorPenetration;
    }
  }

  // Burst weapon check
  check(WEAPON_CATALOG.heavy_smg.burstCount === 3, 'Heavy SMG burst count is 3');
  check(WEAPON_CATALOG.assault_rifle.burstCount === 3, 'Assault Rifle burst count is 3');
  check(WEAPON_CATALOG.chain_shotgun.burstCount === 3 && WEAPON_CATALOG.chain_shotgun.stoppingPower >= 2.0, 'Chain Shotgun has 3-shot burst & heavy stopping power');
  check(WEAPON_CATALOG.charge_rifle.burstCount === 3 && WEAPON_CATALOG.charge_rifle.armorPenetration >= 0.35, 'Charge Rifle has 3-shot burst & high AP');
  check(WEAPON_CATALOG.sniper_rifle.range >= 40 && WEAPON_CATALOG.sniper_rifle.armorPenetration >= 0.35, 'Sniper Rifle has long range & high AP');
  check(WEAPON_CATALOG.steel_mace.damageType === 'blunt' && !WEAPON_CATALOG.steel_mace.isRanged, 'Steel Mace is blunt melee');

  // Deterministic quality rolling
  const qRollA = rollCraftQuality(14, 98765, false);
  const qRollB = rollCraftQuality(14, 98765, false);
  check(qRollA === qRollB, 'rollCraftQuality must be 100% deterministic for same inputs');
  const qRollInspired = rollCraftQuality(14, 98765, true);
  check(
    QUALITY_SPECS[qRollInspired].index >= QUALITY_SPECS[qRollA].index,
    'Inspired crafter quality roll must be >= non-inspired roll'
  );

  // Average quality increases with crafter skill
  let sumSkill0 = 0;
  let sumSkill18 = 0;
  for (let s = 1; s <= 40; s++) {
    sumSkill0 += QUALITY_SPECS[rollCraftQuality(0, s * 1337, false)].index;
    sumSkill18 += QUALITY_SPECS[rollCraftQuality(18, s * 1337, false)].index;
  }
  check(sumSkill18 > sumSkill0, 'High crafting skill (18) must produce higher average quality than skill 0');

  // --------------------------------------------------------------------------
  // 2. Layered Sharp / Blunt / Heat Armor & RimWorld 3-Tier Armor Roll
  // --------------------------------------------------------------------------
  // Exact 3-tier formula: effectiveArmor = max(0, armor - AP)
  // armor 1.00 - AP 0.20 = 0.80 effectiveArmor -> deflect < 0.40, halve [0.40, 0.80), full >= 0.80
  const rDeflect = resolveSingleArmorRoll(20, 'sharp', 1.0, 0.2, 0.39);
  check(
    rDeflect.effectiveArmor === 0.8 && rDeflect.outcome === 'deflected' && rDeflect.outgoingDamage === 0,
    'RimWorld 3-tier roll: roll < effectiveArmor/2 must deflect (0% damage)'
  );

  const rHalved = resolveSingleArmorRoll(20, 'sharp', 1.0, 0.2, 0.55);
  check(
    rHalved.outcome === 'halved' && rHalved.outgoingDamage === 10 && rHalved.outgoingDamageType === 'blunt',
    'RimWorld 3-tier roll: effectiveArmor/2 <= roll < effectiveArmor must halve damage and convert sharp -> blunt'
  );

  const rFull = resolveSingleArmorRoll(20, 'sharp', 1.0, 0.2, 0.8);
  check(
    rFull.outcome === 'full' && rFull.outgoingDamage === 20 && rFull.outgoingDamageType === 'sharp',
    'RimWorld 3-tier roll: roll >= effectiveArmor must deal full damage without type conversion'
  );

  const rZeroEff = resolveSingleArmorRoll(20, 'sharp', 0.2, 0.35, 0.01);
  check(
    rZeroEff.effectiveArmor === 0 && rZeroEff.outcome === 'full' && rZeroEff.outgoingDamage === 20,
    'RimWorld 3-tier roll: AP >= armor clamps effectiveArmor to 0 and deals full damage'
  );

  // Mid-game layered combo: Cloth Duster (outer) + Flak Vest (middle) + Flak Pants (skin) + Flak Helmet (headgear)
  let flakPawn = createColonistLoadout('p_flak');
  const eq1 = equipItemOnLoadout(flakPawn, createArmorInstance('a1', 'cloth_duster', 'normal'));
  flakPawn = eq1.loadout;
  const eq2 = equipItemOnLoadout(flakPawn, createArmorInstance('a2', 'flak_vest', 'normal'));
  flakPawn = eq2.loadout;
  const eq3 = equipItemOnLoadout(flakPawn, createArmorInstance('a3', 'flak_pants', 'normal'));
  flakPawn = eq3.loadout;
  const eq4 = equipItemOnLoadout(flakPawn, createArmorInstance('a4', 'flak_helmet', 'normal'));
  flakPawn = eq4.loadout;

  check(
    flakPawn.armor.length === 4 &&
      eq1.unequipped.length === 0 &&
      eq2.unequipped.length === 0 &&
      eq3.unequipped.length === 0 &&
      eq4.unequipped.length === 0,
    'Cloth Duster + Flak Vest + Flak Pants + Flak Helmet must stack cleanly with zero displacement'
  );

  // Torso hit rolls Cloth Duster (outer) THEN Flak Vest (middle)
  // Cloth Duster sharp = 0.12, AP = 0.02 -> eff = 0.10. Roll 0.07 -> halved (20 -> 10, sharp -> blunt!)
  // Flak Vest blunt = 0.36, AP = 0.02 -> eff = 0.34. Roll 0.10 -> deflected (< 0.17) -> 0 damage!
  const layeredHit = resolveIncomingHit(flakPawn, {
    damage: 20,
    damageType: 'sharp',
    armorPenetration: 0.02,
    stoppingPower: 1.0,
    isRanged: true,
    bodyPart: 'torso',
    seed: 123,
    rollsOverride: [0.07, 0.1],
  });
  check(layeredHit.layerResolutions.length === 2, 'Torso hit on Duster+FlakVest evaluates 2 layers');
  check(
    layeredHit.layerResolutions[0].armorId === 'cloth_duster' &&
      layeredHit.layerResolutions[0].outcome === 'halved' &&
      layeredHit.layerResolutions[0].outgoingDamageType === 'blunt',
    'Outer Cloth Duster halves sharp hit and converts it to blunt before inner Flak Vest'
  );
  check(
    layeredHit.layerResolutions[1].armorId === 'flak_vest' &&
      layeredHit.layerResolutions[1].incomingDamageType === 'blunt' &&
      layeredHit.layerResolutions[1].outcome === 'deflected' &&
      layeredHit.finalDamage === 0,
    'Inner Flak Vest evaluates against blunt armor and deflects the remaining halved hit'
  );

  // Body coverage isolation: Head only hits Flak Helmet; Legs hit Duster + Flak Pants; Arms hit Duster only
  const headHit = resolveIncomingHit(flakPawn, {
    damage: 18,
    damageType: 'sharp',
    armorPenetration: 0.1,
    stoppingPower: 1.0,
    isRanged: true,
    bodyPart: 'head',
    seed: 124,
    rollsOverride: [0.95],
  });
  check(
    headHit.layerResolutions.length === 1 && headHit.layerResolutions[0].armorId === 'flak_helmet',
    'Head hit only evaluates headgear (Flak Helmet)'
  );

  const legHit = resolveIncomingHit(flakPawn, {
    damage: 18,
    damageType: 'sharp',
    armorPenetration: 0.1,
    stoppingPower: 1.0,
    isRanged: true,
    bodyPart: 'legs',
    seed: 125,
    rollsOverride: [0.95, 0.95],
  });
  check(
    legHit.layerResolutions.length === 2 &&
      legHit.layerResolutions[0].armorId === 'cloth_duster' &&
      legHit.layerResolutions[1].armorId === 'flak_pants',
    'Leg hit evaluates Cloth Duster (outer) then Flak Pants (skin)'
  );

  // Heat armor check (incendiary hit against Cataphract)
  const reconStats = getEffectiveArmorStats('recon_armor', 'normal');
  const marineStats = getEffectiveArmorStats('marine_armor', 'normal');
  const cataStats = getEffectiveArmorStats('cataphract_armor', 'normal');
  check(
    reconStats.sharpArmor < marineStats.sharpArmor &&
      marineStats.sharpArmor < cataStats.sharpArmor &&
      reconStats.bluntArmor < marineStats.bluntArmor &&
      marineStats.bluntArmor < cataStats.bluntArmor &&
      reconStats.heatArmor < marineStats.heatArmor &&
      marineStats.heatArmor < cataStats.heatArmor,
    'Power armor progression strictly increases Sharp/Blunt/Heat: Recon < Marine < Cataphract'
  );
  check(
    reconStats.moveSpeedPenalty === 0 &&
      marineStats.moveSpeedPenalty > 0 &&
      cataStats.moveSpeedPenalty > marineStats.moveSpeedPenalty,
    'Power armor mobility tradeoff: Recon 0 penalty < Marine < Cataphract'
  );

  // Equipping Power Armor displaces Cloth Duster + Flak Vest (middle+outer) while keeping Flak Helmet & Flak Pants
  const eqPower = equipItemOnLoadout(flakPawn, createArmorInstance('a5', 'cataphract_armor', 'excellent'));
  const displacedIds = eqPower.unequipped.map((i) => i.id).sort();
  check(
    displacedIds.length === 2 && displacedIds[0] === 'cloth_duster' && displacedIds[1] === 'flak_vest',
    'Cataphract Power Armor (middle+outer) cleanly displaces Cloth Duster and Flak Vest'
  );
  check(
    getTotalArmorMovePenalty(eqPower.loadout) > 0.8,
    'Equipped Cataphract + Flak Pants reports cumulative move speed penalty'
  );

  // --------------------------------------------------------------------------
  // 3. Shield Belts (120-180 HP, Ranged Absorb, Melee-Only Rule, EMP Pop/Stun)
  // --------------------------------------------------------------------------
  check(
    getShieldBeltMaxEnergy('awful') === 120 && getShieldBeltMaxEnergy('legendary') === 180,
    'Shield Belt max energy spans 120 HP (Awful) to 180 HP (Legendary)'
  );
  for (const q of QUALITY_TIERS) {
    const hp = getShieldBeltMaxEnergy(q);
    check(hp >= 120 && hp <= 180, `Shield Belt (${q}) max energy ${hp} must be within 120..180 HP`);
  }

  let shieldBrawler = createColonistLoadout('p_brawler');
  shieldBrawler = equipItemOnLoadout(shieldBrawler, createWeaponInstance('w_ar', 'assault_rifle', 'good')).loadout;
  shieldBrawler = equipItemOnLoadout(shieldBrawler, createShieldBeltInstance('sb1', 'normal')).loadout;
  check(shieldBrawler.shieldBelt?.maxEnergy === 140 && shieldBrawler.shieldBelt.energy === 140, 'Normal Shield Belt starts at 140/140 HP');

  // Shield Belt blocks ranged firing (melee-only!)
  const fireCheck = canFireRangedWeapon(shieldBrawler);
  check(
    !fireCheck.allowed && fireCheck.reason === 'shield_belt_blocks_ranged',
    'Shield Belt wearer cannot fire ranged weapons'
  );

  const dummyTarget = createColonistLoadout('p_target');
  const blockedVolley = resolveWeaponAttack(shieldBrawler, dummyTarget, { distance: 15, seed: 555 });
  check(
    !blockedVolley.allowed &&
      blockedVolley.blockedReason === 'shield_belt_blocks_ranged' &&
      blockedVolley.shotsFired === 0 &&
      blockedVolley.totalDamage === 0,
    'resolveWeaponAttack refuses ranged volley from Shield Belt wearer'
  );

  // Switching to Longsword allows melee attacks while wearing Shield Belt!
  shieldBrawler = equipItemOnLoadout(shieldBrawler, createWeaponInstance('w_ls', 'longsword', 'good')).loadout;
  const meleeStrike = resolveWeaponAttack(shieldBrawler, dummyTarget, {
    distance: 1.2,
    seed: 556,
    bodyPartOverride: 'torso',
  });
  check(
    meleeStrike.allowed && meleeStrike.shotsFired === 1 && meleeStrike.totalDamage > 0,
    'Shield Belt wearer CAN attack in melee with Longsword'
  );

  // Ranged damage absorbed by Shield Belt
  const rangedOnShield = resolveIncomingHit(shieldBrawler, {
    damage: 50,
    damageType: 'sharp',
    armorPenetration: 0.35,
    stoppingPower: 1.5,
    isRanged: true,
    bodyPart: 'torso',
    seed: 601,
  });
  check(
    rangedOnShield.shieldAbsorbed === 50 &&
      rangedOnShield.finalDamage === 0 &&
      rangedOnShield.updatedLoadout.shieldBelt?.energy === 90 &&
      !rangedOnShield.shieldPopped,
    'Shield Belt absorbs 50 incoming ranged damage (140 -> 90 HP, 0 flesh damage)'
  );

  // Melee damage BYPASSES Shield Belt completely!
  const meleeOnShield = resolveIncomingHit(rangedOnShield.updatedLoadout, {
    damage: 23,
    damageType: 'sharp',
    armorPenetration: 0.34,
    stoppingPower: 1.5,
    isRanged: false,
    bodyPart: 'torso',
    seed: 602,
  });
  check(
    meleeOnShield.shieldAbsorbed === 0 &&
      meleeOnShield.finalDamage === 23 &&
      meleeOnShield.updatedLoadout.shieldBelt?.energy === 90 &&
      meleeOnShield.staggerTicksApplied > 0,
    'Melee hit bypasses Shield Belt (0 shield drained, full damage to unarmored torso, stagger applied)'
  );

  // EMP hit instantly pops Shield Belt & stuns wearer!
  const empHit = resolveIncomingHit(meleeOnShield.updatedLoadout, {
    damage: 0,
    damageType: 'emp',
    armorPenetration: 0,
    stoppingPower: 0,
    isRanged: true,
    bodyPart: 'torso',
    seed: 603,
  });
  check(
    empHit.empPoppedShield &&
      empHit.shieldPopped &&
      empHit.empStunTicksApplied === SHIELD_BELT_SPEC.empStunTicks &&
      empHit.updatedLoadout.shieldBelt?.energy === 0 &&
      empHit.updatedLoadout.shieldBelt?.broken === true &&
      empHit.updatedLoadout.stunTicks === SHIELD_BELT_SPEC.empStunTicks,
    'EMP hit instantly pops Shield Belt (0 HP, broken=true) and stuns wearer'
  );

  // Stunned wearer cannot attack until stun decays
  const stunnedAttack = resolveWeaponAttack(empHit.updatedLoadout, dummyTarget, { distance: 1.0, seed: 604 });
  check(
    !stunnedAttack.allowed && stunnedAttack.blockedReason === 'attacker_stunned',
    'EMP-stunned colonist cannot attack'
  );

  // Shield Belt recharge cycle after pop
  const afterHalfReset = tickColonistLoadout(empHit.updatedLoadout, 150);
  check(
    afterHalfReset.stunTicks === 0 && afterHalfReset.shieldBelt?.broken === true,
    'After 150 ticks: EMP stun (120) cleared, shield still resetting (300 cooldown)'
  );
  const afterResetAndCharge = tickShieldBelt(afterHalfReset.shieldBelt!, 150 + 600);
  check(
    !afterResetAndCharge.broken && afterResetAndCharge.energy === afterResetAndCharge.maxEnergy,
    'After reset cooldown + recharge ticks, Shield Belt recovers to full 140/140 HP'
  );

  // --------------------------------------------------------------------------
  // 4. Real Crafting & Zero-Arbitrage Proof
  // --------------------------------------------------------------------------
  const arbAudit = verifyZeroArbitrageCatalog();
  check(
    arbAudit.valid && arbAudit.violations.length === 0 && arbAudit.entries.length === ALL_EQUIPMENT_IDS.length,
    `Zero-arbitrage audit must pass for all ${ALL_EQUIPMENT_IDS.length} items (violations: ${arbAudit.violations.join('; ')})`
  );

  for (const itemId of ALL_EQUIPMENT_IDS) {
    const craftCost = getCraftCostSilver(itemId);
    for (const q of QUALITY_TIERS) {
      const sellVal = getItemSellValue(itemId, q);
      check(
        sellVal < craftCost,
        `Zero-arbitrage: ${itemId} (${q}) sellValue ${sellVal} must be strictly < craftCostSilver ${craftCost}`
      );
    }
  }

  // Tech gate & workbench gate & zero-freebie material enforcement
  let armory = createInitialArmoryState();
  const poorBag: ResourceBag = { wood: 10, steel: 20, cloth: 10, chemfuel: 0, component: 0 };

  const blockedTech = startCraftingOrder(armory, { steel: 500, component: 50, chemfuel: 100 }, {
    itemId: 'charge_rifle',
    unlockedTechs: ['primitive_smithing', 'armory'], // missing 'fabrication'
    availableWorkbenchTier: 'fabrication',
    crafterSkill: 15,
    seed: 700,
  });
  check(!blockedTech.ok && blockedTech.reason === 'missing_tech', 'Charge Rifle blocked without fabrication tech');

  const blockedBench = startCraftingOrder(armory, { steel: 500, component: 50, chemfuel: 100 }, {
    itemId: 'assault_rifle',
    unlockedTechs: ['armory'],
    availableWorkbenchTier: 'smithy', // needs machining
    crafterSkill: 12,
    seed: 701,
  });
  check(!blockedBench.ok && blockedBench.reason === 'workbench_tier_too_low', 'Assault Rifle blocked at Smithy workbench');

  const blockedMats = startCraftingOrder(armory, poorBag, {
    itemId: 'flak_vest',
    unlockedTechs: ['armory'],
    availableWorkbenchTier: 'machining',
    crafterSkill: 10,
    seed: 702,
  });
  check(
    !blockedMats.ok &&
      blockedMats.reason === 'insufficient_materials' &&
      blockedMats.resources.steel === 20 &&
      blockedMats.armory.activeOrders.length === 0,
    'Insufficient materials blocks craft cleanly with zero mutation and zero freebies'
  );

  // Valid crafting flow: exact material deduction + workTicks gating
  const richBag: ResourceBag = { wood: 100, steel: 300, cloth: 150, chemfuel: 80, component: 25 };
  const elig = canCraftEquipment('charge_rifle', richBag, ['fabrication'], 'fabrication');
  check(elig.canCraft, 'Charge Rifle eligible with fabrication tech, workbench, and materials');

  const started = startCraftingOrder(armory, richBag, {
    itemId: 'charge_rifle',
    unlockedTechs: ['fabrication'],
    availableWorkbenchTier: 'fabrication',
    crafterSkill: 16,
    seed: 8888,
    inspired: false,
  });
  check(
    started.ok &&
      started.order !== null &&
      started.resources.steel === 250 &&
      started.resources.component === 15 &&
      started.resources.chemfuel === 60 &&
      started.armory.stockpile.length === 0,
    'Starting Charge Rifle craft deducts exact 50 steel, 10 component, 20 chemfuel and does not spawn item early'
  );
  armory = started.armory;

  const partial = advanceCraftingOrder(armory, started.order!.orderId, 400);
  check(
    partial.completedItem === null && partial.armory.activeOrders[0].workTicksRemaining === 560,
    'Partial workTicks (400/960) does not complete item early'
  );
  armory = partial.armory;

  const finished = advanceCraftingOrder(armory, started.order!.orderId, 560);
  check(
    finished.completedItem !== null &&
      finished.completedItem.id === 'charge_rifle' &&
      finished.armory.activeOrders.length === 0 &&
      finished.armory.stockpile.length === 1,
    'Completing remaining 560 workTicks produces Charge Rifle in stockpile and clears order'
  );
  armory = finished.armory;

  // --------------------------------------------------------------------------
  // 5. Save-Compact Serialization (< 4 KB) & Lossless Round-Trip
  // --------------------------------------------------------------------------
  // Build a heavy late-game colony: 12 fully equipped colonists + 15 stockpiled items + 4 active orders
  const weaponsPool: WeaponId[] = [...WEAPON_IDS];
  const armorsPool: ArmorId[] = [...ARMOR_IDS];
  const qualitiesPool: QualityTier[] = [...QUALITY_TIERS];

  let heavyState = createInitialArmoryState();
  let seq = 1;
  for (let i = 0; i < 12; i++) {
    const cid = `c${i + 1}`;
    let lo = createColonistLoadout(cid);
    const wId = weaponsPool[i % weaponsPool.length];
    const q = qualitiesPool[(i * 2) % qualitiesPool.length];
    lo = equipItemOnLoadout(lo, createWeaponInstance(`w${seq++}`, wId, q)).loadout;
    if (i < 4) {
      lo = equipItemOnLoadout(lo, createArmorInstance(`a${seq++}`, 'cloth_duster', q)).loadout;
      lo = equipItemOnLoadout(lo, createArmorInstance(`a${seq++}`, 'flak_vest', q)).loadout;
      lo = equipItemOnLoadout(lo, createArmorInstance(`a${seq++}`, 'flak_pants', q)).loadout;
      lo = equipItemOnLoadout(lo, createArmorInstance(`a${seq++}`, 'flak_helmet', q)).loadout;
    } else if (i < 8) {
      lo = equipItemOnLoadout(lo, createArmorInstance(`a${seq++}`, 'marine_armor', q)).loadout;
      lo = equipItemOnLoadout(lo, createArmorInstance(`a${seq++}`, 'marine_helmet', q)).loadout;
    } else {
      lo = equipItemOnLoadout(lo, createArmorInstance(`a${seq++}`, 'cataphract_armor', q)).loadout;
      lo = equipItemOnLoadout(lo, createArmorInstance(`a${seq++}`, 'cataphract_helmet', q)).loadout;
    }
    if (i % 3 === 0) {
      const sb = createShieldBeltInstance(`sb${seq++}`, q);
      sb.energy = 85;
      lo = equipItemOnLoadout(lo, sb).loadout;
    }
    heavyState.colonistLoadouts[cid] = lo;
  }

  for (let i = 0; i < 15; i++) {
    const q = qualitiesPool[i % qualitiesPool.length];
    if (i % 2 === 0) {
      heavyState.stockpile.push(createWeaponInstance(`sw${seq++}`, weaponsPool[i % weaponsPool.length], q));
    } else {
      heavyState.stockpile.push(createArmorInstance(`sa${seq++}`, armorsPool[i % armorsPool.length], q));
    }
  }

  heavyState.nextItemSeq = seq;
  const orderBag: ResourceBag = { wood: 500, steel: 2000, cloth: 500, chemfuel: 500, component: 100 };
  let curBag = orderBag;
  for (let i = 0; i < 4; i++) {
    const res = startCraftingOrder(heavyState, curBag, {
      itemId: weaponsPool[(i + 5) % weaponsPool.length],
      unlockedTechs: ['primitive_smithing', 'armory', 'fabrication'],
      availableWorkbenchTier: 'fabrication',
      crafterSkill: 12 + i,
      seed: 9000 + i,
    });
    heavyState = res.armory;
    curBag = res.resources;
  }

  const saveBytes = measureArmorySaveBytes(heavyState);
  check(
    saveBytes < ARMORY_SAVE_MAX_BYTES,
    `Late-game 12-colonist + 15-stockpile + 4-order save must be strictly < 4 KB (got ${saveBytes} bytes)`
  );

  const compactJson = JSON.stringify(serializeArmoryState(heavyState));
  const restored = deserializeArmoryState(JSON.parse(compactJson));
  check(
    JSON.stringify(restored) === JSON.stringify(heavyState),
    'deserializeArmoryState(serializeArmoryState(heavyState)) must be 100% lossless bit-for-bit identical'
  );

  // --------------------------------------------------------------------------
  // 6. Static Determinism Audit: 0 Math.random() & 0 NaN
  // --------------------------------------------------------------------------
  const srcPath = path.resolve(process.cwd(), 'src/game/systems/rimworldWeaponsArmor.ts');
  const srcText = fs.readFileSync(srcPath, 'utf8');
  check(!/Math\.random\b/.test(srcText), 'Static audit: 0 Math.random() in src/game/systems/rimworldWeaponsArmor.ts');
  check(!/\bNaN\b/.test(compactJson), 'Runtime audit: 0 NaN in serialized armory save');

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (10 iconic weapons Smithy->Machining->Fabrication, 7 quality tiers 0.80x..1.45x, RimWorld 3-tier layered armor roll + body coverage + Cloth/Flak->Recon->Marine->Cataphract progression, Shield Belts 120-180 HP ranged-absorb/melee-only/EMP-pop-stun, zero-arbitrage craft proof across all ${ALL_EQUIPMENT_IDS.length} items, lossless round-trip at ${saveBytes}B < 4KB, 0 Math.random)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 5).join(' | ')}`;

  return { passed, assertions, summary };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave33RimworldWeaponsArmor')) {
  runWave33RimworldWeaponsArmorTests()
    .then((res) => {
      console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave33RimworldWeaponsArmor]: ${res.summary}`);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
