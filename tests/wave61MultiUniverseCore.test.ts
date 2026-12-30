import fs from 'node:fs';
import path from 'node:path';
import {
  ALIEN_CIVILIZATION_CATALOG,
  ALIEN_CIVILIZATION_IDS,
  ALIEN_DIPLOMACY_COSTS,
  ALIEN_TREATY_IDS,
  ALIEN_TREATY_LABELS,
  APEX_THREAT_CATALOG,
  APEX_THREAT_IDS,
  DYSON_BEAMED_POWER_WATTS,
  INTERSTELLAR_BUY_FLOOR_MULT,
  INTERSTELLAR_COMMODITY_CATALOG,
  INTERSTELLAR_COMMODITY_IDS,
  INTERSTELLAR_SELL_CEILING_MULT,
  KNOWN_CARRYOVER_BLUEPRINT_IDS,
  MULTIVERSE_RESOURCE_KEYS,
  MULTIVERSE_RESOURCE_LABELS,
  MULTI_UNIVERSE_MAX_SAVE_BYTES,
  ORBITAL_MEGASTRUCTURE_CATALOG,
  ORBITAL_MEGASTRUCTURE_IDS,
  PARALLEL_UNIVERSE_CATALOG,
  PARALLEL_UNIVERSE_IDS,
  QUANTUM_RELAY_GLOBAL_MAX_SILVER,
  QUANTUM_RELAY_TRIBUTE_INTERVAL_DAYS,
  SECTOR_FEDERATION_TRIBUTE_INTERVAL_DAYS,
  STAR_SECTOR_CATALOG,
  STAR_SECTOR_IDS,
  commissionOrbitalMegastructure,
  computeQuantumRelayTributeForArchive,
  conductAlienDiplomacy,
  countControlledSectors,
  countOperationalMegastructures,
  counterApexMultiverseThreat,
  createMultiUniverseState,
  createMultiverseSupplyPool,
  deserializeMultiUniverseFromSave,
  evaluateUniverseJumpReadiness,
  executeInterstellarTrade,
  executeUniverseJump,
  formatBlueprintPlainLabel,
  getEffectiveSectorSurveyCost,
  getInterSectorFuelDiscountPct,
  getInterstellarCommodityPrices,
  getMultiUniverseDigest,
  getMultiUniverseSaveBytes,
  getTotalBeamedPowerWatts,
  repairOrbitalMegastructure,
  respondToGalacticFleetRaid,
  serializeMultiUniverseForSave,
  stepMultiUniverseDaily,
  surveyStarSector,
  triggerApexMultiverseThreat,
  type AlienCivilizationId,
  type GalacticFleetReadiness,
  type MultiUniverseState,
  type MultiverseSupplyPool,
  type OrbitalMegastructureId,
  type StarSectorId,
} from '../src/game/systems/multiUniverseExpansion';

const SNAKE_CASE_REGEX = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

function makeRichSupplies(): MultiverseSupplyPool {
  return createMultiverseSupplyPool({
    steel: 45000,
    silver: 120000,
    component: 2500,
    chemfuel: 18000,
    zero_point_fuel: 4000,
    xeno_core: 120,
    meal: 6000,
  });
}

function poolSnapshot(pool: Readonly<MultiverseSupplyPool>): string {
  return JSON.stringify(MULTIVERSE_RESOURCE_KEYS.map((k) => [k, Math.floor(pool[k] ?? 0)]));
}

function assertNoSnakeCase(
  strings: readonly (string | null | undefined)[],
  check: (cond: boolean, label: string) => void,
  contextLabel: string
): void {
  const offenders: string[] = [];
  for (const s of strings) {
    if (typeof s === 'string' && SNAKE_CASE_REGEX.test(s)) {
      offenders.push(s);
    }
  }
  check(
    offenders.length === 0,
    `${contextLabel} contains zero raw snake_case leaks${offenders.length ? ` (found: "${offenders[0]}")` : ''}`
  );
}

function advanceDays(
  state: MultiUniverseState,
  days: number,
  supplies?: MultiverseSupplyPool
): void {
  stepMultiUniverseDaily(state, {
    day: state.day + days,
    supplies,
  });
}

function prepareUniverseForJump(
  state: MultiUniverseState,
  supplies: MultiverseSupplyPool,
  buildStationAndDyson: boolean
): void {
  const fleet: GalacticFleetReadiness = {
    hasModularStarship: true,
    hasXenoDriveGravship: true,
    hyperRelayReady: true,
  };
  surveyStarSector(state, 'aurelia_core', supplies, fleet);
  commissionOrbitalMegastructure(state, 'aurelia_core', 'quantum_anchor', supplies);
  if (buildStationAndDyson) {
    commissionOrbitalMegastructure(state, 'aurelia_core', 'orbital_star_station', supplies);
    commissionOrbitalMegastructure(state, 'aurelia_core', 'dyson_collector', supplies);
    commissionOrbitalMegastructure(state, 'aurelia_core', 'hyper_relay', supplies);
  }
  advanceDays(state, 7, supplies);
}

