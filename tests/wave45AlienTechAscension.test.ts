import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  ALIEN_ASCENSION_MAX_SAVE_BYTES,
  ALIEN_BLUEPRINT_CATALOG,
  ALIEN_BLUEPRINT_IDS,
  ALIEN_CIVIC_IDS,
  ALIEN_DOMAINS,
  ALIEN_EQUIPMENT_IDS,
  ALIEN_EQUIPMENT_STATS,
  ALIEN_MODIFIER_CAPS,
  ALIEN_SALVAGE_CATALOG,
  ALIEN_SALVAGE_IDS,
  ALIEN_TRANSPORT_IDS,
  MIN_RAID_DISCOVERY_DAY,
  SPACER_BENCHMARK_STATS,
  ascendColonistToAndroid,
  buildAlienAscensionAiMindDigest,
  canBuyAlienArtifactFromOrdinaryMerchant,
  canBuyAlienBlueprintFromOrdinaryMerchant,
  computeMaterialReplacementValue,
  constructAlienCivicMarvel,
  constructAlienTransport,
  craftAlienEquipment,
  createAlienTechAscensionState,
  deserializeAlienTechAscension,
  evaluateAndroidIdeoligionReaction,
  formatAlienAscensionChronicleDigest,
  getAlienAscensionModifiers,
  getAlienTechAscensionSaveBytes,
  rollRaidAlienSalvageDiscovery,
  sellAlienSalvageArtifact,
  serializeAlienTechAscension,
  startXenoDecoding,
  stepXenoDecodingDaily,
  type AlienArmorStats,
  type AlienBlueprintId,
  type AlienTechAscensionState,
  type AlienWeaponStats,
  type ColonyMaterialPool,
} from '../src/game/systems/alienTechAscension';

function makeRichMaterials(): ColonyMaterialPool {
  return {
    steel: 12000,
    silver: 18000,
    component: 400,
  };
}

function stockVaultSalvage(state: AlienTechAscensionState, qtyPerType: number): void {
  for (const id of ALIEN_SALVAGE_IDS) {
    state.salvage[id] += qtyPerType;
  }
}

function decodeBlueprintToCompletion(
  state: AlienTechAscensionState,
  blueprintId: AlienBlueprintId,
  materials: ColonyMaterialPool,
  startDay: number,
  scientistIntellectual = 12
): { completedDay: number; eurekaHits: number; glitchHits: number } {
  const startRes = startXenoDecoding(state, blueprintId, {
    day: startDay,
    hasResearchLab: true,
    scientistName: 'Dr. Elena Vance',
    scientistIntellectual,
    materials,
  });
  if (!startRes.ok) {
    throw new Error(`Failed to start decoding ${blueprintId}: ${startRes.reason}`);
  }

  let day = startDay;
  let eurekaHits = 0;
  let glitchHits = 0;
  for (let i = 0; i < 12; i += 1) {
    day += 1;
    const step = stepXenoDecodingDaily(state, {
      day,
      hasResearchLab: true,
      labPowered: true,
      scientistIntellectual,
    });
    if (step.outcome === 'eureka') eurekaHits += 1;
    if (step.outcome === 'glitch') glitchHits += 1;
    if (step.completed) {
      return { completedDay: day, eurekaHits, glitchHits };
    }
  }
  throw new Error(`Decoding ${blueprintId} did not finish within 12 days`);
}

export async function runWave45AlienTechAscensionTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: boolean, label: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(`FAIL: ${label}`);
    }
  };

  const originalMathRandom = Math.random;
  Math.random = () => {
    throw new Error('Math.random() is strictly forbidden in Alien Tech Ascension Core!');
  };

  try {
    // =========================================================================
    // 1. Catalog Integrity, Zero Arbitrage & Plain-English Copy
    // =========================================================================
    check(ALIEN_SALVAGE_IDS.length === 4, 'Exactly 4 rare Alien Salvage Artifact types exist');
    check(ALIEN_DOMAINS.length === 4, 'Exactly 4 cross-domain Alien Tech tiers exist');
    check(ALIEN_BLUEPRINT_IDS.length === 14, 'All 14 Alien blueprints are registered');
    check(ALIEN_EQUIPMENT_IDS.length === 4, '4 Alien Weapons & Exo-Armor blueprints exist');
    check(ALIEN_TRANSPORT_IDS.length === 3, '3 Alien Transport blueprints exist');
    check(ALIEN_CIVIC_IDS.length === 6, '6 Alien Entertainment & Civic Marvel blueprints exist');

    for (const sid of ALIEN_SALVAGE_IDS) {
      const spec = ALIEN_SALVAGE_CATALOG[sid];
      check(
        spec.ordinaryMerchantBuyAllowed === false &&
          canBuyAlienArtifactFromOrdinaryMerchant(sid) === false,
        `Artifact '${sid}' cannot be bought from ordinary merchants`
      );
      check(
        spec.sellValue > 0 && spec.sellValue < spec.baseMarketValue * 0.6,
        `Artifact '${sid}' sellValue (${spec.sellValue}) is strictly non-arbitrage (< 60% market value ${spec.baseMarketValue})`
      );
      check(
        !spec.name.includes('_') && !spec.description.includes('_'),
        `Artifact '${sid}' uses plain-English name and description`
      );
    }

    for (const bpId of ALIEN_BLUEPRINT_IDS) {
      const def = ALIEN_BLUEPRINT_CATALOG[bpId];
      const replacementCost = computeMaterialReplacementValue(def.buildMaterials, def.buildSalvage);
      const decodeSalvageCount = Object.values(def.decodeSalvage).reduce((a, b) => a + (b ?? 0), 0);
      const buildSalvageCount = Object.values(def.buildSalvage).reduce((a, b) => a + (b ?? 0), 0);
      check(
        def.decodeDays >= 2 && def.decodeDays <= 4,
        `Blueprint '${bpId}' has 2-4 day decoding duration (${def.decodeDays}d)`
      );
      check(
        decodeSalvageCount >= 1 && buildSalvageCount >= 1,
        `Blueprint '${bpId}' requires real Alien Salvage for both decoding and building`
      );
      check(
        canBuyAlienBlueprintFromOrdinaryMerchant(bpId) === false &&
          def.sellValue < replacementCost,
        `Blueprint '${bpId}' enforces zero trade arbitrage (sell ${def.sellValue} < replacement ${replacementCost})`
      );
      check(
        !def.name.includes('_') && !def.summary.includes('_'),
        `Blueprint '${bpId}' has plain-English name and summary`
      );
    }

    // =========================================================================
    // 2. Alien Weapons & Exo-Armor Clearly Surpass Spacer / Cataphract Stats
    // =========================================================================
    const lance = ALIEN_EQUIPMENT_STATS.phase_lance_rifle as AlienWeaponStats;
    const arc = ALIEN_EQUIPMENT_STATS.singularity_arc_cannon as AlienWeaponStats;
    const glaive = ALIEN_EQUIPMENT_STATS.plasma_edge_glaive as AlienWeaponStats;
    const exo = ALIEN_EQUIPMENT_STATS.adaptive_phase_exo_armor as AlienArmorStats;

    check(
      lance.damage > SPACER_BENCHMARK_STATS.chargeRifle.damage &&
        lance.armorPenetration > SPACER_BENCHMARK_STATS.chargeRifle.armorPenetration &&
        lance.stoppingPower > SPACER_BENCHMARK_STATS.chargeRifle.stoppingPower &&
        lance.range > SPACER_BENCHMARK_STATS.chargeRifle.range,
      'Phase-Lance Rifle clearly surpasses Spacer Charge Rifle in damage, AP, stopping power, and range'
    );
    check(
      arc.damage > lance.damage &&
        arc.armorPenetration >= 0.8 &&
        arc.stoppingPower >= 3.0 &&
        arc.empDisruption > 0.5,
      'Singularity Arc Cannon delivers apex anti-armor damage, AP, stopping power, and EMP disruption'
    );
    check(
      !glaive.isRanged &&
        glaive.damage >= 30 &&
        glaive.armorPenetration >= 0.7 &&
        glaive.stoppingPower >= 2.0,
      'Plasma-Edge Glaive is an apex Alien melee weapon'
    );
    check(
      exo.sharpArmor > SPACER_BENCHMARK_STATS.cataphractArmor.sharpArmor &&
        exo.bluntArmor > SPACER_BENCHMARK_STATS.cataphractArmor.bluntArmor &&
        exo.heatArmor > SPACER_BENCHMARK_STATS.cataphractArmor.heatArmor &&
        exo.moveSpeedPenalty < SPACER_BENCHMARK_STATS.cataphractArmor.moveSpeedPenalty &&
        exo.coverage.length === 4,
      'Adaptive Phase Exo-Armor clearly surpasses Cataphract Armor on all resistances with lower speed penalty'
    );

    // =========================================================================
    // 3. Offensive Raid Discovery Storytelling (Day >= 10, Seeded Provenance)
    // =========================================================================
    const raidStateA = createAlienTechAscensionState(4501, 5);
    const earlyRaid = rollRaidAlienSalvageDiscovery(raidStateA, {
      raidDay: MIN_RAID_DISCOVERY_DAY - 1,
      raidSucceeded: true,
      sourceFactionName: 'Iron Syndicate',
      rivalTechTier: 'spacer',
    });
    check(
      !earlyRaid.discovered &&
        earlyRaid.artifactsAwarded.length === 0 &&
        raidStateA.provenance.length === 0,
      'Offensive raid before Day 10 does not award Alien Salvage'
    );

    const failedRaid = rollRaidAlienSalvageDiscovery(raidStateA, {
      raidDay: 14,
      raidSucceeded: false,
      sourceFactionName: 'Iron Syndicate',
      rivalTechTier: 'spacer',
    });
    check(
      !failedRaid.discovered &&
        failedRaid.artifactsAwarded.length === 0 &&
        raidStateA.totalRaidsDiscovered === 0,
      'Failed offensive raid on Day 14 awards zero Alien Salvage'
    );

    // Run deterministic sequence of Day 10+ successful raids on two identical states
    const raidStateB = createAlienTechAscensionState(4501, 5);
    let discoveriesCount = 0;
    let sawTwoArtifactDrop = false;
    let allProvenancePlainEnglish = true;
    const discoveredTypes = new Set<string>();

    for (let i = 0; i < 12; i += 1) {
      const input = {
        raidDay: 10 + i * 2,
        raidSucceeded: true,
        sourceFactionName: i % 2 === 0 ? 'Iron Syndicate' : 'Obsidian Reavers',
        rivalTechTier: (i % 3 === 0 ? 'ancient' : 'spacer') as 'ancient' | 'spacer',
        raidPowerScore: 210,
        raidIndex: i,
      };
      const resA = rollRaidAlienSalvageDiscovery(raidStateA, input);
      const resB = rollRaidAlienSalvageDiscovery(raidStateB, input);

      check(
        resA.discovered === resB.discovered &&
          JSON.stringify(resA.artifactsAwarded) === JSON.stringify(resB.artifactsAwarded),
        `Raid #${i + 1} discovery is 100% deterministic for identical seed and inputs`
      );

      if (resA.discovered) {
        discoveriesCount += 1;
        if (resA.artifactsAwarded.length === 2) sawTwoArtifactDrop = true;
        for (const a of resA.artifactsAwarded) discoveredTypes.add(a);
        if (
          !resA.provenance ||
          !resA.chronicleLine ||
          resA.chronicleLine.includes('_') ||
          !resA.chronicleLine.includes('Alien Crash Journey') ||
          !resA.chronicleLine.includes(input.sourceFactionName)
        ) {
          allProvenancePlainEnglish = false;
        }
      }
    }

    check(discoveriesCount >= 5, `Day 10+ raids reliably discover Xeno-Relics (${discoveriesCount}/12)`);
    check(sawTwoArtifactDrop, 'At least one raid discovery yielded 2 rare Alien Salvage artifacts');
    check(discoveredTypes.size >= 3, `Multiple Alien Salvage types recovered (${discoveredTypes.size}/4)`);
    check(allProvenancePlainEnglish, 'All raid provenance chronicle lines are plain English with Alien Crash Journey story');

    // =========================================================================
    // 4. Xeno-Decoding Lab: Gates, Zero-Mutation Shortfall, Multi-Day Eureka/Glitch
    // =========================================================================
    const labState = createAlienTechAscensionState(4509, 12);
    stockVaultSalvage(labState, 1);
    const mats = makeRichMaterials();

    // Missing Research Lab -> zero mutation
    const noLabRes = startXenoDecoding(labState, 'phase_lance_rifle', {
      day: 12,
      hasResearchLab: false,
      scientistIntellectual: 10,
      materials: mats,
    });
    check(
      !noLabRes.ok &&
        labState.activeDecoding === null &&
        mats.steel === 12000 &&
        labState.salvage.phase_alloy === 1,
      'startXenoDecoding refuses without Research Lab and mutates nothing'
    );

    // Insufficient Intellectual skill -> zero mutation
    const lowSkillRes = startXenoDecoding(labState, 'singularity_arc_cannon', {
      day: 12,
      hasResearchLab: true,
      scientistIntellectual: 3,
      materials: mats,
    });
    check(
      !lowSkillRes.ok && labState.activeDecoding === null && mats.silver === 18000,
      'startXenoDecoding refuses low scientist Intellectual skill with zero mutation'
    );

    // Shortfall rollback (enough salvage, not enough steel)
    const poorMats: ColonyMaterialPool = { steel: 5, silver: 500, component: 10 };
    const shortfallRes = startXenoDecoding(labState, 'phase_lance_rifle', {
      day: 12,
      hasResearchLab: true,
      scientistIntellectual: 10,
      materials: poorMats,
    });
    check(
      !shortfallRes.ok &&
        (shortfallRes.missingMaterials?.steel ?? 0) > 0 &&
        poorMats.steel === 5 &&
        poorMats.silver === 500 &&
        labState.salvage.phase_alloy === 1,
      'startXenoDecoding enforces strict zero-mutation shortfall rollback on materials'
    );

    // Shortfall rollback on missing Alien Salvage
    labState.salvage.phase_alloy = 0;
    const noSalvageRes = startXenoDecoding(labState, 'phase_lance_rifle', {
      day: 12,
      hasResearchLab: true,
      scientistIntellectual: 10,
      materials: mats,
    });
    check(
      !noSalvageRes.ok &&
        (noSalvageRes.missingSalvage?.phase_alloy ?? 0) === 1 &&
        mats.steel === 12000 &&
        mats.component === 400,
      'startXenoDecoding refuses when required Alien Salvage is missing (zero freebies)'
    );

    // Start valid decoding and test lab power pause + multi-day completion
    labState.salvage.phase_alloy = 2;
    const steelBefore = mats.steel;
    const silverBefore = mats.silver;
    const compBefore = mats.component;
    const startOk = startXenoDecoding(labState, 'phase_lance_rifle', {
      day: 14,
      hasResearchLab: true,
      scientistName: 'Dr. Mara Solis',
      scientistIntellectual: 10,
      materials: mats,
    });
    check(
      startOk.ok &&
        labState.activeDecoding !== null &&
        mats.steel === steelBefore - 60 &&
        mats.silver === silverBefore - 120 &&
        mats.component === compBefore - 4 &&
        labState.salvage.phase_alloy === 1,
      'startXenoDecoding atomically deducts Steel, Silver, Components, and Alien Salvage'
    );

    // Cannot start a second decoding while one is active
    const concurrentRes = startXenoDecoding(labState, 'plasma_edge_glaive', {
      day: 14,
      hasResearchLab: true,
      scientistIntellectual: 10,
      materials: mats,
    });
    check(!concurrentRes.ok, 'Cannot start second concurrent Xeno-Decoding while lab is busy');

    // Lab unpowered pauses cleanly
    const pausedStep = stepXenoDecodingDaily(labState, {
      day: 15,
      hasResearchLab: true,
      labPowered: false,
      scientistIntellectual: 10,
    });
    check(
      pausedStep.outcome === 'paused' && pausedStep.progressDays === 0 && !pausedStep.completed,
      'Unpowered Xeno-Decoding Lab pauses cleanly without progress'
    );

    // Step to completion
    let finishedLance = false;
    for (let d = 16; d <= 22; d += 1) {
      const step = stepXenoDecodingDaily(labState, {
        day: d,
        hasResearchLab: true,
        labPowered: true,
        scientistIntellectual: 10,
      });
      if (step.completed && step.unlockedBlueprintId === 'phase_lance_rifle') {
        finishedLance = true;
        break;
      }
    }
    check(
      finishedLance &&
        labState.unlockedTechs.includes('phase_lance_rifle') &&
        labState.activeDecoding === null,
      'Multi-day Xeno-Decoding completes and unlocks Phase-Lance Rifle'
    );

    // Verify seeded Eureka and Glitch events occur deterministically across multi-blueprint R&D
    const rndState = createAlienTechAscensionState(4515, 14);
    stockVaultSalvage(rndState, 40);
    const rndMats = makeRichMaterials();
    let totalEurekas = 0;
    let totalGlitches = 0;
    let curDay = 14;
    for (const bpId of ALIEN_BLUEPRINT_IDS) {
      const res = decodeBlueprintToCompletion(rndState, bpId, rndMats, curDay, 11);
      totalEurekas += res.eurekaHits;
      totalGlitches += res.glitchHits;
      curDay = res.completedDay + 1;
    }
    check(
      rndState.unlockedTechs.length === 14,
      'All 14 Alien blueprints across all 4 domains decode cleanly to completion'
    );
    check(totalEurekas >= 1, `Deterministic seeded Eureka roll occurred during R&D (${totalEurekas})`);
    check(totalGlitches >= 1, `Deterministic seeded Containment Glitch roll occurred during R&D (${totalGlitches})`);

    // =========================================================================
    // 5. All 4 Cross-Domain Alien Builds + Shortfall Guards + Ideoligion Reaction
    // =========================================================================
    const lockedState = createAlienTechAscensionState(4520, 15);
    stockVaultSalvage(lockedState, 10);
    const lockedMats = makeRichMaterials();
    check(
      !craftAlienEquipment(lockedState, 'phase_lance_rifle', { day: 15, materials: lockedMats }).ok,
      'Cannot craft Alien weapon before decoding its blueprint'
    );
    check(
      !ascendColonistToAndroid(lockedState, {
        colonistId: 'c1',
        colonistName: 'Kael',
        day: 15,
        hasMedicalOrCyberLab: true,
        materials: lockedMats,
      }).ok,
      'Cannot ascend colonist to Xeno-Android before decoding Xeno-Android Chassis'
    );
    check(
      !constructAlienTransport(lockedState, 'anti_grav_skimmer', { day: 15, materials: lockedMats }).ok,
      'Cannot build Alien transport before decoding its blueprint'
    );
    check(
      !constructAlienCivicMarvel(lockedState, 'zero_point_generator', { day: 15, materials: lockedMats }).ok,
      'Cannot build Alien civic marvel before decoding its blueprint'
    );

    // Domain 1: Craft all 4 Alien Weapons & Exo-Armor on unlocked rndState
    for (const eqId of ALIEN_EQUIPMENT_IDS) {
      const craftRes = craftAlienEquipment(rndState, eqId, {
        day: curDay,
        materials: rndMats,
        builderName: 'Armorer Tarek',
      });
      check(
        craftRes.ok && rndState.craftedEquipment[eqId] === 1,
        `Crafted Alien equipment '${eqId}' with real materials and Alien Salvage`
      );
    }

    // Domain 2: Xeno-Android Body Ascension & Ideoligion Reactions
    const androidShortfallMats: ColonyMaterialPool = { steel: 20, silver: 20, component: 1 };
    const androidFail = ascendColonistToAndroid(rndState, {
      colonistId: 'c_fail',
      colonistName: 'Bram',
      day: curDay,
      hasMedicalOrCyberLab: true,
      materials: androidShortfallMats,
      colonyCreed: 'church_of_singularity',
    });
    check(
      !androidFail.ok && androidShortfallMats.steel === 20 && rndState.androids.length === 0,
      'ascendColonistToAndroid refuses on material shortfall with zero mutation'
    );

    const bioBefore = rndState.salvage.bio_circuit;
    const coreBefore = rndState.salvage.xeno_core;
    const androidSingularity = ascendColonistToAndroid(rndState, {
      colonistId: 'c_vera',
      colonistName: 'Vera Vance',
      day: curDay,
      hasMedicalOrCyberLab: true,
      materials: rndMats,
      colonyCreed: 'church_of_singularity',
    });
    check(
      androidSingularity.ok &&
        androidSingularity.android !== null &&
        rndState.salvage.bio_circuit === bioBefore - 1 &&
        rndState.salvage.xeno_core === coreBefore - 1,
      'Xeno-Android ascension consumes real Bio-Circuit, Xeno-Core, Steel, Silver, and Components'
    );
    check(
      androidSingularity.android?.bleedingImmunity === true &&
        androidSingularity.android?.minSafeTempC === -70 &&
        androidSingularity.android?.maxSafeTempC === 80 &&
        androidSingularity.android?.workEfficiencyBonusPct === 28 &&
        androidSingularity.android?.combatEfficiencyBonusPct === 28,
      'Xeno-Android grants zero bleeding, -70C..+80C extreme temp immunity, and +28% work/combat efficiency'
    );
    check(
      androidSingularity.ideoligionReaction?.stance === 'revered' &&
        (androidSingularity.ideoligionReaction?.colonyMoraleDelta ?? 0) > 0,
      'Machine/Singularity Cult reveres Xeno-Android ascension with positive morale boost'
    );

    // Duplicate ascension refused
    const dupAndroid = ascendColonistToAndroid(rndState, {
      colonistId: 'c_vera',
      colonistName: 'Vera Vance',
      day: curDay,
      hasMedicalOrCyberLab: true,
      materials: rndMats,
      colonyCreed: 'church_of_singularity',
    });
    check(!dupAndroid.ok, 'Already-ascended colonist cannot be ascended a second time');

    // Traditional Hearth faith reaction -> cultural debate & tension
    const androidHearth = ascendColonistToAndroid(rndState, {
      colonistId: 'c_milo',
      colonistName: 'Milo Hearth',
      day: curDay + 1,
      hasMedicalOrCyberLab: true,
      materials: rndMats,
      colonyCreed: 'church_of_dawn',
    });
    check(
      androidHearth.ok &&
        androidHearth.ideoligionReaction?.stance === 'debated' &&
        (androidHearth.ideoligionReaction?.colonyMoraleDelta ?? 0) < 0 &&
        (androidHearth.ideoligionReaction?.ideologicalTensionDelta ?? 0) > 10,
      'Traditional Hearth faith responds to Xeno-Android ascension with cultural debate and tension'
    );

    const archonReaction = evaluateAndroidIdeoligionReaction('archon_logic_creed', 'Sera');
    const vanguardReaction = evaluateAndroidIdeoligionReaction('iron_vanguard', 'Sera');
    check(
      archonReaction.stance === 'celebrated' &&
        archonReaction.colonyMoraleDelta > 0 &&
        vanguardReaction.stance === 'pragmatic',
      'Transhumanist and Martial creeds produce distinct calibrated Ideoligion reactions'
    );

    // Domain 3: Build all 3 Alien Transports
    for (const trId of ALIEN_TRANSPORT_IDS) {
      const trRes = constructAlienTransport(rndState, trId, {
        day: curDay + 2,
        materials: rndMats,
        builderName: 'Engineer Lin',
      });
      check(
        trRes.ok && rndState.builtTransports[trId] === 1,
        `Constructed Alien transport '${trId}' with real Zero-Point Cell, Phase Alloy, and Steel/Components`
      );
    }

    // Domain 4: Build all 6 Alien Entertainment & Civic Marvels
    for (const cvId of ALIEN_CIVIC_IDS) {
      const cvRes = constructAlienCivicMarvel(rndState, cvId, {
        day: curDay + 3,
        materials: rndMats,
        builderName: 'Architect Rowan',
      });
      check(
        cvRes.ok && rndState.builtCivics[cvId] === 1,
        `Constructed Alien civic marvel '${cvId}'`
      );
    }

    // =========================================================================
    // 6. Zero-Arbitrage Salvage Liquidation
    // =========================================================================
    const silverPreSell = rndMats.silver;
    const sellRes = sellAlienSalvageArtifact(rndState, 'zero_point_cell', 1, rndMats);
    check(
      sellRes.ok &&
        sellRes.silverEarned === ALIEN_SALVAGE_CATALOG.zero_point_cell.sellValue &&
        sellRes.silverEarned < ALIEN_SALVAGE_CATALOG.zero_point_cell.baseMarketValue &&
        rndMats.silver === silverPreSell + sellRes.silverEarned,
      'Selling Alien Salvage pays strict non-arbitrage Silver value'
    );
    const badSell = sellAlienSalvageArtifact(rndState, 'zero_point_cell', 9999, rndMats);
    check(!badSell.ok && badSell.silverEarned === 0, 'Cannot oversell Alien Salvage beyond vault stock');

    // =========================================================================
    // 7. Aggregate Colony Modifiers, 5000W Power, Hard Caps & Era Ascension
    // =========================================================================
    const freshMods = getAlienAscensionModifiers(createAlienTechAscensionState(1, 1), 'spacer');
    check(
      freshMods.civEra === 'spacer' &&
        freshMods.cleanPowerWatts === 0 &&
        freshMods.combatPowerBonusPct === 0,
      'Fresh colony stays in base era with zero Alien modifiers'
    );

    const mods = getAlienAscensionModifiers(rndState, 'spacer');
    check(mods.civEra === 'alien', 'Unlocked/built Alien colony ascends civilization era to alien');
    check(mods.cleanPowerWatts === 5000, 'Single Zero-Point Generator delivers exactly 5000W clean power');
    check(
      mods.raidSpeedBonusPct > 0 &&
        mods.caravanSpeedBonusPct > 0 &&
        mods.logisticsCapacityBonusPct > 0 &&
        mods.gravshipRangeBonusPct > 0,
      'Alien transports boost raid speed, caravan speed, logistics capacity, and gravship range'
    );
    check(
      mods.recreationBonusPct > 0 &&
        mods.colonyMoodBonus > 0 &&
        mods.socialHarmonyBonusPct > 0 &&
        mods.wallSelfHealPerDayPct > 0 &&
        mods.foodEfficiencyBonusPct > 0,
      'Alien civic marvels boost recreation, mood, social harmony, self-healing walls, and food efficiency'
    );
    check(
      mods.androidWorkEfficiencyBonusPct === 28 && mods.androidCombatEfficiencyBonusPct === 28,
      'Modifiers report +28% Xeno-Android work and combat efficiency'
    );

    // Hard cap verification under extreme stacking
    rndState.builtCivics.zero_point_generator = 10;
    rndState.builtTransports.phase_gate_teleporter = 10;
    rndState.craftedEquipment.singularity_arc_cannon = 10;
    const cappedMods = getAlienAscensionModifiers(rndState, 'spacer');
    check(
      cappedMods.cleanPowerWatts === ALIEN_MODIFIER_CAPS.cleanPowerWatts &&
        cappedMods.raidSpeedBonusPct <= ALIEN_MODIFIER_CAPS.raidSpeedBonusPct &&
        cappedMods.combatPowerBonusPct <= ALIEN_MODIFIER_CAPS.combatPowerBonusPct &&
        cappedMods.colonyMoodBonus <= ALIEN_MODIFIER_CAPS.colonyMoodBonus,
      'All aggregate Alien modifiers obey strict hard caps even under extreme stacking'
    );
    rndState.builtCivics.zero_point_generator = 1;
    rndState.builtTransports.phase_gate_teleporter = 1;
    rndState.craftedEquipment.singularity_arc_cannon = 1;

    // =========================================================================
    // 8. Plain-English Chronicle & AI Mind Digests (0 snake_case Leaks)
    // =========================================================================
    const chronicleDigest = formatAlienAscensionChronicleDigest(rndState, 8);
    const aiMindDigest = buildAlienAscensionAiMindDigest(rndState);
    check(
      chronicleDigest.length > 40 && !/[a-z]+_[a-z]+/i.test(chronicleDigest),
      'Chronicle digest is plain English with 0 raw snake_case leaks'
    );
    check(
      aiMindDigest.includes('Alien Ascension') &&
        aiMindDigest.includes('5000W') &&
        !/[a-z]+_[a-z]+/i.test(aiMindDigest),
      'AI Mind digest summarizes Alien Ascension cleanly with 0 raw snake_case leaks'
    );

    // =========================================================================
    // 9. Compact Lossless Serialization (< 2.5 KB JSON) & Round-Trip Parity
    // =========================================================================
    // Add provenance records too so serialization tests worst-case full endgame state
    for (let i = 0; i < 6; i += 1) {
      rollRaidAlienSalvageDiscovery(rndState, {
        raidDay: 50 + i,
        raidSucceeded: true,
        sourceFactionName: 'Iron Syndicate',
        rivalTechTier: 'ancient',
        raidIndex: 100 + i,
      });
    }

    const serialized = serializeAlienTechAscension(rndState);
    const saveBytes = getAlienTechAscensionSaveBytes(rndState);
    check(
      saveBytes < ALIEN_ASCENSION_MAX_SAVE_BYTES,
      `Full endgame Alien Tech Ascension save fits under 2.5 KB (${saveBytes} < ${ALIEN_ASCENSION_MAX_SAVE_BYTES} bytes)`
    );

    const restored = deserializeAlienTechAscension(serialized);
    const modsBefore = getAlienAscensionModifiers(rndState, 'spacer');
    const modsAfter = getAlienAscensionModifiers(restored, 'spacer');

    check(
      restored.seed === rndState.seed &&
        restored.day === rndState.day &&
        restored.unlockedTechs.length === rndState.unlockedTechs.length &&
        restored.androids.length === rndState.androids.length &&
        JSON.stringify(restored.salvage) === JSON.stringify(rndState.salvage) &&
        JSON.stringify(restored.craftedEquipment) === JSON.stringify(rndState.craftedEquipment) &&
        JSON.stringify(restored.builtTransports) === JSON.stringify(rndState.builtTransports) &&
        JSON.stringify(restored.builtCivics) === JSON.stringify(rndState.builtCivics),
      'Compact serialization round-trip is lossless across salvage, unlocks, equipment, androids, transports, and civics'
    );
    check(
      JSON.stringify(modsBefore) === JSON.stringify(modsAfter),
      'Aggregate colony modifiers match 100% after save/load round-trip'
    );

    const fallbackState = deserializeAlienTechAscension('{corrupt json');
    check(
      fallbackState.unlockedTechs.length === 0 && fallbackState.day === 1,
      'Corrupt JSON gracefully falls back to clean default state'
    );

    // =========================================================================
    // 10. Static Guard: 0 Math.random() anywhere in alienTechAscension.ts
    // =========================================================================
    const srcPath = path.resolve(
      process.cwd(),
      'src/game/systems/alienTechAscension.ts'
    );
    const srcText = await readFile(srcPath, 'utf8');
    check(
      !srcText.includes('Math.random'),
      'Source file src/game/systems/alienTechAscension.ts contains zero Math.random references'
    );
  } finally {
    Math.random = originalMathRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `PASS: Wave 45 Alien Tech Ascension Core (${assertions} assertions passed)`
    : `FAIL: Wave 45 Alien Tech Ascension Core (${failures.length} failed out of ${assertions}):\n${failures.join('\n')}`;

  return { passed, assertions, summary };
}

// CLI Runner
const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('wave45AlienTechAscension.test.ts');

if (isDirectRun) {
  runWave45AlienTechAscensionTests().then((res) => {
    console.log(res.summary);
    if (!res.passed) {
      process.exitCode = 1;
    }
  });
}