export function runWave61MultiUniverseCoreTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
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
    throw new Error('Non-seeded RNG call detected during Wave 61 Multi-Universe Core tests!');
  };

  try {
    // =========================================================================
    // 1. Catalog Completeness: 5 Star-Sectors, 4 Megastructures, 5 Alien Civs,
    //    4 Parallel Universes, 2 Apex Threats & Plain-English Labels
    // =========================================================================
    check(STAR_SECTOR_IDS.length === 5, 'Exactly 5 Galactic Star-Sectors are defined');
    const expectedSectors: readonly StarSectorId[] = [
      'aurelia_core',
      'valkyrion_nebula',
      'chronos_void',
      'verdant_helix',
      'obsidian_singularity',
    ];
    for (const sid of expectedSectors) {
      const spec = STAR_SECTOR_CATALOG[sid];
      check(
        Boolean(spec) &&
          spec.distanceLy > 0 &&
          spec.stellarClass.length > 4 &&
          spec.hazard.level >= 1 &&
          spec.hazard.level <= 5,
        `Star-Sector ${sid} has complete coordinates, stellar class, distance, and hazard profile`
      );
    }

    const coordSet = new Set(
      STAR_SECTOR_IDS.map((id) => {
        const c = STAR_SECTOR_CATALOG[id].coordinates;
        return `${c.x},${c.y},${c.z}`;
      })
    );
    check(coordSet.size === 5, 'All 5 Star-Sectors have distinct 3D cosmic coordinates');

    check(
      ORBITAL_MEGASTRUCTURE_IDS.length === 4 &&
        ORBITAL_MEGASTRUCTURE_IDS.includes('orbital_star_station') &&
        ORBITAL_MEGASTRUCTURE_IDS.includes('dyson_collector') &&
        ORBITAL_MEGASTRUCTURE_IDS.includes('hyper_relay') &&
        ORBITAL_MEGASTRUCTURE_IDS.includes('quantum_anchor'),
      'All 4 Orbital Megastructures are defined with exact required IDs'
    );
    check(
      ORBITAL_MEGASTRUCTURE_CATALOG.dyson_collector.beamedPowerWatts === 2500 &&
        ORBITAL_MEGASTRUCTURE_CATALOG.dyson_collector.dailyZeroPointSynthesis > 0 &&
        ORBITAL_MEGASTRUCTURE_CATALOG.quantum_anchor.stabilizesDimensionalRift === true,
      'Dyson Collector (+2,500W + Zero-Point synthesis) and Quantum Anchor rift stabilization specs match design'
    );

    check(ALIEN_CIVILIZATION_IDS.length === 5, 'Exactly 5 autonomous Alien Star-Civilizations are defined');
    const expectedCivs: readonly AlienCivilizationId[] = [
      'luminari_archons',
      'krag_vex_swarm',
      'aether_synthetics',
      'solari_guild',
      'void_nomads',
    ];
    for (const cid of expectedCivs) {
      const spec = ALIEN_CIVILIZATION_CATALOG[cid];
      check(
        Boolean(spec) &&
          spec.initialRelation >= -100 &&
          spec.initialRelation <= 100 &&
          spec.initialExpansionPower >= 20 &&
          spec.initialExpansionPower <= 100 &&
          spec.ethosName.length > 4,
        `Alien Civilization ${cid} has valid relation, expansion power, and ethos`
      );
    }

    check(
      ALIEN_TREATY_IDS.length === 4 &&
        ALIEN_TREATY_IDS.includes('trade_pact') &&
        ALIEN_TREATY_IDS.includes('research_accord') &&
        ALIEN_TREATY_IDS.includes('defense_coalition') &&
        ALIEN_TREATY_IDS.includes('hostile_war'),
      'All 4 diplomatic treaty types (trade_pact, research_accord, defense_coalition, hostile_war) are defined'
    );

    check(
      PARALLEL_UNIVERSE_IDS.length === 4 &&
        PARALLEL_UNIVERSE_IDS[0] === 'prime_frontier' &&
        PARALLEL_UNIVERSE_IDS[1] === 'aetherium_realm' &&
        PARALLEL_UNIVERSE_IDS[2] === 'chronos_echo' &&
        PARALLEL_UNIVERSE_IDS[3] === 'void_singularity',
      'All 4 Playable Parallel Universes are ordered #1 -> #2 -> #3 -> #4'
    );

    check(
      PARALLEL_UNIVERSE_CATALOG.aetherium_realm.laws.zeroPointYieldMult === 1.25 &&
        PARALLEL_UNIVERSE_CATALOG.aetherium_realm.laws.psyResonanceMult === 1.25 &&
        PARALLEL_UNIVERSE_CATALOG.chronos_echo.laws.relicDecodingMult === 1.3 &&
        PARALLEL_UNIVERSE_CATALOG.void_singularity.laws.ascensionPathAvailable === true,
      'Parallel Universe Laws of Physics match Aetherium (+25% ZP/Psy), Chronos-Echo (+30% Relic), Void-Singularity (Ascension)'
    );

    check(
      APEX_THREAT_IDS.length === 2 &&
        APEX_THREAT_IDS.includes('rogue_ai_singularity') &&
        APEX_THREAT_IDS.includes('void_leviathan_incursion') &&
        APEX_THREAT_CATALOG.rogue_ai_singularity.countdownDays >= 4 &&
        APEX_THREAT_CATALOG.void_leviathan_incursion.countdownDays >= 5,
      'Both Apex Multiverse Threats (Rogue AI Singularity & Void Leviathan Incursion) have multi-day countdowns'
    );

    // =========================================================================
    // 2. Tier 2 Star-Sector Prerequisites, Exact Costs & Hyper-Relay Scaling
    // =========================================================================
    const s1 = createMultiUniverseState(6101, 10, 'House Solis');
    const pool1 = makeRichSupplies();
    const snapBeforeFail = poolSnapshot(pool1);

    const noShipRes = surveyStarSector(s1, 'aurelia_core', pool1, {
      hasModularStarship: false,
      hasXenoDriveGravship: false,
      hyperRelayReady: true,
    });
    check(
      !noShipRes.ok &&
        noShipRes.code === 'missing_prerequisites' &&
        noShipRes.missingPrerequisites.length >= 1 &&
        poolSnapshot(pool1) === snapBeforeFail,
      'Surveying a Star-Sector without Starship/Gravship fails cleanly with 0 supply deduction'
    );

    const noRelayReadyRes = surveyStarSector(s1, 'aurelia_core', pool1, {
      hasModularStarship: true,
      hasXenoDriveGravship: false,
      hyperRelayReady: false,
    });
    check(
      !noRelayReadyRes.ok &&
        noRelayReadyRes.code === 'missing_prerequisites' &&
        poolSnapshot(pool1) === snapBeforeFail,
      'Surveying a Star-Sector without Hyper-Relay readiness fails cleanly with 0 supply deduction'
    );

    const poorPool = createMultiverseSupplyPool({ chemfuel: 20, steel: 1000, silver: 5000, component: 50 });
    const poorSnap = poolSnapshot(poorPool);
    const shortRes = surveyStarSector(s1, 'aurelia_core', poorPool, {
      hasModularStarship: true,
      hasXenoDriveGravship: false,
      hyperRelayReady: true,
    });
    check(
      !shortRes.ok &&
        shortRes.code === 'insufficient_supplies' &&
        shortRes.shortfalls.some((sf) => sf.resource === 'chemfuel' && sf.missing === 45) &&
        poolSnapshot(poorPool) === poorSnap,
      'Insufficient supplies reject sector survey atomically with exact shortfall and 0 partial deduction'
    );

    // Valid Aurelia Core survey
    const beforeSteel = pool1.steel;
    const beforeFuel = pool1.chemfuel;
    const beforeComp = pool1.component;
    const beforeSilver = pool1.silver;
    const aureliaRes = surveyStarSector(s1, 'aurelia_core', pool1, {
      hasModularStarship: true,
      hasXenoDriveGravship: false,
      hyperRelayReady: true,
    });
    check(
      aureliaRes.ok &&
        aureliaRes.code === 'surveyed' &&
        s1.sectors.aurelia_core.status === 'controlled' &&
        countControlledSectors(s1) === 1,
      'Aurelia Core surveys cleanly once Modular Starship + Hyper-Relay readiness + supplies are met'
    );
    check(
      pool1.steel === beforeSteel - 90 &&
        pool1.chemfuel === beforeFuel - 65 &&
        pool1.component === beforeComp - 4 &&
        pool1.silver === beforeSilver - 220,
      'Aurelia Core survey deducts exact Chemfuel, Steel, Components, and Silver costs'
    );

    // Deep sectors remain locked until orbital Hyper-Relay is built
    const earlyValk = surveyStarSector(s1, 'valkyrion_nebula', pool1, {
      hasModularStarship: true,
      hasXenoDriveGravship: true,
      hyperRelayReady: true,
    });
    check(
      !earlyValk.ok && earlyValk.code === 'missing_prerequisites',
      'Valkyrion Nebula stays locked until an orbital Hyper-Relay is completed in a controlled sector'
    );

    // =========================================================================
    // 3. All 4 Orbital Megastructures: Costs, Multi-Day Construction & Effects
    // =========================================================================
    const unctrlComm = commissionOrbitalMegastructure(s1, 'valkyrion_nebula', 'orbital_star_station', pool1);
    check(
      !unctrlComm.ok && unctrlComm.code === 'sector_not_controlled',
      'Cannot commission Orbital Megastructure in an unsurveyed Star-Sector'
    );

    const lowBuildPool = createMultiverseSupplyPool({ steel: 100, silver: 100 });
    const lowBuildSnap = poolSnapshot(lowBuildPool);
    const lowBuildRes = commissionOrbitalMegastructure(s1, 'aurelia_core', 'dyson_collector', lowBuildPool);
    check(
      !lowBuildRes.ok &&
        lowBuildRes.code === 'insufficient_supplies' &&
        lowBuildRes.shortfalls.length >= 3 &&
        poolSnapshot(lowBuildPool) === lowBuildSnap,
      'Dyson Collector commission rejects atomically with 0 deduction when multi-resource cost is unmet'
    );

    // Commission all 4 megastructures in Aurelia Core and verify exact resource deductions
    const preMegaPool = { ...pool1 };
    const cStation = commissionOrbitalMegastructure(s1, 'aurelia_core', 'orbital_star_station', pool1);
    const cDyson = commissionOrbitalMegastructure(s1, 'aurelia_core', 'dyson_collector', pool1);
    const cRelay = commissionOrbitalMegastructure(s1, 'aurelia_core', 'hyper_relay', pool1);
    const cAnchor = commissionOrbitalMegastructure(s1, 'aurelia_core', 'quantum_anchor', pool1);

    check(
      cStation.ok && cDyson.ok && cRelay.ok && cAnchor.ok,
      'All 4 Orbital Megastructures commission cleanly in a controlled Star-Sector'
    );

    const expectedSteelSpent =
      ORBITAL_MEGASTRUCTURE_CATALOG.orbital_star_station.buildCost.steel! +
      ORBITAL_MEGASTRUCTURE_CATALOG.dyson_collector.buildCost.steel! +
      ORBITAL_MEGASTRUCTURE_CATALOG.hyper_relay.buildCost.steel! +
      ORBITAL_MEGASTRUCTURE_CATALOG.quantum_anchor.buildCost.steel!;
    const expectedXenoSpent =
      (ORBITAL_MEGASTRUCTURE_CATALOG.dyson_collector.buildCost.xeno_core ?? 0) +
      (ORBITAL_MEGASTRUCTURE_CATALOG.quantum_anchor.buildCost.xeno_core ?? 0);
    check(
      pool1.steel === preMegaPool.steel - expectedSteelSpent &&
        pool1.xeno_core === preMegaPool.xeno_core - expectedXenoSpent,
      'Commissioning all 4 Orbital Megastructures deducts exact combined Steel and Xeno-Core costs'
    );

    // Duplicate commission while under construction is rejected
    const dupRes = commissionOrbitalMegastructure(s1, 'aurelia_core', 'dyson_collector', pool1);
    check(
      !dupRes.ok && dupRes.code === 'already_built_or_active',
      'Duplicate megastructure commission in the same sector is rejected'
    );

    // Multi-day construction progression: Day +3 -> none complete yet (buildDays are 4, 5, 6, 7)
    stepMultiUniverseDaily(s1, { day: s1.day + 3, supplies: pool1 });
    check(
      s1.sectors.aurelia_core.megastructures.orbital_star_station.status === 'under_construction' &&
        s1.sectors.aurelia_core.megastructures.orbital_star_station.daysRemaining === 1 &&
        getTotalBeamedPowerWatts(s1).effectiveBeamedPowerWatts === 0,
      'Megastructures enforce real multi-day construction (still building at Day +3, 0W beamed power)'
    );

    // Day +4 -> Orbital Star-Station completes
    const d4 = stepMultiUniverseDaily(s1, { day: s1.day + 1, supplies: pool1 });
    check(
      d4.completedMegastructures.some((m) => m.megastructureId === 'orbital_star_station') &&
        s1.sectors.aurelia_core.megastructures.orbital_star_station.status === 'operational' &&
        s1.sectors.aurelia_core.megastructures.hyper_relay.status === 'under_construction',
      'Orbital Star-Station completes on exact Day 4 while 5-day Hyper-Relay remains under construction'
    );

    // Day +5 -> Hyper-Relay completes (-20% inter-sector travel fuel discount)
    const d5 = stepMultiUniverseDaily(s1, { day: s1.day + 1, supplies: pool1 });
    check(
      d5.completedMegastructures.some((m) => m.megastructureId === 'hyper_relay') &&
        getInterSectorFuelDiscountPct(s1) === 20,
      'Hyper-Relay completes on exact Day 5 and grants -20% inter-sector travel fuel discount'
    );

    const valkCostWith1Relay = getEffectiveSectorSurveyCost(s1, 'valkyrion_nebula');
    check(
      valkCostWith1Relay.chemfuel === Math.ceil(120 * 0.8) &&
        valkCostWith1Relay.zero_point_fuel === Math.ceil(18 * 0.8),
      'Operational Hyper-Relay accurately discounts Chemfuel and Zero-Point Fuel for inter-sector surveys'
    );

    // Day +6 -> Dyson Collector completes (+2,500W beamed power & Zero-Point fuel synthesis)
    const zpBeforeDyson = pool1.zero_point_fuel;
    const d6 = stepMultiUniverseDaily(s1, { day: s1.day + 1, supplies: pool1 });
    check(
      d6.completedMegastructures.some((m) => m.megastructureId === 'dyson_collector') &&
        getTotalBeamedPowerWatts(s1).baseBeamedPowerWatts === DYSON_BEAMED_POWER_WATTS &&
        d6.beamedPowerWatts === 2500 &&
        (d6.synthesizedResources.zero_point_fuel ?? 0) === 3 &&
        pool1.zero_point_fuel >= zpBeforeDyson + 3,
      'Dyson Collector completes on exact Day 6, beaming +2,500W power and synthesizing Zero-Point Fuel'
    );

    // Day +7 -> Quantum Anchor completes
    const d7 = stepMultiUniverseDaily(s1, { day: s1.day + 1, supplies: pool1 });
    check(
      d7.completedMegastructures.some((m) => m.megastructureId === 'quantum_anchor') &&
        countOperationalMegastructures(s1, 'quantum_anchor') === 1,
      'Quantum Anchor completes on exact Day 7 and activates Dimensional Rift capability'
    );

    // Advance Sector Federation Tribute cycle (4 days after Hyper-Relay online)
    let sawFedTribute = false;
    for (let i = 0; i < SECTOR_FEDERATION_TRIBUTE_INTERVAL_DAYS + 1; i += 1) {
      const step = stepMultiUniverseDaily(s1, { day: s1.day + 1, supplies: pool1 });
      if ((step.federationTributeResources.silver ?? 0) > 0 && step.relicIntelGained > 0) {
        sawFedTribute = true;
        break;
      }
    }
    check(
      sawFedTribute && s1.sectors.aurelia_core.federationTributesDelivered >= 1,
      'Operational Hyper-Relay delivers bounded Sector Federation Tributes and Relic Intel on schedule'
    );

    // Unlock and survey remaining 4 Star-Sectors (Verdant Helix, Valkyrion Nebula, Chronos Void, Obsidian Singularity)
    const modOnlyFleet: GalacticFleetReadiness = {
      hasModularStarship: true,
      hasXenoDriveGravship: false,
      hyperRelayReady: true,
    };
    const xenoFleet: GalacticFleetReadiness = {
      hasModularStarship: true,
      hasXenoDriveGravship: true,
      hyperRelayReady: true,
    };

    const verdRes = surveyStarSector(s1, 'verdant_helix', pool1, modOnlyFleet);
    const valkRes = surveyStarSector(s1, 'valkyrion_nebula', pool1, modOnlyFleet);
    check(
      verdRes.ok && valkRes.ok && countControlledSectors(s1) === 3,
      'Verdant Helix and Valkyrion Nebula unlock after completing 1 orbital Hyper-Relay'
    );

    // Chronos Void rejects Modular Starship alone, requires Xeno-Drive Gravship
    const chronosBlocked = surveyStarSector(s1, 'chronos_void', pool1, modOnlyFleet);
    check(
      !chronosBlocked.ok && chronosBlocked.code === 'missing_prerequisites',
      'Chronos Void requires Xeno-Drive Gravship (Modular Starship alone is rejected)'
    );
    const chronosOk = surveyStarSector(s1, 'chronos_void', pool1, xenoFleet);
    check(chronosOk.ok, 'Chronos Void surveys cleanly with Xeno-Drive Gravship + Hyper-Relay + controlled sectors');

    // Legitimately counter Krag-Vex Swarm hostility via paid armistice / raid defense & paid repair (zero enemy nerfs)
    if (s1.civilizations.krag_vex_swarm.treaties.includes('hostile_war')) {
      conductAlienDiplomacy(
        s1,
        { civilizationId: 'krag_vex_swarm', action: 'sue_for_armistice' },
        pool1
      );
    } else {
      conductAlienDiplomacy(
        s1,
        { civilizationId: 'krag_vex_swarm', action: 'dispatch_envoy' },
        pool1
      );
    }
    const healRelaysWithRealSupplies = () => {
      for (const raid of [...s1.activeFleetRaids]) {
        respondToGalacticFleetRaid(s1, raid.id, 'scramble_defense_fleet', pool1);
      }
      for (const sid of STAR_SECTOR_IDS) {
        if (s1.sectors[sid].megastructures.hyper_relay.status === 'damaged') {
          repairOrbitalMegastructure(s1, sid, 'hyper_relay', pool1);
        }
      }
    };
    healRelaysWithRealSupplies();

    // Obsidian Singularity requires 2 operational Hyper-Relays
    const obsBlocked = surveyStarSector(s1, 'obsidian_singularity', pool1, xenoFleet);
    check(
      !obsBlocked.ok && obsBlocked.code === 'missing_prerequisites',
      'Obsidian Singularity requires 2 operational Hyper-Relays before charting'
    );
    commissionOrbitalMegastructure(s1, 'verdant_helix', 'hyper_relay', pool1);
    advanceDays(s1, 5, pool1);
    healRelaysWithRealSupplies();
    check(
      getInterSectorFuelDiscountPct(s1) === 40,
      '2 operational Hyper-Relays raise inter-sector fuel discount to -40%'
    );
    const obsOk = surveyStarSector(s1, 'obsidian_singularity', pool1, xenoFleet);
    check(
      obsOk.ok && countControlledSectors(s1) === 5,
      'All 5 Galactic Star-Sectors can be legitimately unlocked and controlled'
    );

    // 3rd Hyper-Relay caps discount cleanly at -50%
    commissionOrbitalMegastructure(s1, 'valkyrion_nebula', 'hyper_relay', pool1);
    advanceDays(s1, 5, pool1);
    healRelaysWithRealSupplies();
    check(
      getInterSectorFuelDiscountPct(s1) === 50,
      '3 operational Hyper-Relays cap inter-sector travel fuel reduction cleanly at -50%'
    );

    // =========================================================================
    // 4. All 5 Alien Civilizations: Diplomacy, Treaties, War & Armistice
    // =========================================================================
    const dipState = createMultiUniverseState(6102, 15, 'House Aurelia');
    const dipPool = makeRichSupplies();
    surveyStarSector(dipState, 'aurelia_core', dipPool, xenoFleet);

    // Paid Diplomatic Envoy raises relation & enforces cooldown
    const preEnvoySilver = dipPool.silver;
    const preRel = dipState.civilizations.luminari_archons.relation;
    const envoy1 = conductAlienDiplomacy(
      dipState,
      { civilizationId: 'luminari_archons', action: 'dispatch_envoy' },
      dipPool
    );
    check(
      envoy1.ok &&
        dipState.civilizations.luminari_archons.relation ===
          preRel + ALIEN_CIVILIZATION_CATALOG.luminari_archons.envoyRelationGain &&
        dipPool.silver === preEnvoySilver - (ALIEN_DIPLOMACY_COSTS.dispatch_envoy.silver ?? 0),
      'Paid Diplomatic Envoy deducts real cost and increases Luminari Archons relation'
    );

    const envoySpam = conductAlienDiplomacy(
      dipState,
      { civilizationId: 'luminari_archons', action: 'dispatch_envoy' },
      dipPool
    );
    check(
      !envoySpam.ok && envoySpam.code === 'envoy_cooldown',
      'Diplomatic Envoy enforces multi-day cooldown to prevent same-day spam'
    );

    // Trade Pact, Research Accord, Defense Coalition progression on Luminari Archons
    const tpOk = conductAlienDiplomacy(
      dipState,
      { civilizationId: 'luminari_archons', action: 'propose_trade_pact' },
      dipPool
    );
    check(
      tpOk.ok && dipState.civilizations.luminari_archons.treaties.includes('trade_pact'),
      'Trade Pact ratified with Luminari Archons once relation >= 15'
    );

    const raOk = conductAlienDiplomacy(
      dipState,
      { civilizationId: 'luminari_archons', action: 'propose_research_accord' },
      dipPool
    );
    check(
      raOk.ok && dipState.civilizations.luminari_archons.treaties.includes('research_accord'),
      'Research Accord ratified with Luminari Archons once relation >= 30'
    );

    // Step 1 day -> verify Research Accord generates bounded daily Xeno-Research Points
    const rpStep = stepMultiUniverseDaily(dipState, { day: dipState.day + 1, supplies: dipPool });
    check(
      rpStep.researchPointsGained >= 8 && dipState.accumulatedResearchPoints >= 8,
      'Active Research Accord generates daily Xeno-Research Points'
    );

    // Defense Coalition requires relation >= 45
    const dcLow = conductAlienDiplomacy(
      dipState,
      { civilizationId: 'aether_synthetics', action: 'forge_defense_coalition' },
      dipPool
    );
    check(
      !dcLow.ok && dcLow.code === 'relation_too_low',
      'Defense Coalition is rejected when Alien Civilization relation is below +45'
    );

    // Luminari Archons relation is now >= 45 after Envoy + Trade Pact + Research Accord
    const dcOk = conductAlienDiplomacy(
      dipState,
      { civilizationId: 'luminari_archons', action: 'forge_defense_coalition' },
      dipPool
    );
    check(
      dcOk.ok && dipState.civilizations.luminari_archons.treaties.includes('defense_coalition'),
      'Defense Coalition ratified with Luminari Archons once relation >= 45'
    );

    // Hostile War revokes peaceful treaties, blocks trade & envoys, and can be ended via paid Armistice
    const warRes = conductAlienDiplomacy(
      dipState,
      { civilizationId: 'krag_vex_swarm', action: 'declare_hostile_war' },
      dipPool
    );
    check(
      warRes.ok &&
        dipState.civilizations.krag_vex_swarm.treaties.includes('hostile_war') &&
        dipState.civilizations.krag_vex_swarm.relation <= -70,
      'Hostile War declaration sets hostile_war treaty and plunges relation'
    );

    const tradeBlockedAtWar = executeInterstellarTrade(
      dipState,
      { civilizationId: 'krag_vex_swarm', commodityId: 'steel', direction: 'buy', quantity: 5 },
      dipPool
    );
    check(
      !tradeBlockedAtWar.ok && tradeBlockedAtWar.code === 'hostile_blockade',
      'Interstellar trade is strictly blocked with Alien Civilizations in Hostile War'
    );

    const envoyAtWar = conductAlienDiplomacy(
      dipState,
      { civilizationId: 'krag_vex_swarm', action: 'dispatch_envoy' },
      dipPool
    );
    check(
      !envoyAtWar.ok && envoyAtWar.code === 'at_war',
      'Standard Diplomatic Envoy is rejected during Hostile War (requires Armistice)'
    );

    const preArmSilver = dipPool.silver;
    const armRes = conductAlienDiplomacy(
      dipState,
      { civilizationId: 'krag_vex_swarm', action: 'negotiate_armistice' },
      dipPool
    );
    check(
      armRes.ok &&
        !dipState.civilizations.krag_vex_swarm.treaties.includes('hostile_war') &&
        dipPool.silver === preArmSilver - (ALIEN_DIPLOMACY_COSTS.negotiate_armistice.silver ?? 0),
      'Paid Armistice ends Hostile War for real war reparations'
    );

    // =========================================================================
    // 5. Mathematical Zero-Arbitrage Interstellar Trade Proof (Intra & Cross-Civ)
    // =========================================================================
    const arbState = createMultiUniverseState(6104, 20, 'House Ledger');
    const arbPool = makeRichSupplies();

    // Trade before surveying any sector fails cleanly
    const noLaneTrade = executeInterstellarTrade(
      arbState,
      { civilizationId: 'solari_guild', commodityId: 'steel', direction: 'buy', quantity: 10 },
      arbPool
    );
    check(
      !noLaneTrade.ok && noLaneTrade.code === 'no_starlane_access',
      'Interstellar trade requires controlling at least 1 Galactic Star-Sector'
    );

    surveyStarSector(arbState, 'aurelia_core', arbPool, xenoFleet);

    // Exhaustive sweep across ALL 5 civs x ALL 6 commodities x extreme relations/treaties/stations/saturation
    let intraViolations = 0;
    let crossCivViolations = 0;
    const testRelations = [-49, 0, 50, 100];
    const testPacts = [false, true];
    const testSats = [0, 50, 200];

    for (const rel of testRelations) {
      for (const pact of testPacts) {
        for (const sat of testSats) {
          for (const cid of ALIEN_CIVILIZATION_IDS) {
            arbState.civilizations[cid].relation = rel;
            arbState.civilizations[cid].treaties = pact ? ['trade_pact'] : [];
            for (const com of INTERSTELLAR_COMMODITY_IDS) {
              arbState.civilizations[cid].marketSaturation[com] = sat;
            }
          }
          for (const com of INTERSTELLAR_COMMODITY_IDS) {
            let minBuyAcrossCivs = Number.POSITIVE_INFINITY;
            let maxSellAcrossCivs = 0;
            for (const cid of ALIEN_CIVILIZATION_IDS) {
              const q = getInterstellarCommodityPrices(arbState, cid, com);
              const expectedMinBuy = Math.ceil(
                INTERSTELLAR_COMMODITY_CATALOG[com].baseValue * INTERSTELLAR_BUY_FLOOR_MULT
              );
              const expectedMaxSell = Math.floor(
                INTERSTELLAR_COMMODITY_CATALOG[com].baseValue * INTERSTELLAR_SELL_CEILING_MULT
              );
              if (q.buyPrice <= q.sellPrice || q.buyPrice < expectedMinBuy || q.sellPrice > expectedMaxSell) {
                intraViolations += 1;
              }
              if (q.buyPrice < minBuyAcrossCivs) minBuyAcrossCivs = q.buyPrice;
              if (q.sellPrice > maxSellAcrossCivs) maxSellAcrossCivs = q.sellPrice;
            }
            if (minBuyAcrossCivs <= maxSellAcrossCivs) {
              crossCivViolations += 1;
            }
          }
        }
      }
    }
    check(
      intraViolations === 0,
      'Mathematical Zero-Arbitrage Proof (Intra-Civ): buyPrice > sellPrice strictly across ALL 5 civs x 6 commodities x all diplomatic/saturation states'
    );
    check(
      crossCivViolations === 0,
      'Mathematical Zero-Arbitrage Proof (Cross-Civ): min(buyPrice across all civs) > max(sellPrice across all civs) for EVERY commodity'
    );

    // Live round-trip cross-civ buy-cheapest + sell-highest loses Silver
    for (const cid of ALIEN_CIVILIZATION_IDS) {
      arbState.civilizations[cid].relation = 80;
      arbState.civilizations[cid].treaties = ['trade_pact'];
      arbState.civilizations[cid].marketSaturation.component = 0;
    }
    const silverBeforeLoop = arbPool.silver;
    const compBeforeLoop = arbPool.component;
    const buyFromAether = executeInterstellarTrade(
      arbState,
      { civilizationId: 'aether_synthetics', commodityId: 'component', direction: 'buy', quantity: 10 },
      arbPool
    );
    const sellToLuminari = executeInterstellarTrade(
      arbState,
      { civilizationId: 'luminari_archons', commodityId: 'component', direction: 'sell', quantity: 10 },
      arbPool
    );
    check(
      buyFromAether.ok &&
        sellToLuminari.ok &&
        arbPool.component === compBeforeLoop &&
        arbPool.silver < silverBeforeLoop,
      `Live cross-civilization round-trip trade strictly loses Silver (${silverBeforeLoop} -> ${arbPool.silver}, zero arbitrage)`
    );

    // Bulk selling builds market saturation and reduces subsequent sell quote
    arbState.civilizations.solari_guild.marketSaturation.steel = 0;
    const quoteBeforeDump = getInterstellarCommodityPrices(arbState, 'solari_guild', 'steel').sellPrice;
    executeInterstellarTrade(
      arbState,
      { civilizationId: 'solari_guild', commodityId: 'steel', direction: 'sell', quantity: 120 },
      arbPool
    );
    const quoteAfterDump = getInterstellarCommodityPrices(arbState, 'solari_guild', 'steel').sellPrice;
    check(
      quoteAfterDump < quoteBeforeDump,
      `Bulk selling triggers market saturation and reduces sell quote (${quoteBeforeDump} -> ${quoteAfterDump} Silver)`
    );

    // Daily ticks gradually recover market saturation
    const satAfterDump = arbState.civilizations.solari_guild.marketSaturation.steel;
    stepMultiUniverseDaily(arbState, { day: arbState.day + 2, supplies: arbPool });
    check(
      arbState.civilizations.solari_guild.marketSaturation.steel < satAfterDump,
      'Market saturation decays gradually over subsequent days'
    );

    // =========================================================================
    // 6. Galactic Fleet Raids / Crusades (ZERO Enemy Nerfs + Paid Defense/Repair)
    // =========================================================================
    const raidState = createMultiUniverseState(6108, 25, 'House Bastion');
    const raidPool = makeRichSupplies();
    surveyStarSector(raidState, 'aurelia_core', raidPool, xenoFleet);
    commissionOrbitalMegastructure(raidState, 'aurelia_core', 'orbital_star_station', raidPool);
    advanceDays(raidState, 4, raidPool);
    conductAlienDiplomacy(
      raidState,
      { civilizationId: 'krag_vex_swarm', action: 'declare_hostile_war' },
      raidPool
    );

    // Step days until a Galactic Fleet Raid spawns
    let spawnedRaidId: string | null = null;
    for (let i = 0; i < 25; i += 1) {
      const step = stepMultiUniverseDaily(raidState, { day: raidState.day + 1, supplies: raidPool });
      if (step.spawnedFleetRaids.length > 0) {
        spawnedRaidId = step.spawnedFleetRaids[0].id;
        break;
      }
    }
    check(
      spawnedRaidId !== null && raidState.activeFleetRaids.length >= 1,
      'Hostile Krag-Vex Swarm autonomously launches Galactic Fleet Raid against controlled Star-Sector'
    );

    const activeRaid = raidState.activeFleetRaids[0];
    check(
      activeRaid.fleetStrength >= 90 && activeRaid.impactDay > activeRaid.startedDay,
      `Galactic Fleet Raid has honest un-nerfed strength (${activeRaid.fleetStrength}) and multi-day countdown`
    );

    // Ignore raid until impactDay -> verify severe real consequences (integrity drop + damaged megastructure)
    const intBeforeBreach = raidState.sectors.aurelia_core.integrity;
    const daysToImpact = activeRaid.impactDay - raidState.day;
    const breachStep = stepMultiUniverseDaily(raidState, {
      day: raidState.day + daysToImpact,
      supplies: raidPool,
    });
    check(
      breachStep.resolvedRaidBreaches.length >= 1 &&
        raidState.sectors.aurelia_core.integrity < intBeforeBreach &&
        raidState.sectors.aurelia_core.megastructures.orbital_star_station.status === 'damaged',
      'Ignoring an un-nerfed Galactic Fleet Raid causes real sector integrity loss and damages Orbital Star-Station'
    );

    // Repair damaged Orbital Star-Station for real cost
    const preRepairSteel = raidPool.steel;
    const repRes = repairOrbitalMegastructure(raidState, 'aurelia_core', 'orbital_star_station', raidPool);
    check(
      repRes.ok &&
        raidState.sectors.aurelia_core.megastructures.orbital_star_station.status === 'operational' &&
        raidPool.steel === preRepairSteel - (ORBITAL_MEGASTRUCTURE_CATALOG.orbital_star_station.repairCost.steel ?? 0),
      'Damaged Orbital Star-Station is restored via paid orbital repairs'
    );

    // Spawn another raid & actively repel it with paid intercept fleet
    let secondRaidId: string | null = null;
    for (let i = 0; i < 25; i += 1) {
      const step = stepMultiUniverseDaily(raidState, { day: raidState.day + 1, supplies: raidPool });
      if (step.spawnedFleetRaids.length > 0) {
        secondRaidId = step.spawnedFleetRaids[0].id;
        break;
      }
    }
    check(secondRaidId !== null, 'Second Galactic Fleet Raid spawns deterministically under Hostile War');
    if (secondRaidId) {
      const interceptRes = respondToGalacticFleetRaid(raidState, secondRaidId, raidPool, 95);
      check(
        interceptRes.ok &&
          (interceptRes.code === 'repelled' || interceptRes.code === 'weakened') &&
          (interceptRes.costPaid.silver ?? 0) > 0,
        'Paid intercept fleet engages Galactic Fleet Raid cleanly with real supply cost'
      );
    }

    // =========================================================================
    // 7. Tier 3 Universe Jump Gate & Full #1 -> #2 -> #3 -> #4 Transition
    // =========================================================================
    const multiState = createMultiUniverseState(6110, 30, 'Solaris Dynasty');
    const multiPool = makeRichSupplies();

    // Gate check 1: nothing built -> blocked with exact checklist (missing Quantum Anchor + Phase-Gate)
    const gate0 = evaluateUniverseJumpReadiness(multiState, {
      hasActivePhaseGate: false,
      supplies: multiPool,
    });
    check(
      !gate0.ready &&
        !gate0.checks.quantumAnchorOperational &&
        !gate0.checks.phaseGateActive &&
        gate0.missingChecklist.length === 2,
      'Universe Jump readiness gate reports exact missing Quantum Anchor and Phase-Gate checklist items'
    );

    // Gate check 2: cannot skip #1 -> #3 directly
    const skipCheck = evaluateUniverseJumpReadiness(multiState, {
      targetUniverseId: 'chronos_echo',
      hasActivePhaseGate: true,
      supplies: multiPool,
    });
    check(
      !skipCheck.ready && !skipCheck.checks.sequentialTargetValid,
      'Universe Jump gate strictly enforces sequential #1 -> #2 -> #3 -> #4 progression (no skipping)'
    );

    // Build Aurelia Core + Station + Dyson Collector + Hyper-Relay + Quantum Anchor in Universe #1
    surveyStarSector(multiState, 'aurelia_core', multiPool, xenoFleet);
    commissionOrbitalMegastructure(multiState, 'aurelia_core', 'orbital_star_station', multiPool);
    commissionOrbitalMegastructure(multiState, 'aurelia_core', 'dyson_collector', multiPool);
    commissionOrbitalMegastructure(multiState, 'aurelia_core', 'hyper_relay', multiPool);
    commissionOrbitalMegastructure(multiState, 'aurelia_core', 'quantum_anchor', multiPool);

    // Still under construction (Day +5) -> Quantum Anchor NOT operational yet -> jump blocked!
    advanceDays(multiState, 5, multiPool);
    const midBuildGate = evaluateUniverseJumpReadiness(multiState, {
      hasActivePhaseGate: true,
      supplies: multiPool,
    });
    check(
      !midBuildGate.ready && !midBuildGate.checks.quantumAnchorOperational,
      'Under-construction Quantum Anchor does NOT unlock Universe Jump prematurely'
    );

    // Complete Quantum Anchor (Day +2 more = 7 days total)
    advanceDays(multiState, 2, multiPool);

    // Missing Phase-Gate still blocks jump with 0 supply deduction
    const snapNoGate = poolSnapshot(multiPool);
    const noGateJump = executeUniverseJump(multiState, {
      hasActivePhaseGate: false,
      supplies: multiPool,
    });
    check(
      !noGateJump.ok &&
        noGateJump.code === 'not_ready' &&
        poolSnapshot(multiPool) === snapNoGate,
      'executeUniverseJump aborts with 0 supply deduction if Phase-Gate is inactive'
    );

    // Insufficient fuel/component/silver still blocks jump atomically
    const brokeJumpPool = createMultiverseSupplyPool({ silver: 100, chemfuel: 20 });
    const brokeSnap = poolSnapshot(brokeJumpPool);
    const brokeJump = executeUniverseJump(multiState, {
      hasActivePhaseGate: true,
      supplies: brokeJumpPool,
    });
    check(
      !brokeJump.ok &&
        brokeJump.readiness.shortfalls.length === 4 &&
        poolSnapshot(brokeJumpPool) === brokeSnap,
      'executeUniverseJump enforces exact Chemfuel, Zero-Point Fuel, Components, and Silver costs atomically'
    );

    // Zero-freebie Quantum Relay Tribute proof when 0 stations & 0 Dyson Collectors built
    const emptyRelay = computeQuantumRelayTributeForArchive(0, 0);
    check(
      emptyRelay.silver === 0 &&
        emptyRelay.steel === 0 &&
        emptyRelay.component === 0 &&
        emptyRelay.zero_point_fuel === 0,
      'Zero-freebie proof: archived universe with 0 Orbital Stations & 0 Dyson Collectors sends strictly 0 Quantum Relay Tribute'
    );

    // Execute Jump #1 -> #2 (Prime Frontier -> Aetherium Realm)
    const preJump1Silver = multiPool.silver;
    const preJump1Fuel = multiPool.zero_point_fuel;
    const jump1 = executeUniverseJump(multiState, {
      hasActivePhaseGate: true,
      supplies: multiPool,
      colonyName: 'Prime Citadel',
      dynastyName: 'Solaris Dynasty',
      founderNames: ['Lina Vance', 'Bram Korr'],
      decodedAlienBlueprints: ['phase_gate_teleporter', 'xeno_drive_gravship', 'zero_point_generator'],
      knowledgeBookCount: 14,
    });
    check(
      jump1.ok &&
        jump1.newUniverseId === 'aetherium_realm' &&
        multiState.currentUniverseId === 'aetherium_realm' &&
        multiState.universeNumber === 2 &&
        multiState.totalUniverseJumps === 1 &&
        multiState.dynastyArchive.length === 1 &&
        multiPool.silver === preJump1Silver - 1200 &&
        multiPool.zero_point_fuel === preJump1Fuel - 40,
      'Universe #1 -> #2 jump (Prime Frontier -> Aetherium Realm) deducts exact cost and archives Universe #1'
    );
    check(
      multiState.sharedDynastyLineage.decodedBlueprints.length === 3 &&
        multiState.sharedDynastyLineage.knowledgeBookCount === 14 &&
        multiState.sharedDynastyLineage.founderNames.includes('Lina Vance') &&
        countControlledSectors(multiState) === 0,
      'Universe #2 preserves Cross-Universe Dynasty Lineage, Alien Blueprints & Knowledge Books while starting fresh Star-Sectors'
    );

    // Verify Quantum Relay Tribute arrives after 5 days in Universe #2 (scaled by U#1's Station + Dyson)
    let u2RelaySilver = 0;
    let u2RelayZp = 0;
    for (let i = 0; i < QUANTUM_RELAY_TRIBUTE_INTERVAL_DAYS; i += 1) {
      const s = stepMultiUniverseDaily(multiState, { day: multiState.day + 1, supplies: multiPool });
      u2RelaySilver += s.quantumRelayTributeResources.silver ?? 0;
      u2RelayZp += s.quantumRelayTributeResources.zero_point_fuel ?? 0;
    }
    check(
      u2RelaySilver === 35 &&
        u2RelayZp === 3 &&
        multiState.totalQuantumTributesDelivered === 1,
      `Cross-Universe Quantum Relay delivers bounded earned tribute from archived Universe #1 (${u2RelaySilver} Silver, ${u2RelayZp} Zero-Point Fuel)`
    );

    // Verify Universe #2 (Aetherium Realm) Laws of Physics: +25% Dyson beamed power (3125W) & Zero-Point synthesis
    prepareUniverseForJump(multiState, multiPool, true);
    const aetherPower = getTotalBeamedPowerWatts(multiState);
    check(
      aetherPower.baseBeamedPowerWatts === 2500 && aetherPower.effectiveBeamedPowerWatts === 3125,
      `Aetherium Realm +25% Zero-Point physics boosts Dyson Collector beamed relay to ${aetherPower.effectiveBeamedPowerWatts}W`
    );

    // Execute Jump #2 -> #3 (Aetherium Realm -> Chronos-Echo)
    const jump2 = executeUniverseJump(multiState, {
      hasActivePhaseGate: true,
      supplies: multiPool,
      colonyName: 'Aether Spire',
      founderNames: ['Dax Orin'],
      decodedAlienBlueprints: ['singularity_arc_cannon', 'adaptive_phase_exo_armor'],
      knowledgeBookCount: 22,
    });
    check(
      jump2.ok &&
        multiState.currentUniverseId === 'chronos_echo' &&
        multiState.universeNumber === 3 &&
        multiState.dynastyArchive.length === 2 &&
        multiState.sharedDynastyLineage.decodedBlueprints.length === 5 &&
        multiState.sharedDynastyLineage.knowledgeBookCount === 22 &&
        multiState.sharedDynastyLineage.founderNames.length === 3,
      'Universe #2 -> #3 jump (Chronos-Echo) archives Universe #2 and accumulates blueprints, founders & Knowledge Books'
    );

    // Verify Chronos-Echo +30% Relic/Xeno-Decoding yield on Federation Tribute
    prepareUniverseForJump(multiState, multiPool, true);
    let chronosRelicIntel = 0;
    for (let i = 0; i < SECTOR_FEDERATION_TRIBUTE_INTERVAL_DAYS + 1; i += 1) {
      const s = stepMultiUniverseDaily(multiState, { day: multiState.day + 1, supplies: multiPool });
      chronosRelicIntel += s.relicIntelGained;
    }
    check(
      chronosRelicIntel >= Math.round(STAR_SECTOR_CATALOG.aurelia_core.federationRelicIntel * 1.3),
      `Chronos-Echo +30% Relic/Xeno-Decoding physics boosts Federation Relic Intel (${chronosRelicIntel})`
    );

    // Execute Jump #3 -> #4 (Chronos-Echo -> Void-Singularity)
    const jump3 = executeUniverseJump(multiState, {
      hasActivePhaseGate: true,
      supplies: multiPool,
      colonyName: 'Chronos Archive',
      founderNames: ['Sera Nyx'],
      decodedAlienBlueprints: ['xeno_android_chassis'],
      knowledgeBookCount: 31,
    });
    check(
      jump3.ok &&
        multiState.currentUniverseId === 'void_singularity' &&
        multiState.universeNumber === 4 &&
        multiState.totalUniverseJumps === 3 &&
        multiState.dynastyArchive.length === 3 &&
        multiState.sharedDynastyLineage.decodedBlueprints.length === 6 &&
        multiState.sharedDynastyLineage.knowledgeBookCount === 31,
      'Universe #3 -> #4 jump reaches Void-Singularity with all 3 prior universes preserved in Multiverse Dynasty Archive'
    );

    // Cannot jump past Universe #4
    const pastFinalGate = evaluateUniverseJumpReadiness(multiState, {
      hasActivePhaseGate: true,
      supplies: multiPool,
    });
    check(
      !pastFinalGate.ready && pastFinalGate.targetUniverseId === null,
      'Universe #4 (Void-Singularity) cleanly marks the final Parallel Universe frontier'
    );

    // Quantum Relay Tribute from all 3 archived universes remains strictly bounded
    let u4RelaySilver = 0;
    for (let i = 0; i < QUANTUM_RELAY_TRIBUTE_INTERVAL_DAYS; i += 1) {
      const s = stepMultiUniverseDaily(multiState, { day: multiState.day + 1, supplies: multiPool });
      u4RelaySilver += s.quantumRelayTributeResources.silver ?? 0;
    }
    check(
      u4RelaySilver === 105 && u4RelaySilver <= QUANTUM_RELAY_GLOBAL_MAX_SILVER,
      `3 archived universes beam bounded earned Quantum Relay Tribute (${u4RelaySilver} Silver <= cap ${QUANTUM_RELAY_GLOBAL_MAX_SILVER})`
    );

    // =========================================================================
    // 8. Apex Multiverse Threats (Rogue AI Singularity & Void Leviathan) +
    //    Allied Call-to-Arms + Multiverse Ascension Victory Path
    // =========================================================================
    // Part A: Ignored Rogue AI Singularity inflicts severe un-nerfed catastrophe
    const apexIgnoreState = createMultiUniverseState(6120, 40, 'House Echo');
    const apexIgnorePool = makeRichSupplies();
    prepareUniverseForJump(apexIgnoreState, apexIgnorePool, true);
    const aetherRelBefore = apexIgnoreState.civilizations.aether_synthetics.relation;
    const rogueThreat = triggerApexMultiverseThreat(apexIgnoreState, 'rogue_ai_singularity');
    check(
      rogueThreat !== null &&
        rogueThreat.impactDay === apexIgnoreState.day + APEX_THREAT_CATALOG.rogue_ai_singularity.countdownDays &&
        rogueThreat.severityPower >= APEX_THREAT_CATALOG.rogue_ai_singularity.baseSeverityPower,
      'Rogue AI Singularity spawns with multi-day countdown and un-nerfed severity power'
    );

    const rogueCatStep = stepMultiUniverseDaily(apexIgnoreState, {
      day: rogueThreat!.impactDay,
      supplies: apexIgnorePool,
    });
    check(
      rogueCatStep.resolvedApexCatastrophes.length === 1 &&
        apexIgnoreState.sectors.aurelia_core.integrity < 80 &&
        apexIgnoreState.quantumRelayDisruptedDays === APEX_THREAT_CATALOG.rogue_ai_singularity.ignoredRelayDisruptionDays &&
        apexIgnoreState.civilizations.aether_synthetics.relation < aetherRelBefore,
      'Ignoring Rogue AI Singularity causes severe un-nerfed sector damage, megastructure damage, relay disruption, and diplomatic fallout'
    );

    // Part B: Void Leviathan Incursion in Universe #4 (Void-Singularity)
    // First test honest under-powered strike -> weakened, NOT free win!
    prepareUniverseForJump(multiState, multiPool, true);
    const leviathan = triggerApexMultiverseThreat(multiState, 'void_leviathan_incursion');
    check(
      leviathan !== null &&
        leviathan.severityPower > 300 &&
        leviathan.impactDay === multiState.day + APEX_THREAT_CATALOG.void_leviathan_incursion.countdownDays,
      `Void Leviathan Incursion in Void-Singularity scales honestly without nerfs (Power ${leviathan?.severityPower})`
    );

    // Under-powered counter strike with no allies cannot insta-delete full Void Leviathan
    const weakStrike = counterApexMultiverseThreat(multiState, leviathan!.id, multiPool, {
      colonyMilitaryPower: 40,
      callAlliedCivs: false,
    });
    check(
      weakStrike.ok &&
        weakStrike.code === 'weakened' &&
        !weakStrike.ascensionUnlocked &&
        multiState.activeApexThreats.length === 1,
      'Under-powered counter-strike weakens but cannot magically one-shot un-nerfed Void Leviathan'
    );

    // Now expand orbital defense network + rally Alien Civilization Defense Coalitions!
    surveyStarSector(multiState, 'verdant_helix', multiPool, xenoFleet);
    surveyStarSector(multiState, 'valkyrion_nebula', multiPool, xenoFleet);
    commissionOrbitalMegastructure(multiState, 'verdant_helix', 'orbital_star_station', multiPool);
    commissionOrbitalMegastructure(multiState, 'valkyrion_nebula', 'orbital_star_station', multiPool);
    advanceDays(multiState, 4, multiPool);

    // Raise relations & forge Defense Coalitions with Solari Guild + Luminari Archons
    multiState.civilizations.solari_guild.relation = 60;
    multiState.civilizations.luminari_archons.relation = 60;
    const solCoal = conductAlienDiplomacy(
      multiState,
      { civilizationId: 'solari_guild', action: 'forge_defense_coalition' },
      multiPool
    );
    const lumCoal = conductAlienDiplomacy(
      multiState,
      { civilizationId: 'luminari_archons', action: 'forge_defense_coalition' },
      multiPool
    );
    check(solCoal.ok && lumCoal.ok, 'Defense Coalitions ratified with Solari Guild and Luminari Archons in Universe #4');

    // Explicit diplomatic call-to-arms on Solari Guild
    const callSol = conductAlienDiplomacy(
      multiState,
      {
        civilizationId: 'solari_guild',
        action: 'call_allied_fleet',
        targetThreatId: leviathan!.id,
      },
      multiPool
    );
    check(
      callSol.ok && callSol.alliedPowerAdded >= 24,
      `Solari Guild answers Allied Call-to-Arms against Void Leviathan (+${callSol.alliedPowerAdded} Fleet Power)`
    );

    // Duplicate call to same ally on same threat is rejected cleanly
    const dupCallSol = conductAlienDiplomacy(
      multiState,
      {
        civilizationId: 'solari_guild',
        action: 'call_allied_fleet',
        targetThreatId: leviathan!.id,
      },
      multiPool
    );
    check(
      !dupCallSol.ok && dupCallSol.code === 'ally_already_committed',
      'Already-committed Defense Coalition ally cannot be double-counted on the same Apex Threat'
    );

    // Final coalition counter-strike defeats Void Leviathan & unlocks Multiverse Ascension!
    const finalStrike = counterApexMultiverseThreat(multiState, leviathan!.id, multiPool, {
      colonyMilitaryPower: 90,
      callAlliedCivs: true,
    });
    check(
      finalStrike.ok &&
        finalStrike.code === 'defeated' &&
        finalStrike.ascensionUnlocked === true &&
        finalStrike.alliedCivsJoined.includes('luminari_archons') &&
        multiState.multiverseAscensionAchieved === true &&
        multiState.ascensionDay === multiState.day &&
        multiState.totalApexThreatsDefeated === 1,
      'United Orbital Grid + Alien Defense Coalitions vanquish Void Leviathan and unlock Multiverse Ascension'
    );

    // Part C: Ignoring Void Leviathan Incursion causes severe un-nerfed catastrophe & 5-day Quantum Relay disruption
    const levIgnoreState = createMultiUniverseState(6125, 45, 'House Umbra');
    const levIgnorePool = makeRichSupplies();
    prepareUniverseForJump(levIgnoreState, levIgnorePool, true);
    const levIgnore = triggerApexMultiverseThreat(levIgnoreState, 'void_leviathan_incursion');
    const levIgnoreStep = stepMultiUniverseDaily(levIgnoreState, {
      day: levIgnore!.impactDay,
      supplies: levIgnorePool,
    });
    check(
      levIgnoreStep.resolvedApexCatastrophes.length === 1 &&
        levIgnoreState.quantumRelayDisruptedDays === APEX_THREAT_CATALOG.void_leviathan_incursion.ignoredRelayDisruptionDays &&
        levIgnoreState.sectors.aurelia_core.megastructures.quantum_anchor.status === 'damaged',
      'Ignoring Void Leviathan Incursion damages Quantum Anchor and disrupts Cross-Universe Quantum Relay for 5 days'
    );

    // =========================================================================
    // 9. Lossless Compact Save Serialization (< 3.0 KB) Under Maximal Load
    // =========================================================================
    const maxState = createMultiUniverseState(6199, 60, 'Imperial Vanguard');
    const maxPool = makeRichSupplies();

    // Jump through #1 -> #2 -> #3 -> #4 with all 14 blueprints + 4 founders
    prepareUniverseForJump(maxState, maxPool, true);
    executeUniverseJump(maxState, {
      hasActivePhaseGate: true,
      supplies: maxPool,
      colonyName: 'Prime Hearthhold',
      dynastyName: 'Imperial Vanguard',
      founderNames: ['Lina Vance', 'Bram Korr'],
      decodedAlienBlueprints: KNOWN_CARRYOVER_BLUEPRINT_IDS.slice(0, 5),
      knowledgeBookCount: 18,
    });
    prepareUniverseForJump(maxState, maxPool, true);
    executeUniverseJump(maxState, {
      hasActivePhaseGate: true,
      supplies: maxPool,
      colonyName: 'Aether Bastion',
      founderNames: ['Dax Orin'],
      decodedAlienBlueprints: KNOWN_CARRYOVER_BLUEPRINT_IDS.slice(5, 10),
      knowledgeBookCount: 34,
    });
    prepareUniverseForJump(maxState, maxPool, true);
    executeUniverseJump(maxState, {
      hasActivePhaseGate: true,
      supplies: maxPool,
      colonyName: 'Chronos Citadel',
      founderNames: ['Sera Nyx'],
      decodedAlienBlueprints: KNOWN_CARRYOVER_BLUEPRINT_IDS.slice(10, 14),
      knowledgeBookCount: 52,
    });

    // Keep Krag-Vex peaceful during full 5-sector megastructure build-out in Universe #4
    if (maxState.civilizations.krag_vex_swarm.treaties.includes('hostile_war')) {
      conductAlienDiplomacy(maxState, { civilizationId: 'krag_vex_swarm', action: 'negotiate_armistice' }, maxPool);
    } else {
      conductAlienDiplomacy(maxState, { civilizationId: 'krag_vex_swarm', action: 'dispatch_envoy' }, maxPool);
    }

    // Control all 5 sectors in Universe #4 and build all 4 megastructures across sectors
    surveyStarSector(maxState, 'aurelia_core', maxPool, xenoFleet);
    commissionOrbitalMegastructure(maxState, 'aurelia_core', 'hyper_relay', maxPool);
    commissionOrbitalMegastructure(maxState, 'aurelia_core', 'orbital_star_station', maxPool);
    commissionOrbitalMegastructure(maxState, 'aurelia_core', 'dyson_collector', maxPool);
    commissionOrbitalMegastructure(maxState, 'aurelia_core', 'quantum_anchor', maxPool);
    advanceDays(maxState, 7, maxPool);

    surveyStarSector(maxState, 'verdant_helix', maxPool, xenoFleet);
    commissionOrbitalMegastructure(maxState, 'verdant_helix', 'hyper_relay', maxPool);
    commissionOrbitalMegastructure(maxState, 'verdant_helix', 'orbital_star_station', maxPool);
    advanceDays(maxState, 5, maxPool);

    if (maxState.sectors.aurelia_core.megastructures.hyper_relay.status === 'damaged') {
      repairOrbitalMegastructure(maxState, 'aurelia_core', 'hyper_relay', maxPool);
    }
    surveyStarSector(maxState, 'valkyrion_nebula', maxPool, xenoFleet);
    surveyStarSector(maxState, 'chronos_void', maxPool, xenoFleet);
    surveyStarSector(maxState, 'obsidian_singularity', maxPool, xenoFleet);
    commissionOrbitalMegastructure(maxState, 'obsidian_singularity', 'dyson_collector', maxPool);
    commissionOrbitalMegastructure(maxState, 'obsidian_singularity', 'quantum_anchor', maxPool);

    // Activate treaties, saturation, and both apex threats simultaneously
    maxState.civilizations.luminari_archons.relation = 75;
    maxState.civilizations.solari_guild.relation = 80;
    conductAlienDiplomacy(maxState, { civilizationId: 'luminari_archons', action: 'propose_trade_pact' }, maxPool);
    conductAlienDiplomacy(maxState, { civilizationId: 'luminari_archons', action: 'propose_research_accord' }, maxPool);
    conductAlienDiplomacy(maxState, { civilizationId: 'luminari_archons', action: 'forge_defense_coalition' }, maxPool);
    conductAlienDiplomacy(maxState, { civilizationId: 'solari_guild', action: 'forge_defense_coalition' }, maxPool);
    conductAlienDiplomacy(maxState, { civilizationId: 'krag_vex_swarm', action: 'declare_hostile_war' }, maxPool);
    executeInterstellarTrade(
      maxState,
      { civilizationId: 'solari_guild', commodityId: 'steel', direction: 'sell', quantity: 55 },
      maxPool
    );
    triggerApexMultiverseThreat(maxState, 'rogue_ai_singularity');
    triggerApexMultiverseThreat(maxState, 'void_leviathan_incursion');

    const serializedMax = serializeMultiUniverseForSave(maxState);
    const maxBytes = getMultiUniverseSaveBytes(maxState);
    check(
      maxBytes < MULTI_UNIVERSE_MAX_SAVE_BYTES,
      `Maximal Universe #4 late-game save stays strictly < 3.0 KB (${maxBytes} B < ${MULTI_UNIVERSE_MAX_SAVE_BYTES} B)`
    );

    const restoredMax = deserializeMultiUniverseFromSave(serializedMax);
    const reserializedMax = serializeMultiUniverseForSave(restoredMax);
    check(
      reserializedMax === serializedMax,
      'Lossless save round-trip produces byte-for-byte identical re-serialized payload'
    );
    check(
      restoredMax.currentUniverseId === maxState.currentUniverseId &&
        restoredMax.universeNumber === 4 &&
        restoredMax.totalUniverseJumps === 3 &&
        restoredMax.dynastyArchive.length === 3 &&
        restoredMax.sharedDynastyLineage.decodedBlueprints.length === 14 &&
        restoredMax.sharedDynastyLineage.founderNames.length === 4 &&
        restoredMax.sharedDynastyLineage.knowledgeBookCount === 52 &&
        countControlledSectors(restoredMax) === 5 &&
        restoredMax.activeApexThreats.length === 2 &&
        restoredMax.civilizations.luminari_archons.treaties.length === 3 &&
        restoredMax.civilizations.solari_guild.marketSaturation.steel === 55,
      'Deserialized maximal state faithfully restores all 5 sectors, megastructures, 5 civs, 3 archived universes, 14 blueprints & active threats'
    );

    // Corrupted JSON fallback safety & invalid-ID guards with 0 supply deduction
    const recovered = deserializeMultiUniverseFromSave('{broken-json');
    check(
      recovered.currentUniverseId === 'prime_frontier' && recovered.universeNumber === 1,
      'Malformed save payload recovers gracefully to clean Universe #1 default state without throwing'
    );

    const guardPool = makeRichSupplies();
    const guardSnap = poolSnapshot(guardPool);
    const badSec = surveyStarSector(maxState, 'invalid_sector' as StarSectorId, guardPool, xenoFleet);
    const badMega = commissionOrbitalMegastructure(
      maxState,
      'aurelia_core',
      'invalid_mega' as OrbitalMegastructureId,
      guardPool
    );
    const badCiv = conductAlienDiplomacy(
      maxState,
      { civilizationId: 'invalid_civ' as AlienCivilizationId, action: 'dispatch_envoy' },
      guardPool
    );
    const badTrade = executeInterstellarTrade(
      maxState,
      { civilizationId: 'solari_guild', commodityId: 'steel', direction: 'buy', quantity: 0 },
      guardPool
    );
    const badRaid = respondToGalacticFleetRaid(maxState, 'gfr-missing', guardPool);
    const badApex = counterApexMultiverseThreat(maxState, 'apx-missing', guardPool);
    check(
      !badSec.ok &&
        !badMega.ok &&
        !badCiv.ok &&
        !badTrade.ok &&
        !badRaid.ok &&
        !badApex.ok &&
        poolSnapshot(guardPool) === guardSnap,
      'Invalid IDs and zero quantities are safely rejected across all actions with 0 supply deduction'
    );

    // =========================================================================
    // 10. Determinism Parity & Plain-English Telemetry / AI Council Digest
    // =========================================================================
    const runDeterministicCampaign = (): { save: string; digest: string } => {
      const st = createMultiUniverseState(6142, 12, 'House Horizon');
      const sp = makeRichSupplies();
      surveyStarSector(st, 'aurelia_core', sp, xenoFleet);
      commissionOrbitalMegastructure(st, 'aurelia_core', 'orbital_star_station', sp);
      commissionOrbitalMegastructure(st, 'aurelia_core', 'dyson_collector', sp);
      commissionOrbitalMegastructure(st, 'aurelia_core', 'hyper_relay', sp);
      commissionOrbitalMegastructure(st, 'aurelia_core', 'quantum_anchor', sp);
      conductAlienDiplomacy(st, { civilizationId: 'solari_guild', action: 'dispatch_envoy' }, sp);
      conductAlienDiplomacy(st, { civilizationId: 'solari_guild', action: 'propose_trade_pact' }, sp);
      executeInterstellarTrade(
        st,
        { civilizationId: 'solari_guild', commodityId: 'component', direction: 'buy', quantity: 4 },
        sp
      );
      advanceDays(st, 12, sp);
      executeUniverseJump(st, {
        hasActivePhaseGate: true,
        supplies: sp,
        colonyName: 'Horizon Prime',
        founderNames: ['Lina Vance'],
        decodedAlienBlueprints: ['phase_gate_teleporter'],
        knowledgeBookCount: 9,
      });
      advanceDays(st, 10, sp);
      return {
        save: serializeMultiUniverseForSave(st),
        digest: getMultiUniverseDigest(st).aiCouncilDigest,
      };
    };

    const detA = runDeterministicCampaign();
    const detB = runDeterministicCampaign();
    check(
      detA.save === detB.save && detA.digest === detB.digest,
      'Full 22-day multi-universe campaign is 100% deterministic (byte-for-byte identical save & AI Council Digest)'
    );

    const maxDigest = getMultiUniverseDigest(maxState);
    const ascDigest = getMultiUniverseDigest(multiState);
    check(
      maxDigest.universeIndex === 4 &&
        maxDigest.universeName === 'Void-Singularity' &&
        maxDigest.controlledSectorCount === 5 &&
        maxDigest.archivedUniverseCount === 3 &&
        maxDigest.activeApexThreatCount === 2 &&
        maxDigest.saveBytes === maxBytes &&
        maxDigest.headline.length > 10 &&
        maxDigest.aiCouncilDigest.includes('Void-Singularity') &&
        maxDigest.aiCouncilDigest.includes('Quantum Relay') &&
        ascDigest.multiverseAscensionAchieved === true &&
        ascDigest.headline.includes('Multiverse Ascension'),
      'getMultiUniverseDigest exposes accurate telemetry, save bytes, headlines, alerts, and AI Council Digest'
    );

    // =========================================================================
    // 11. 100% Plain-English Zero snake_case Audit & Static Hygiene Audit
    // =========================================================================
    const allCatalogStrings: string[] = [];
    for (const k of MULTIVERSE_RESOURCE_KEYS) allCatalogStrings.push(MULTIVERSE_RESOURCE_LABELS[k]);
    for (const bp of KNOWN_CARRYOVER_BLUEPRINT_IDS) allCatalogStrings.push(formatBlueprintPlainLabel(bp));
    for (const sid of STAR_SECTOR_IDS) {
      const s = STAR_SECTOR_CATALOG[sid];
      allCatalogStrings.push(s.name, s.stellarClass, s.coordinates.quadrant, s.richness.summary, s.hazard.name, s.hazard.summary);
    }
    for (const mid of ORBITAL_MEGASTRUCTURE_IDS) {
      const m = ORBITAL_MEGASTRUCTURE_CATALOG[mid];
      allCatalogStrings.push(m.name, m.shortLabel, m.roleSummary);
    }
    for (const cid of ALIEN_CIVILIZATION_IDS) {
      const c = ALIEN_CIVILIZATION_CATALOG[cid];
      allCatalogStrings.push(c.name, c.ethosName, c.ideologySummary);
    }
    for (const tid of ALIEN_TREATY_IDS) allCatalogStrings.push(ALIEN_TREATY_LABELS[tid]);
    for (const com of INTERSTELLAR_COMMODITY_IDS) allCatalogStrings.push(INTERSTELLAR_COMMODITY_CATALOG[com].label);
    for (const uid of PARALLEL_UNIVERSE_IDS) {
      const u = PARALLEL_UNIVERSE_CATALOG[uid];
      allCatalogStrings.push(u.name, u.subtitle, u.laws.hazardName, u.laws.hazardSummary, u.laws.lawsSummary);
    }
    for (const aid of APEX_THREAT_IDS) {
      const a = APEX_THREAT_CATALOG[aid];
      allCatalogStrings.push(a.name, a.summary);
    }
    assertNoSnakeCase(allCatalogStrings, check, 'All Multi-Universe catalog labels & summaries');

    const allRuntimeStrings: string[] = [
      maxDigest.universeName,
      maxDigest.lawsOfPhysicsSummary,
      maxDigest.headline,
      maxDigest.aiCouncilDigest,
      ...maxDigest.alliedCivilizations,
      ...maxDigest.hostileCivilizations,
      ...maxDigest.chronicleLines,
      ...maxDigest.activeAlerts,
      ascDigest.headline,
      ascDigest.aiCouncilDigest,
      ...ascDigest.chronicleLines,
      ...gate0.missingChecklist,
      gate0.summary,
      ...brokeJump.readiness.missingChecklist,
      noShipRes.message,
      shortRes.message,
      lowBuildRes.message,
      aureliaRes.message,
      tradeBlockedAtWar.message,
      warRes.message,
      armRes.message,
      finalStrike.message,
    ];
    assertNoSnakeCase(allRuntimeStrings, check, 'All runtime digests, chronicles, alerts & action messages');

    // Static hygiene audits: zero non-seeded RNG, zero runtime-bridge imports, zero React/UI imports
    const corePath = path.resolve(process.cwd(), 'src/game/systems/multiUniverseExpansion.ts');
    const coreText = fs.readFileSync(corePath, 'utf8');
    const forbiddenRng = ['Math', '.random'].join('');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    check(
      !coreText.includes(forbiddenRng),
      'src/game/systems/multiUniverseExpansion.ts contains zero non-seeded RNG calls'
    );
    check(
      !coreText.includes(forbiddenBridge),
      'src/game/systems/multiUniverseExpansion.ts contains zero runtime-bridge imports or references'
    );
    check(
      !/from\s+['"]react['"]|from\s+['"][^'"]*components\//.test(coreText),
      'src/game/systems/multiUniverseExpansion.ts contains zero React or UI component imports'
    );
  } finally {
    Math.random = originalMathRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `PASS: Wave 61 Track 3 Galactic Star-Sectors, 5 Alien Civilizations, Orbital Megastructures & Multi-Universe Expansion Core (${assertions} assertions passed)`
    : `FAIL: Wave 61 Track 3 (${failures.length} failed out of ${assertions}):\n${failures.join('\n')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave61MultiUniverseCore'));

if (isDirectRun) {
  const result = runWave61MultiUniverseCoreTests();
  console.log(result.summary);
  if (!result.passed) {
    process.exit(1);
  }
}
