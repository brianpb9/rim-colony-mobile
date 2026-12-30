import fs from 'node:fs';
import path from 'node:path';
import {
  ASSAULT_TACTIC_LABELS,
  ASSAULT_TACTICS,
  AUTO_MORTAR_EMP_PAUSE_DAYS,
  AUTO_MORTAR_FIRE_INTERVAL_DAYS,
  AUTO_MORTAR_SHELL_DAMAGE,
  AUTO_MORTAR_STRUCTURAL_DAMAGE,
  CLUSTER_ACTIVATOR_LABELS,
  CLUSTER_BUILDING_CATALOG,
  CLUSTER_BUILDING_TYPES,
  CLUSTER_STATUS_LABELS,
  CLUSTER_STATUSES,
  CLUSTER_WAKE_REASON_LABELS,
  CLUSTER_WAKE_REASONS,
  DEFOLIATOR_DAILY_EXPANSION_TILES,
  DEFOLIATOR_INITIAL_RADIUS_TILES,
  EMP_DELIVERY_CATALOG,
  EMP_DELIVERY_MODES,
  MAX_MECH_CLUSTERS,
  MECHANOID_CLUSTERS_SAVE_MAX_BYTES,
  MECHANOID_MAX_ID_LENGTH,
  MECHANOID_UNIT_CATALOG,
  MECHANOID_UNIT_TYPES,
  PSYCHIC_SUPPRESSOR_CONSCIOUSNESS_PENALTY_PCT,
  PSYCHIC_SUPPRESSOR_MOOD_PENALTY,
  SALVAGE_MATERIAL_CATALOG,
  SALVAGE_MATERIAL_IDS,
  TOXIC_SPEWER_DAILY_SMOG_PCT,
  TOXIC_SPEWER_MOOD_PENALTY,
  TOXIC_SPEWER_OUTDOOR_WORK_PENALTY_PCT,
  ZERO_ARBITRAGE_MIN_SPREAD_RATIO,
  assaultMechanoidCluster,
  checkClusterProximityWake,
  computeColonyClusterEffects,
  computeSalvageMarketQuote,
  createMechanoidClustersState,
  deserializeMechanoidClustersFromSave,
  disassembleMechWreckage,
  fireEmpStrikeOnCluster,
  getMechanoidClustersDigest,
  getMechanoidClustersSaveBytes,
  resolveRimworldArmorDamage,
  sanitizeId,
  sanitizePlainEnglishLabel,
  serializeMechanoidClustersForSave,
  spawnMechanoidCluster,
  stepMechanoidClustersDaily,
  verifySalvageZeroArbitrage,
  type AssaultSquadMemberInput,
  type MechanoidClustersState,
} from '../src/game/systems/rimworldMechanoidClusters';

const SNAKE_CASE_REGEX = /\b[a-z]+_[a-z0-9_]+\b/;

export function runWave64MechanoidClustersCoreTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const failures: string[] = [];
  let heavyBytes = 0;
  let maxCapBytes = 0;

  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(message);
    }
  };

  // Poison Math.random across the entire test suite to enforce 100% deterministic PRNG
  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error('Forbidden Math.random() invoked inside deterministic Mechanoid Clusters core');
  };

  try {
    // ========================================================================
    // 1. Catalog, Building, Unit & Constant Integrity
    // ========================================================================
    check(
      CLUSTER_BUILDING_TYPES.length === 6,
      `Expected exactly 6 authentic cluster buildings, got ${CLUSTER_BUILDING_TYPES.length}`
    );
    check(
      CLUSTER_BUILDING_CATALOG.auto_mortar.fireIntervalDays === 1.0 &&
        AUTO_MORTAR_FIRE_INTERVAL_DAYS === 1.0 &&
        AUTO_MORTAR_SHELL_DAMAGE >= 50 &&
        AUTO_MORTAR_STRUCTURAL_DAMAGE >= 35 &&
        AUTO_MORTAR_EMP_PAUSE_DAYS > 1.0,
      'Auto-Mortar must fire every 1.0 day with unnerfed shell/structural damage and real EMP pause window'
    );
    check(
      CLUSTER_BUILDING_CATALOG.high_shield.blocksOrbitalAndMortar &&
        !CLUSTER_BUILDING_CATALOG.high_shield.blocksDirectGunfire &&
        CLUSTER_BUILDING_CATALOG.high_shield.maxShieldHp >= 500,
      'High Shield must block orbital/mortar projectiles with substantial shieldHp'
    );
    check(
      CLUSTER_BUILDING_CATALOG.low_shield.blocksDirectGunfire &&
        !CLUSTER_BUILDING_CATALOG.low_shield.blocksOrbitalAndMortar &&
        CLUSTER_BUILDING_CATALOG.low_shield.maxShieldHp >= 400,
      'Low Shield must block direct gunfire with substantial shieldHp'
    );
    check(
      PSYCHIC_SUPPRESSOR_CONSCIOUSNESS_PENALTY_PCT === 35 &&
        PSYCHIC_SUPPRESSOR_MOOD_PENALTY === -10 &&
        CLUSTER_BUILDING_CATALOG.psychic_suppressor.consciousnessPenaltyPct === 35 &&
        CLUSTER_BUILDING_CATALOG.psychic_suppressor.moodPenalty === -10,
      'Psychic Suppressor must broadcast exact -35% consciousness/work-speed and -10 mood aura'
    );
    check(
      DEFOLIATOR_DAILY_EXPANSION_TILES === 2.5 &&
        CLUSTER_BUILDING_CATALOG.defoliator_ship.dailyDefoliatorExpansionTiles === 2.5 &&
        DEFOLIATOR_INITIAL_RADIUS_TILES === 4.0,
      'Defoliator Ship Part must expand plant-killing dead zone by +2.5 tiles/day'
    );
    check(
      TOXIC_SPEWER_DAILY_SMOG_PCT >= 12 &&
        TOXIC_SPEWER_OUTDOOR_WORK_PENALTY_PCT === 15 &&
        TOXIC_SPEWER_MOOD_PENALTY === -6,
      'Toxic Spewer must emit real unnerfed daily toxic smog, outdoor work penalty, and mood penalty'
    );

    check(
      MECHANOID_UNIT_TYPES.length === 4,
      `Expected 4 authentic mechanoid combat units, got ${MECHANOID_UNIT_TYPES.length}`
    );
    check(
      MECHANOID_UNIT_CATALOG.pikeman.rangeTiles >= 40 &&
        !MECHANOID_UNIT_CATALOG.pikeman.isMelee &&
        MECHANOID_UNIT_CATALOG.pikeman.weaponLabel === 'Needle Gun',
      'Pikeman must be a long-range needle gun sniper'
    );
    check(
      MECHANOID_UNIT_CATALOG.scyther.isMelee &&
        MECHANOID_UNIT_CATALOG.scyther.moveSpeed > MECHANOID_UNIT_CATALOG.lancer.moveSpeed &&
        MECHANOID_UNIT_CATALOG.scyther.attackDamage >= 30,
      'Scyther must be the fastest lethal melee blade rusher'
    );
    check(
      MECHANOID_UNIT_CATALOG.lancer.armorPenetration >= 0.55 &&
        !MECHANOID_UNIT_CATALOG.lancer.isMelee &&
        MECHANOID_UNIT_CATALOG.lancer.weaponLabel === 'Charge Lance',
      'Lancer must carry a high-AP Charge Lance (>= 0.55 AP)'
    );
    check(
      MECHANOID_UNIT_CATALOG.centipede_blaster.maxHp >= 400 &&
        MECHANOID_UNIT_CATALOG.centipede_blaster.armorSharp >= 0.7 &&
        MECHANOID_UNIT_CATALOG.centipede_blaster.armorHeat >= 1.8 &&
        MECHANOID_UNIT_CATALOG.centipede_blaster.armorBlunt <
          MECHANOID_UNIT_CATALOG.centipede_blaster.armorSharp,
      'Centipede Blaster must have authentic heavy HP, high sharp/heat armor, and lower blunt armor'
    );
    check(
      EMP_DELIVERY_MODES.length === 3 &&
        EMP_DELIVERY_MODES.every((m) => {
          const s = EMP_DELIVERY_CATALOG[m];
          return s.costComponents > 0 && s.costSilver > 0;
        }),
      'All 3 EMP delivery modes must cost real components and silver (zero freebies)'
    );
    check(
      SALVAGE_MATERIAL_IDS.length === 4 &&
        SALVAGE_MATERIAL_IDS.every((id) => {
          const m = SALVAGE_MATERIAL_CATALOG[id];
          return m.buyPriceSilver > m.baseValueSilver && m.baseValueSilver > m.sellPriceSilver && m.sellPriceSilver > 0;
        }),
      'All 4 salvage materials must enforce buy > base > sell > 0'
    );
    check(
      MECHANOID_CLUSTERS_SAVE_MAX_BYTES === 2560 && MECHANOID_MAX_ID_LENGTH === 32,
      'Save max bytes must be 2560 (<2.5KB) and max ID length must be 32 chars'
    );

    // ========================================================================
    // 2. Dormant vs Awakened Clusters, Proximity Activator & Countdown Activator
    // ========================================================================
    const realColonistId1 = 'col_1767063527123_a8f9b2c1d4e5f'; // 31 chars (real uid('col') format!)
    const realColonistId2 = 'col_1767063527999_9876543210abcd'; // 32 chars exact!
    const realColonistId3 = 'col_1767063528444_k7m2p9q4'; // 26 chars
    check(
      sanitizeId(realColonistId1, 'x', 32) === realColonistId1 &&
        sanitizeId(realColonistId2, 'x', 32) === realColonistId2 &&
        sanitizeId(realColonistId2, 'x', 32).length === 32,
      'sanitizeId(..., 32) must preserve full 31-32 char uid(col) identifiers without truncation'
    );

    let state = createMechanoidClustersState({
      seed: 6401,
      day: 10,
      stockpile: { empShells: 4, mortarShells: 6, components: 12, silver: 600 },
    });

    const spawnDormant = spawnMechanoidCluster(state, {
      id: 'cluster_alpha_1767063527_prox1', // 30 chars!
      name: 'Iron Spire Cluster',
      status: 'dormant',
      hasProximityActivator: true,
      proximityRadiusTiles: 9,
      hasCountdownActivator: true,
      countdownDaysRemaining: 3,
      buildings: ['auto_mortar', 'high_shield', 'low_shield', 'psychic_suppressor'],
      units: ['pikeman', 'scyther', 'lancer', 'centipede_blaster'],
    });
    state = spawnDormant.state;
    check(
      spawnDormant.result.ok &&
        spawnDormant.result.clusterId === 'cluster_alpha_1767063527_prox1' &&
        state.clusters.length === 1 &&
        state.clusters[0]!.status === 'dormant',
      'Dormant mechanoid cluster must spawn cleanly with preserved 30-char ID'
    );

    // Stepping 1 day while dormant: Auto-Mortar does NOT fire, Countdown decrements 3 -> 2
    const dormantStep1 = stepMechanoidClustersDaily(state, { days: 1 });
    state = dormantStep1.state;
    check(
      state.day === 11 &&
        state.clusters[0]!.status === 'dormant' &&
        state.clusters[0]!.countdownDaysRemaining === 2 &&
        dormantStep1.report.autoMortarImpacts.length === 0 &&
        state.totalAutoMortarShellsLanded === 0,
      'Dormant cluster Auto-Mortar must NOT fire while dormant, and Countdown Activator must tick 3 -> 2'
    );

    // Colonist stays OUTSIDE proximity radius (12 tiles > 9 tiles): cluster stays dormant
    const safePass = checkClusterProximityWake(state, {
      colonistId: realColonistId1,
      colonistName: 'Vance',
      distanceTiles: 12,
    });
    state = safePass.state;
    check(
      safePass.result.ok &&
        !safePass.result.triggered &&
        safePass.result.colonistId === realColonistId1 &&
        state.clusters[0]!.status === 'dormant',
      'Colonist outside proximity radius must NOT trigger Proximity Activator'
    );

    // Colonist steps INSIDE proximity radius (7 tiles <= 9 tiles): cluster awakens!
    const proxBreach = checkClusterProximityWake(state, {
      colonistId: realColonistId1,
      colonistName: 'Vance',
      distanceTiles: 7,
    });
    state = proxBreach.state;
    check(
      proxBreach.result.triggered &&
        proxBreach.result.wokenClusterIds.includes('cluster_alpha_1767063527_prox1') &&
        proxBreach.result.colonistId === realColonistId1 &&
        state.clusters[0]!.status === 'awakened' &&
        state.clusters[0]!.wakeReason === 'proximity_breach' &&
        state.clusters[0]!.awakenedDay === 11,
      'Colonist entering proximity radius must wake dormant cluster with proximity_breach reason'
    );

    // Spawn 2nd dormant cluster to verify Countdown Activator expiry
    const spawnCountdown = spawnMechanoidCluster(state, {
      id: 'cluster_beta_countdown_node',
      name: 'Obsidian Hive Node',
      status: 'dormant',
      hasProximityActivator: false,
      hasCountdownActivator: true,
      countdownDaysRemaining: 2,
      buildings: ['auto_mortar', 'defoliator_ship', 'toxic_spewer'],
      units: ['pikeman', 'lancer'],
    });
    state = spawnCountdown.state;
    check(
      spawnCountdown.result.ok && state.clusters[1]!.countdownDaysRemaining === 2,
      'Second dormant cluster must initialize with 2-day countdown activator'
    );

    // Duplicate ID must fail cleanly without mutating state
    const dupFail = spawnMechanoidCluster(state, { id: 'cluster_beta_countdown_node' });
    check(
      !dupFail.result.ok && dupFail.result.reason === 'duplicate_cluster_id' && dupFail.state.clusters.length === 2,
      'Duplicate cluster ID spawn must be rejected cleanly with zero mutation'
    );

    // Step 1 day (Day 11 -> Day 12): Cluster 1 (awakened) auto-mortar fires; Cluster 2 countdown 2 -> 1 (still dormant!)
    const day12Step = stepMechanoidClustersDaily(state, { days: 1 });
    state = day12Step.state;
    check(
      day12Step.report.autoMortarImpacts.length === 1 &&
        day12Step.report.autoMortarImpacts[0]!.clusterId === 'cluster_alpha_1767063527_prox1' &&
        day12Step.report.totalColonyStructureDamage === AUTO_MORTAR_STRUCTURAL_DAMAGE &&
        state.clusters[1]!.status === 'dormant' &&
        state.clusters[1]!.countdownDaysRemaining === 1,
      'Awakened cluster Auto-Mortar must fire 1 unnerfed shell on Day 12 while Cluster 2 countdown ticks 2 -> 1'
    );

    // Step 1 more day (Day 12 -> Day 13): Cluster 2 countdown reaches 0 -> WAKES and BOTH auto-mortars fire!
    const day13Step = stepMechanoidClustersDaily(state, { days: 1 });
    state = day13Step.state;
    check(
      day13Step.report.wokenClusterIds.includes('cluster_beta_countdown_node') &&
        state.clusters[1]!.status === 'awakened' &&
        state.clusters[1]!.wakeReason === 'countdown_expired' &&
        day13Step.report.autoMortarImpacts.length === 2 &&
        day13Step.report.totalColonyStructureDamage === AUTO_MORTAR_STRUCTURAL_DAMAGE * 2,
      'Countdown expiry at 0 must awaken Cluster 2 (countdown_expired) and fire unnerfed Auto-Mortars'
    );

    // ========================================================================
    // 3. All 6 Cluster Buildings: Psychic Suppressor, Defoliator, Toxic Spewer,
    //    Auto-Mortar EMP Pause/Resume, High Shield & Low Shield
    // ========================================================================
    const effectsBoth = computeColonyClusterEffects(state);
    check(
      effectsBoth.psychicSuppressorActive &&
        effectsBoth.consciousnessPenaltyPct === 35 &&
        effectsBoth.workSpeedMultiplier === 0.65,
      `Psychic Suppressor must impose exact -35% consciousness/work speed (got ${effectsBoth.consciousnessPenaltyPct}%, mult ${effectsBoth.workSpeedMultiplier})`
    );
    check(
      effectsBoth.toxicSpewerActive &&
        effectsBoth.toxicSmogDailyPct === TOXIC_SPEWER_DAILY_SMOG_PCT &&
        effectsBoth.moodPenalty === PSYCHIC_SUPPRESSOR_MOOD_PENALTY + TOXIC_SPEWER_MOOD_PENALTY &&
        effectsBoth.outdoorWorkMultiplier < effectsBoth.workSpeedMultiplier,
      `Psychic Suppressor (-10) + Toxic Spewer (-6 & -15% outdoor work) must stack unnerfed (mood ${effectsBoth.moodPenalty}, outdoor ${effectsBoth.outdoorWorkMultiplier})`
    );

    // Defoliator Ship radius verification: spawned Day 11 at 4.0 -> Day 12 (6.5) -> Day 13 (9.0)
    const defolBuilding = state.clusters[1]!.buildings.find((b) => b.type === 'defoliator_ship')!;
    check(
      defolBuilding.defoliatorRadiusTiles === 9.0 &&
        effectsBoth.defoliatorActive &&
        effectsBoth.maxDefoliatorRadiusTiles === 9.0,
      `Defoliator Ship must expand +2.5 tiles/day: Day 11 (4.0) -> Day 12 (6.5) -> Day 13 (9.0), got ${defolBuilding.defoliatorRadiusTiles}`
    );
    check(
      state.totalColonyToxicAccumulated === TOXIC_SPEWER_DAILY_SMOG_PCT * 2,
      `Toxic Spewer must accumulate unnerfed toxic smog each day (expected ${TOXIC_SPEWER_DAILY_SMOG_PCT * 2}, got ${state.totalColonyToxicAccumulated})`
    );

    // High Shield blocks incoming colony mortar barrage!
    const highShieldBefore = state.clusters[0]!.buildings.find((b) => b.type === 'high_shield')!;
    const highHpBefore = highShieldBefore.shieldHp;
    const mortarBlocked = assaultMechanoidCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      tactic: 'mortar_barrage',
      mortarShellsToFire: 2,
    });
    check(
      mortarBlocked.result.ok &&
        mortarBlocked.result.mortarShellsSpent === 2 &&
        mortarBlocked.result.highShieldBlockedDamage > 0 &&
        mortarBlocked.result.damageDealtToBuildings === 0 &&
        mortarBlocked.result.damageDealtToUnits === 0 &&
        mortarBlocked.state.clusters[0]!.buildings.find((b) => b.type === 'high_shield')!.shieldHp <
          highHpBefore,
      'Active High Shield must absorb incoming mortar barrage damage while keeping structures & mechs intact'
    );

    // Low Shield blocks incoming direct gunfire AND outgoing ranged gunfire, while melee Scyther still rushes!
    const rangedSquad: AssaultSquadMemberInput[] = [
      {
        colonistId: realColonistId1,
        name: 'Vance',
        shootingSkill: 12,
        weaponDamage: 30,
        weaponDamageType: 'sharp',
        weaponArmorPenetration: 0.35,
        armorSharp: 0.35,
        armorBlunt: 0.15,
        armorHeat: 0.2,
        hp: 100,
      },
      {
        colonistId: realColonistId2,
        name: 'Kira',
        shootingSkill: 11,
        weaponDamage: 28,
        weaponDamageType: 'sharp',
        weaponArmorPenetration: 0.32,
        armorSharp: 0.32,
        armorBlunt: 0.15,
        armorHeat: 0.2,
        hp: 100,
      },
    ];
    const lowShieldBlocked = assaultMechanoidCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      tactic: 'direct_gunfire',
      squad: rangedSquad,
      rounds: 2,
    });
    check(
      lowShieldBlocked.result.ok &&
        lowShieldBlocked.result.lowShieldBlockedIncomingDamage > 0 &&
        lowShieldBlocked.result.lowShieldBlockedOutgoingShots > 0 &&
        lowShieldBlocked.result.damageDealtToUnits === 0 &&
        lowShieldBlocked.result.damageDealtToBuildings === 0,
      'Active Low Shield must intercept both incoming direct gunfire and outgoing ranged mech shots'
    );
    check(
      lowShieldBlocked.result.totalColonistDamageTaken > 0,
      'Melee Scyther must still rush past Low Shield and inflict real unnerfed melee damage on ranged squad'
    );

    // ========================================================================
    // 4. Authentic RimWorld 3-Band Armor Mitigation & 4 Mech Units
    // ========================================================================
    const centSpec = MECHANOID_UNIT_CATALOG.centipede_blaster;
    const centHeatDeflect = resolveRimworldArmorDamage(
      30,
      'heat',
      0.2,
      centSpec.armorSharp,
      centSpec.armorBlunt,
      centSpec.armorHeat,
      0.85
    );
    check(
      centHeatDeflect.finalDamage === 0 && centHeatDeflect.mitigation === 'deflected',
      'Centipede Blaster 200% heat armor must deflect low-AP heat hits even at 0.85 roll'
    );
    const centSharpDeflect = resolveRimworldArmorDamage(
      30,
      'sharp',
      0.12,
      centSpec.armorSharp,
      centSpec.armorBlunt,
      centSpec.armorHeat,
      0.2
    );
    const centSharpHalf = resolveRimworldArmorDamage(
      30,
      'sharp',
      0.12,
      centSpec.armorSharp,
      centSpec.armorBlunt,
      centSpec.armorHeat,
      0.45
    );
    const centSharpPen = resolveRimworldArmorDamage(
      30,
      'sharp',
      0.12,
      centSpec.armorSharp,
      centSpec.armorBlunt,
      centSpec.armorHeat,
      0.75
    );
    check(
      centSharpDeflect.mitigation === 'deflected' &&
        centSharpDeflect.finalDamage === 0 &&
        centSharpHalf.mitigation === 'halved' &&
        centSharpHalf.finalDamage === 15 &&
        centSharpPen.mitigation === 'penetrated' &&
        centSharpPen.finalDamage === 30,
      'RimWorld 3-band armor roll must cleanly produce deflected (0), halved (50%), and penetrated (100%)'
    );
    const centBluntPen = resolveRimworldArmorDamage(
      28,
      'blunt',
      0.22,
      centSpec.armorSharp,
      centSpec.armorBlunt,
      centSpec.armorHeat,
      0.1
    );
    check(
      centBluntPen.mitigation === 'penetrated' && centBluntPen.finalDamage === 28,
      'Blunt breach weapons must punch cleanly through Centipede low blunt armor (0.26)'
    );
    const lancerVsFlak = resolveRimworldArmorDamage(
      MECHANOID_UNIT_CATALOG.lancer.attackDamage,
      MECHANOID_UNIT_CATALOG.lancer.attackDamageType,
      MECHANOID_UNIT_CATALOG.lancer.armorPenetration,
      0.5,
      0.25,
      0.2,
      0.05
    );
    check(
      lancerVsFlak.effectiveArmor === 0 &&
        lancerVsFlak.mitigation === 'penetrated' &&
        lancerVsFlak.finalDamage === MECHANOID_UNIT_CATALOG.lancer.attackDamage,
      'Lancer Charge Lance (0.58 AP) must completely pierce standard 50% sharp flak armor'
    );

    // ========================================================================
    // 5. Authentic EMP Strike, Shield Pop, Auto-Mortar Pause & EMP Adaptation Anti-Cheese
    // ========================================================================
    // Zero freebies: broke state cannot fire EMP!
    const brokeState = createMechanoidClustersState({
      seed: 99,
      day: 5,
      stockpile: { empShells: 0, components: 0, silver: 0 },
      clusters: [{ id: 'c-broke', status: 'dormant', buildings: ['high_shield'], units: ['pikeman'] }],
    });
    const brokeEmp = fireEmpStrikeOnCluster(brokeState, {
      clusterId: 'c-broke',
      deliveryMode: 'emp_shell',
    });
    check(
      !brokeEmp.result.ok &&
        brokeEmp.result.reason === 'insufficient_resources' &&
        brokeEmp.state.clusters[0]!.status === 'dormant' &&
        brokeEmp.state.totalEmpStrikesFired === 0,
      'EMP strike with insufficient resources must fail atomically with zero freebies and zero state mutation'
    );

    // EMP Grenade pops Low Shield only, does NOT pop High Shield
    const grenadeTest = fireEmpStrikeOnCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      deliveryMode: 'emp_grenade',
      shooterName: 'Vance',
    });
    check(
      grenadeTest.result.ok &&
        grenadeTest.result.lowShieldsPopped === 1 &&
        grenadeTest.result.highShieldsPopped === 0 &&
        grenadeTest.state.clusters[0]!.buildings.find((b) => b.type === 'high_shield')!.shieldHp > 0 &&
        grenadeTest.state.clusters[0]!.buildings.find((b) => b.type === 'low_shield')!.shieldHp === 0,
      'EMP Grenade Salvo must pop Low Shield without popping overhead High Shield'
    );

    // Fire full EMP Mortar Shell on Cluster Alpha (Day 13): pops High+Low shields, pauses Auto-Mortar, stuns all 4 mechs!
    const empBeforeSilver = state.stockpile.silver;
    const empBeforeShells = state.stockpile.empShells;
    const empBeforeComp = state.stockpile.components;
    const emp1 = fireEmpStrikeOnCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      deliveryMode: 'emp_shell',
      shooterColonistId: realColonistId1,
      shooterName: 'Vance',
    });
    state = emp1.state;
    check(
      emp1.result.ok &&
        state.stockpile.empShells === empBeforeShells - EMP_DELIVERY_CATALOG.emp_shell.costEmpShells &&
        state.stockpile.components === empBeforeComp - EMP_DELIVERY_CATALOG.emp_shell.costComponents &&
        state.stockpile.silver === empBeforeSilver - EMP_DELIVERY_CATALOG.emp_shell.costSilver &&
        emp1.result.highShieldsPopped === 1 &&
        emp1.result.lowShieldsPopped === 1 &&
        emp1.result.autoMortarsPaused === 1 &&
        emp1.result.stunnedUnitIds.length === 4 &&
        emp1.result.adaptedResistedUnitIds.length === 0,
      'EMP Mortar Shell must deduct real costs, pop both High & Low shields, pause Auto-Mortar, and stun all 4 non-adapted mechs'
    );

    const alphaUnitsAfterEmp1 = state.clusters[0]!.units;
    check(
      alphaUnitsAfterEmp1.every((u) => u.empStunDays === 1.0 && u.empAdaptedUntilDay >= state.day + 4.0),
      'Stunned mechs must record exact empStunDays (1.0) and empAdaptedUntilDay (>= day + 4)'
    );
    const centipedeUnit = alphaUnitsAfterEmp1.find((u) => u.type === 'centipede_blaster')!;
    const pikemanUnit = alphaUnitsAfterEmp1.find((u) => u.type === 'pikeman')!;
    check(
      centipedeUnit.empAdaptedUntilDay > pikemanUnit.empAdaptedUntilDay,
      'Centipede Blaster must have longer EMP Adaptation window than Pikeman'
    );

    // Anti-Cheese Test #1: Firing 2nd EMP on SAME day is completely RESISTED via EMP Adaptation!
    const empCheeseSameDay = fireEmpStrikeOnCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      deliveryMode: 'emp_launcher',
      shooterName: 'Kira',
    });
    check(
      empCheeseSameDay.result.ok &&
        empCheeseSameDay.result.stunnedUnitIds.length === 0 &&
        empCheeseSameDay.result.adaptedResistedUnitIds.length === 4 &&
        empCheeseSameDay.state.clusters[0]!.units.every((u) => u.empStunDays === 1.0),
      'Repeat EMP on same day must be resisted by EMP Adaptation (anti-cheese: stun NOT extended!)'
    );

    // While High Shield is popped by EMP, colony mortar barrage penetrates directly!
    const mortarPenetrates = assaultMechanoidCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      tactic: 'mortar_barrage',
      mortarShellsToFire: 1,
      priorityBuildingType: 'auto_mortar',
    });
    check(
      mortarPenetrates.result.ok &&
        mortarPenetrates.result.highShieldBlockedDamage === 0 &&
        mortarPenetrates.result.damageDealtToBuildings > 0,
      'With High Shield popped by EMP, colony mortar barrage must penetrate directly onto cluster structures'
    );

    // While all 4 mechs are EMP-stunned & Low Shield is popped, ranged squad strikes directly with 0 retaliation!
    const stunnedStrike = assaultMechanoidCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      tactic: 'direct_gunfire',
      squad: rangedSquad,
      rounds: 1,
      focusTarget: 'mechs',
    });
    check(
      stunnedStrike.result.ok &&
        stunnedStrike.result.lowShieldBlockedIncomingDamage === 0 &&
        stunnedStrike.result.damageDealtToUnits > 0 &&
        stunnedStrike.result.totalColonistDamageTaken === 0,
      'EMP-popped Low Shield + stunned mechs must allow gunfire to hit mechs directly with 0 retaliation while stunned'
    );

    // Step +1 day (Day 13 -> Day 14): Alpha Auto-Mortar PAUSED by EMP (0 shots from Alpha, 1 from Beta!)
    const day14Step = stepMechanoidClustersDaily(state, { days: 1 });
    state = day14Step.state;
    check(
      day14Step.report.autoMortarsPausedByEmp === 1 &&
        day14Step.report.autoMortarImpacts.length === 1 &&
        day14Step.report.autoMortarImpacts[0]!.clusterId === 'cluster_beta_countdown_node',
      'EMP-paused Alpha Auto-Mortar must skip Day 14 shelling while un-EMPed Beta Auto-Mortar still fires'
    );

    // After Day 14 step: stun expired (empStunDays === 0), YET EMP Adaptation STILL blocks re-stunning!
    check(
      state.clusters[0]!.units.every((u) => u.empStunDays === 0 && state.day < u.empAdaptedUntilDay),
      'On Day 14, EMP stun must expire (0) while EMP Adaptation remains active'
    );
    const empCheeseDay14 = fireEmpStrikeOnCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      deliveryMode: 'emp_grenade',
    });
    check(
      empCheeseDay14.result.ok &&
        empCheeseDay14.result.stunnedUnitIds.length === 0 &&
        empCheeseDay14.result.adaptedResistedUnitIds.length === 4,
      'Day 14 follow-up EMP must STILL be resisted by EMP Adaptation (no stunlock cheese!)'
    );

    // Step +1 more day (Day 14 -> Day 15): Alpha Auto-Mortar EMP pause wears off -> RESUMES shelling!
    // And intact High/Low Shields start regenerating once EMP wears off!
    const day15Step = stepMechanoidClustersDaily(state, { days: 1 });
    state = day15Step.state;
    const alphaHighAfterRegen = state.clusters[0]!.buildings.find((b) => b.type === 'high_shield')!;
    const alphaLowAfterRegen = state.clusters[0]!.buildings.find((b) => b.type === 'low_shield')!;
    check(
      day15Step.report.autoMortarImpacts.length === 2 &&
        alphaHighAfterRegen.shieldHp > 0 &&
        alphaLowAfterRegen.shieldHp > 0,
      'After EMP wears off on Day 15, intact Auto-Mortar must resume shelling and intact shields regenerate'
    );

    // Advance to Day 17 (4 days after Day 13 EMP): Pikeman/Scyther/Lancer adaptation expires (17 >= 17), Centipede STILL adapted (17 < 18)!
    const day17Step = stepMechanoidClustersDaily(state, { days: 2 });
    state = day17Step.state;
    const empAfterAdapt = fireEmpStrikeOnCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      deliveryMode: 'emp_shell',
    });
    check(
      empAfterAdapt.result.ok &&
        empAfterAdapt.result.stunnedUnitIds.length === 3 &&
        empAfterAdapt.result.adaptedResistedUnitIds.length === 1 &&
        empAfterAdapt.result.adaptedResistedUnitIds[0] ===
          state.clusters[0]!.units.find((u) => u.type === 'centipede_blaster')!.id,
      'On Day 17, Pikeman/Scyther/Lancer EMP adaptation expires (3 stunned) while Centipede Blaster still resists until Day 18'
    );

    // ========================================================================
    // 6. Tactical Assault: Genuine Unnerfed Injury Risk, Structure Destruction,
    //    Cluster Clear & 32-Char Colonist ID Preservation
    // ========================================================================
    // Unstunned assault against Cluster Alpha's 4 active mechs with melee breach (bypasses Low Shield -> full unnerfed retaliation!)
    const breachSquad: AssaultSquadMemberInput[] = [
      {
        colonistId: realColonistId1,
        name: 'Vance',
        meleeSkill: 15,
        shootingSkill: 12,
        weaponDamage: 52,
        weaponDamageType: 'blunt',
        weaponArmorPenetration: 0.45,
        armorSharp: 0.35,
        armorBlunt: 0.18,
        armorHeat: 0.25,
        hp: 100,
        isMelee: true,
      },
      {
        colonistId: realColonistId2,
        name: 'Kira',
        meleeSkill: 14,
        shootingSkill: 14,
        weaponDamage: 48,
        weaponDamageType: 'blunt',
        weaponArmorPenetration: 0.42,
        armorSharp: 0.3,
        armorBlunt: 0.18,
        armorHeat: 0.22,
        hp: 100,
        isMelee: true,
      },
      {
        colonistId: realColonistId3,
        name: 'Maren',
        meleeSkill: 12,
        shootingSkill: 15,
        weaponDamage: 44,
        weaponDamageType: 'sharp',
        weaponArmorPenetration: 0.48,
        armorSharp: 0.28,
        armorBlunt: 0.15,
        armorHeat: 0.2,
        hp: 100,
        isMelee: false,
      },
    ];

    // Verify mortar shell shortfall rejected atomically
    const badMortar = assaultMechanoidCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      tactic: 'mortar_barrage',
      mortarShellsToFire: 99,
    });
    check(
      !badMortar.result.ok &&
        badMortar.result.reason === 'insufficient_mortar_shells' &&
        badMortar.state.stockpile.mortarShells === state.stockpile.mortarShells,
      'Assault requesting more mortar shells than stocked must fail atomically'
    );

    // Real unnerfed combat on Alpha (unstunned mechs inflict real wounds!)
    const bloodiedAssault = assaultMechanoidCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      tactic: 'melee_breach',
      squad: breachSquad,
      rounds: 3,
      focusTarget: 'mechs',
    });
    state = bloodiedAssault.state;
    check(
      bloodiedAssault.result.ok &&
        bloodiedAssault.result.totalColonistDamageTaken > 0 &&
        bloodiedAssault.result.damageDealtToUnits > 0 &&
        state.recentInjuries.length > 0,
      'Unstunned mechanoid assault must inflict real unnerfed colonist wounds and log injuries'
    );
    check(
      bloodiedAssault.result.colonistOutcomes.some((o) => o.colonistId === realColonistId1) &&
        bloodiedAssault.result.colonistOutcomes.some((o) => o.colonistId === realColonistId2) &&
        state.recentInjuries.every(
          (inj) =>
            inj.colonistId === realColonistId1 ||
            inj.colonistId === realColonistId2 ||
            inj.colonistId === realColonistId3
        ),
      'Assault outcomes & recentInjuries must preserve exact 31-32 char colonist IDs without truncation'
    );

    // Destroy Psychic Suppressor specifically and verify -35% / -10 aura disappears immediately!
    let alphaState = state;
    for (let i = 0; i < 4; i += 1) {
      const sup = alphaState.clusters[0]!.buildings.find((b) => b.type === 'psychic_suppressor')!;
      if (sup.destroyed) break;
      const hitSup = assaultMechanoidCluster(alphaState, {
        clusterId: 'cluster_alpha_1767063527_prox1',
        tactic: 'melee_breach',
        squad: breachSquad,
        rounds: 3,
        priorityBuildingType: 'psychic_suppressor',
      });
      alphaState = hitSup.state;
    }
    const supAfter = alphaState.clusters[0]!.buildings.find((b) => b.type === 'psychic_suppressor')!;
    const effectsNoSup = computeColonyClusterEffects(alphaState);
    check(
      supAfter.destroyed &&
        !effectsNoSup.psychicSuppressorActive &&
        effectsNoSup.consciousnessPenaltyPct === 0 &&
        effectsNoSup.workSpeedMultiplier === 1.0 &&
        effectsNoSup.moodPenalty === TOXIC_SPEWER_MOOD_PENALTY,
      'Destroying Psychic Suppressor must immediately remove -35% work-speed and -10 mood penalty (leaving only Beta Toxic Spewer -6 mood)'
    );

    // Finish clearing Cluster Alpha completely!
    for (let wave = 0; wave < 10; wave += 1) {
      if (alphaState.clusters[0]!.status === 'cleared') break;
      const finishWave = assaultMechanoidCluster(alphaState, {
        clusterId: 'cluster_alpha_1767063527_prox1',
        tactic: 'melee_breach',
        squad: breachSquad,
        rounds: 4,
        focusTarget: 'balanced',
      });
      alphaState = finishWave.state;
    }
    state = alphaState;
    check(
      state.clusters[0]!.status === 'cleared' &&
        state.totalClustersCleared === 1 &&
        state.clusters[0]!.buildings.every((b) => b.destroyed) &&
        state.clusters[0]!.units.every((u) => !u.alive) &&
        state.totalMechsDestroyed >= 4 &&
        state.wreckages.length >= 4,
      'Clearing Cluster Alpha must destroy all buildings & 4 mechs, create 4 wreckages, and transition status to cleared'
    );

    // Verify all 4 mechanoid types appear in defeated wreckages
    const wreckageUnitTypes = new Set(state.wreckages.map((w) => w.unitType));
    check(
      wreckageUnitTypes.has('pikeman') &&
        wreckageUnitTypes.has('scyther') &&
        wreckageUnitTypes.has('lancer') &&
        wreckageUnitTypes.has('centipede_blaster'),
      'All 4 defeated mechanoid unit types (pikeman, scyther, lancer, centipede_blaster) must yield wreckages'
    );

    // Assaulting or EMPing an already-cleared cluster must fail cleanly
    const postClearAssault = assaultMechanoidCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      tactic: 'melee_breach',
      squad: breachSquad,
    });
    const postClearEmp = fireEmpStrikeOnCluster(state, {
      clusterId: 'cluster_alpha_1767063527_prox1',
      deliveryMode: 'emp_grenade',
    });
    check(
      !postClearAssault.result.ok &&
        postClearAssault.result.reason === 'cluster_already_cleared' &&
        !postClearEmp.result.ok &&
        postClearEmp.result.reason === 'cluster_already_cleared',
      'Assault and EMP on an already cleared cluster must reject cleanly'
    );

    // Destroy Defoliator Ship & Toxic Spewer on Cluster Beta and verify effects halt immediately!
    let betaState = state;
    for (let i = 0; i < 6; i += 1) {
      const defB = betaState.clusters[1]!.buildings.find((b) => b.type === 'defoliator_ship')!;
      if (defB.destroyed) break;
      betaState = assaultMechanoidCluster(betaState, {
        clusterId: 'cluster_beta_countdown_node',
        tactic: 'melee_breach',
        squad: breachSquad,
        rounds: 3,
        priorityBuildingType: 'defoliator_ship',
      }).state;
    }
    for (let i = 0; i < 5; i += 1) {
      const toxB = betaState.clusters[1]!.buildings.find((b) => b.type === 'toxic_spewer')!;
      if (toxB.destroyed) break;
      betaState = assaultMechanoidCluster(betaState, {
        clusterId: 'cluster_beta_countdown_node',
        tactic: 'melee_breach',
        squad: breachSquad,
        rounds: 3,
        priorityBuildingType: 'toxic_spewer',
      }).state;
    }
    const radiusAtDestruction = betaState.clusters[1]!.buildings.find(
      (b) => b.type === 'defoliator_ship'
    )!.defoliatorRadiusTiles;
    const toxicBeforeStep = betaState.totalColonyToxicAccumulated;
    const afterBetaDestroyStep = stepMechanoidClustersDaily(betaState, { days: 1 });
    const effectsAfterBetaDestroy = computeColonyClusterEffects(afterBetaDestroyStep.state);
    check(
      !effectsAfterBetaDestroy.defoliatorActive &&
        !effectsAfterBetaDestroy.toxicSpewerActive &&
        effectsAfterBetaDestroy.moodPenalty === 0 &&
        afterBetaDestroyStep.report.defoliatorExpansions.length === 0 &&
        afterBetaDestroyStep.report.toxicSmogAddedPct === 0 &&
        afterBetaDestroyStep.state.totalColonyToxicAccumulated === toxicBeforeStep &&
        afterBetaDestroyStep.state.clusters[1]!.buildings.find(
          (b) => b.type === 'defoliator_ship'
        )!.defoliatorRadiusTiles === radiusAtDestruction,
      'Destroying Defoliator Ship & Toxic Spewer must permanently halt dead-zone expansion and toxic smog'
    );

    // ========================================================================
    // 7. Paid Salvage Disassembly & Mathematical Zero-Arbitrage Valuation
    // ========================================================================
    for (const mat of SALVAGE_MATERIAL_IDS) {
      for (const skill of [0, 10, 20]) {
        const q = computeSalvageMarketQuote(mat, 10, skill);
        check(
          q.buyTotalSilver > q.sellTotalSilver &&
            q.spreadRatio >= ZERO_ARBITRAGE_MIN_SPREAD_RATIO &&
            q.unitBuyPriceSilver > q.unitSellPriceSilver,
          `Zero-arbitrage market quote failed for ${mat} at skill ${skill}: buy=${q.buyTotalSilver}, sell=${q.sellTotalSilver}, spread=${q.spreadRatio}`
        );
      }
    }

    // Zero freebies: broke colony cannot disassemble a mech hulk!
    const centWreckage = state.wreckages.find((w) => w.unitType === 'centipede_blaster')!;
    const brokeSalvageState: MechanoidClustersState = {
      ...state,
      stockpile: { ...state.stockpile, silver: 0 },
    };
    const brokeDis = disassembleMechWreckage(brokeSalvageState, {
      wreckageId: centWreckage.id,
      crafterColonistId: realColonistId1,
      crafterName: 'Vance',
      craftingSkill: 16,
      hasMachiningTable: true,
    });
    check(
      !brokeDis.result.ok &&
        brokeDis.result.reason === 'insufficient_silver' &&
        !brokeDis.state.wreckages.find((w) => w.id === centWreckage.id)!.disassembled,
      'Disassembly with insufficient silver must fail atomically with zero freebies'
    );

    // Paid disassembly of Centipede Blaster hulk
    const silverBeforeDis = state.stockpile.silver;
    const steelBeforeDis = state.stockpile.steel;
    const plasteelBeforeDis = state.stockpile.plasteel;
    const compBeforeDis = state.stockpile.components;
    const disCent = disassembleMechWreckage(state, {
      wreckageId: centWreckage.id,
      crafterColonistId: realColonistId1,
      crafterName: 'Vance',
      craftingSkill: 18,
      hasMachiningTable: true,
    });
    state = disCent.state;
    const centSalvSpec = MECHANOID_UNIT_CATALOG.centipede_blaster.salvage;
    check(
      disCent.result.ok &&
        disCent.result.toolingCostSilver === centSalvSpec.disassemblyToolingSilver &&
        state.stockpile.silver === silverBeforeDis - centSalvSpec.disassemblyToolingSilver &&
        disCent.result.yield.steel >= 1 &&
        disCent.result.yield.steel <= centSalvSpec.maxSteel &&
        disCent.result.yield.components <= centSalvSpec.maxComponents &&
        disCent.result.yield.plasteel <= centSalvSpec.maxPlasteel &&
        disCent.result.yield.subcores <= 1 &&
        state.stockpile.steel === steelBeforeDis + disCent.result.yield.steel &&
        state.stockpile.plasteel === plasteelBeforeDis + disCent.result.yield.plasteel &&
        state.stockpile.components === compBeforeDis + disCent.result.yield.components,
      'Paid Centipede disassembly must deduct exact tooling silver and yield bounded steel/components/plasteel/subcore'
    );
    check(
      disCent.result.arbitrageAudit !== null &&
        disCent.result.arbitrageAudit.valid &&
        disCent.result.arbitrageAudit.salvageBuyValueSilver >
          disCent.result.arbitrageAudit.salvageSellValueSilver &&
        disCent.result.arbitrageAudit.salvageSellValueSilver <
          disCent.result.arbitrageAudit.threatValuationSilver,
      'Disassembly zero-arbitrage audit must mathematically verify buy > sell and salvage sell < threat valuation'
    );

    // Double-disassembly blocked cleanly
    const dupDis = disassembleMechWreckage(state, {
      wreckageId: centWreckage.id,
      crafterName: 'Vance',
      craftingSkill: 18,
    });
    check(
      !dupDis.result.ok &&
        dupDis.result.reason === 'already_disassembled' &&
        dupDis.state.stockpile.steel === state.stockpile.steel,
      'Already-disassembled mechanoid hulk must never be salvaged twice'
    );

    // Low-skill without machining table yields 0 subcores & bounded lower output
    const pikeWreckage = state.wreckages.find((w) => w.unitType === 'pikeman')!;
    const lowSkillDis = disassembleMechWreckage(state, {
      wreckageId: pikeWreckage.id,
      crafterName: 'Novice',
      craftingSkill: 2,
      hasMachiningTable: false,
    });
    check(
      lowSkillDis.result.ok &&
        lowSkillDis.result.yield.subcores === 0 &&
        lowSkillDis.result.yield.steel <= MECHANOID_UNIT_CATALOG.pikeman.salvage.maxSteel &&
        lowSkillDis.result.arbitrageAudit?.valid === true,
      'Low-skill disassembly without machining table must yield 0 subcores and bounded salvage passing zero-arbitrage audit'
    );

    // Verify rare subcore extraction actually triggers deterministically across multiple high-skill Centipede hulks
    let subcoreExtractedCount = 0;
    for (let s = 1; s <= 12; s += 1) {
      let trial = createMechanoidClustersState({
        seed: 7000 + s,
        day: 20,
        stockpile: { silver: 500 },
        clusters: [
          {
            id: `sub-c-${s}`,
            status: 'awakened',
            buildings: ['auto_mortar'],
            units: ['centipede_blaster'],
          },
        ],
      });
      for (let k = 0; k < 6; k += 1) {
        if (trial.wreckages.length > 0) break;
        trial = assaultMechanoidCluster(trial, {
          clusterId: `sub-c-${s}`,
          tactic: 'melee_breach',
          squad: breachSquad,
          rounds: 4,
          focusTarget: 'mechs',
        }).state;
      }
      if (trial.wreckages[0]) {
        const dRes = disassembleMechWreckage(trial, {
          wreckageId: trial.wreckages[0].id,
          craftingSkill: 20,
          hasMachiningTable: true,
        });
        if (dRes.result.ok && dRes.result.yield.subcores === 1) {
          subcoreExtractedCount += 1;
        }
      }
    }
    check(
      subcoreExtractedCount >= 1 && subcoreExtractedCount < 12,
      `Rare subcore extraction across 12 skilled Centipede hulks must be probabilistically rare yet obtainable (got ${subcoreExtractedCount}/12)`
    );

    // Verify max-yield zero-arbitrage across ALL 4 unit types even with rare subcore
    for (const uType of MECHANOID_UNIT_TYPES) {
      const sp = MECHANOID_UNIT_CATALOG[uType].salvage;
      const maxAudit = verifySalvageZeroArbitrage(
        uType,
        {
          steel: sp.maxSteel,
          components: sp.maxComponents,
          plasteel: sp.maxPlasteel,
          subcores: 1,
        },
        sp.disassemblyToolingSilver
      );
      check(
        maxAudit.valid &&
          maxAudit.salvageBuyValueSilver > maxAudit.salvageSellValueSilver &&
          maxAudit.salvageSellValueSilver < maxAudit.threatValuationSilver,
        `Max-yield zero-arbitrage check must hold for ${uType} even with rare subcore`
      );
    }

    // ========================================================================
    // 8. Lossless Compact Save (< 2.5 KB), 32-Char IDs, Dual Input & Determinism
    // ========================================================================
    // Build a dense realistic heavy state with EMP stun, EMP adaptation, 32-char colonist IDs, wreckages & chronicle
    let heavy = createMechanoidClustersState({
      seed: 6464,
      day: 18,
      stockpile: {
        empShells: 5,
        mortarShells: 8,
        components: 22,
        silver: 1250,
        steel: 180,
        plasteel: 42,
        subcores: 2,
      },
    });
    heavy = spawnMechanoidCluster(heavy, {
      id: 'cluster_heavy_alpha_17670635271', // 31 chars!
      name: 'Cobalt Siege Drop',
      status: 'awakened',
      hasProximityActivator: true,
      proximityRadiusTiles: 10,
      hasCountdownActivator: false,
      buildings: [
        'auto_mortar',
        'high_shield',
        'low_shield',
        'psychic_suppressor',
        'defoliator_ship',
        'toxic_spewer',
      ],
      units: ['pikeman', 'scyther', 'lancer', 'centipede_blaster'],
    }).state;
    heavy = spawnMechanoidCluster(heavy, {
      id: 'cluster_heavy_beta_176706352722', // 31 chars!
      name: 'Ashen Mechanoid Bastion',
      status: 'dormant',
      hasProximityActivator: true,
      proximityRadiusTiles: 8,
      hasCountdownActivator: true,
      countdownDaysRemaining: 4,
      buildings: ['auto_mortar', 'high_shield', 'defoliator_ship'],
      units: ['pikeman', 'lancer'],
    }).state;
    heavy = stepMechanoidClustersDaily(heavy, { days: 2 }).state;
    heavy = assaultMechanoidCluster(heavy, {
      clusterId: 'cluster_heavy_alpha_17670635271',
      tactic: 'melee_breach',
      squad: breachSquad,
      rounds: 2,
      focusTarget: 'mechs',
    }).state;
    heavy = fireEmpStrikeOnCluster(heavy, {
      clusterId: 'cluster_heavy_alpha_17670635271',
      deliveryMode: 'emp_shell',
      shooterColonistId: realColonistId2,
      shooterName: 'Kira',
    }).state;

    const savedString = serializeMechanoidClustersForSave(heavy);
    heavyBytes = getMechanoidClustersSaveBytes(heavy);
    check(
      typeof savedString === 'string' &&
        heavyBytes > 0 &&
        heavyBytes < MECHANOID_CLUSTERS_SAVE_MAX_BYTES,
      `Heavy compact save must be strictly < 2560 B UTF-8 (got ${heavyBytes} B)`
    );

    // Deserialize from JSON string
    const reloadedFromString = deserializeMechanoidClustersFromSave(savedString);
    // Deserialize from parsed compact object
    const parsedCompactObj = JSON.parse(savedString) as unknown;
    const reloadedFromObject = deserializeMechanoidClustersFromSave(parsedCompactObj);
    // Deserialize from { p } wrapper
    const reloadedFromWrapper = deserializeMechanoidClustersFromSave({ p: savedString });

    check(
      JSON.stringify(reloadedFromString) === JSON.stringify(heavy),
      'String deserialization must be 100% lossless deep-equal to original heavy state'
    );
    check(
      JSON.stringify(reloadedFromObject) === JSON.stringify(heavy),
      'Parsed compact object deserialization must be 100% lossless deep-equal to original heavy state'
    );
    check(
      JSON.stringify(reloadedFromWrapper) === JSON.stringify(heavy),
      'Wrapped { p } deserialization must be 100% lossless deep-equal to original heavy state'
    );
    check(
      reloadedFromString.clusters[0]!.id === 'cluster_heavy_alpha_17670635271' &&
        reloadedFromString.clusters[1]!.id === 'cluster_heavy_beta_176706352722' &&
        reloadedFromString.recentInjuries.length > 0 &&
        reloadedFromString.recentInjuries.some(
          (i) => i.colonistId === realColonistId1 || i.colonistId === realColonistId2
        ),
      '31-32 char cluster & uid(col) colonist IDs must survive compact save/reload with zero truncation'
    );

    // Deterministic twin parity after reload
    const twinOrig = stepMechanoidClustersDaily(heavy, { days: 3 });
    const twinReload = stepMechanoidClustersDaily(reloadedFromObject, { days: 3 });
    check(
      JSON.stringify(twinOrig.state) === JSON.stringify(twinReload.state) &&
        JSON.stringify(twinOrig.report) === JSON.stringify(twinReload.report),
      'Reloaded state must maintain 100% deterministic parity across subsequent daily steps'
    );

    // Malformed save gracefully falls back without throwing
    const fallbackCorrupt = deserializeMechanoidClustersFromSave('{broken-json');
    const fallbackNull = deserializeMechanoidClustersFromSave(null);
    check(
      fallbackCorrupt.day === 1 &&
        fallbackCorrupt.clusters.length === 0 &&
        fallbackNull.day === 1 &&
        fallbackNull.clusters.length === 0,
      'Corrupt or null save inputs must safely fall back to clean initial state'
    );

    // Max-Cap Stress Test (3 full clusters x 6 buildings x 8 units + 10 wreckages + 8 injuries with 32-char IDs!)
    let maxCap = createMechanoidClustersState({
      seed: 9999,
      day: 35,
      stockpile: { empShells: 12, mortarShells: 20, components: 40, silver: 4000 },
    });
    for (let c = 1; c <= MAX_MECH_CLUSTERS; c += 1) {
      maxCap = spawnMechanoidCluster(maxCap, {
        id: `mc-cap-${c}`,
        name: `Stress Cluster ${c}`,
        status: 'awakened',
        buildings: [
          'auto_mortar',
          'high_shield',
          'low_shield',
          'psychic_suppressor',
          'defoliator_ship',
          'toxic_spewer',
        ],
        units: [
          'pikeman',
          'pikeman',
          'scyther',
          'scyther',
          'lancer',
          'lancer',
          'centipede_blaster',
          'centipede_blaster',
        ],
      }).state;
    }
    // Reject 4th active cluster cleanly
    const overCap = spawnMechanoidCluster(maxCap, { id: 'mc-cap-4' });
    check(
      !overCap.result.ok && overCap.result.reason === 'cluster_capacity_full',
      'Spawning beyond MAX_MECH_CLUSTERS active clusters must reject cleanly'
    );

    // Populate injuries with 32-char colonist IDs & wreckages
    maxCap = assaultMechanoidCluster(maxCap, {
      clusterId: 'mc-cap-1',
      tactic: 'melee_breach',
      squad: [
        { ...breachSquad[0]!, colonistId: realColonistId1 },
        { ...breachSquad[1]!, colonistId: realColonistId2 },
        { ...breachSquad[2]!, colonistId: realColonistId3 },
      ],
      rounds: 3,
      focusTarget: 'mechs',
    }).state;
    maxCap = stepMechanoidClustersDaily(maxCap, { days: 2 }).state;

    const maxCapSaved = serializeMechanoidClustersForSave(maxCap);
    maxCapBytes = getMechanoidClustersSaveBytes(maxCap);
    const maxCapReloaded = deserializeMechanoidClustersFromSave(maxCapSaved);
    check(
      maxCapBytes < MECHANOID_CLUSTERS_SAVE_MAX_BYTES &&
        maxCapReloaded.clusters.length === MAX_MECH_CLUSTERS &&
        maxCapReloaded.recentInjuries.every((inj) =>
          [realColonistId1, realColonistId2, realColonistId3].includes(inj.colonistId)
        ),
      `Max-cap 3-cluster stress save must stay strictly < 2560 B (got ${maxCapBytes} B) and keep 32-char colonist IDs untruncated`
    );

    // ========================================================================
    // 8B. Edge Validations, EMP Launcher, Combined Arms, Unnerfed Lethal Risk,
    //     Multi-Day Stepper, Stacking Auras & Full-Lifecycle Determinism
    // ========================================================================
    // Input validation guards (missing cluster, empty squad, 0 mortar shells, missing wreckage)
    const missingClusterEmp = fireEmpStrikeOnCluster(state, {
      clusterId: 'no-such-cluster',
      deliveryMode: 'emp_shell',
    });
    check(
      !missingClusterEmp.result.ok && missingClusterEmp.result.reason === 'cluster_not_found',
      'EMP strike on missing cluster ID must reject cleanly with cluster_not_found'
    );
    const missingClusterAssault = assaultMechanoidCluster(state, {
      clusterId: 'no-such-cluster',
      tactic: 'direct_gunfire',
      squad: rangedSquad,
    });
    check(
      !missingClusterAssault.result.ok &&
        missingClusterAssault.result.reason === 'cluster_not_found',
      'Assault on missing cluster ID must reject cleanly with cluster_not_found'
    );
    const emptySquadFail = assaultMechanoidCluster(heavy, {
      clusterId: 'cluster_heavy_alpha_17670635271',
      tactic: 'direct_gunfire',
      squad: [],
    });
    check(
      !emptySquadFail.result.ok && emptySquadFail.result.reason === 'empty_assault_squad',
      'Direct gunfire assault with empty squad must reject cleanly'
    );
    const zeroMortarFail = assaultMechanoidCluster(heavy, {
      clusterId: 'cluster_heavy_alpha_17670635271',
      tactic: 'mortar_barrage',
      mortarShellsToFire: 0,
    });
    check(
      !zeroMortarFail.result.ok && zeroMortarFail.result.reason === 'no_mortar_shells_specified',
      'Mortar barrage with 0 shells requested must reject cleanly'
    );
    const missingWreckFail = disassembleMechWreckage(state, {
      wreckageId: 'wrk-nonexistent',
      craftingSkill: 10,
    });
    check(
      !missingWreckFail.result.ok && missingWreckFail.result.reason === 'wreckage_not_found',
      'Disassembly on missing wreckage ID must reject cleanly'
    );

    // sanitizeId boundary checks (<=32 preserved, >32 capped, unsafe chars stripped)
    const over32 = 'col_1234567890_abcdefghij_1234567890_EXTRA';
    check(
      sanitizeId(over32, 'fb', 32).length === 32 &&
        sanitizeId('bad id!@#col_99', 'fb', 32) === 'badidcol_99' &&
        sanitizeId('   ', 'fallback_id_123456789012', 32) === 'fallback_id_123456789012',
      'sanitizeId must cap at 32 chars, strip invalid punctuation, and fall back on blank input'
    );

    // EMP Launcher Volley on dormant cluster: wakes via emp_provocation, pops both shields, applies 1.25-day stun, targeted subset respected
    let launcherState = createMechanoidClustersState({
      seed: 6411,
      day: 10,
      stockpile: { empShells: 0, mortarShells: 4, components: 10, silver: 400 },
      clusters: [
        {
          id: 'mc-launcher-target',
          name: 'Relay Spire',
          status: 'dormant',
          hasProximityActivator: true,
          proximityRadiusTiles: 8,
          hasCountdownActivator: true,
          countdownDaysRemaining: 5,
          buildings: ['high_shield', 'low_shield', 'auto_mortar'],
          units: [
            { id: 'u-pike-1', type: 'pikeman' },
            { id: 'u-scythe-2', type: 'scyther' },
          ],
        },
      ],
    });
    const empLaunch = fireEmpStrikeOnCluster(launcherState, {
      clusterId: 'mc-launcher-target',
      deliveryMode: 'emp_launcher',
      shooterColonistId: realColonistId2,
      shooterName: 'Kira',
      targetUnitIds: ['u-pike-1'],
    });
    launcherState = empLaunch.state;
    check(
      empLaunch.result.ok &&
        empLaunch.result.wokeCluster &&
        launcherState.clusters[0]!.status === 'awakened' &&
        launcherState.clusters[0]!.wakeReason === 'emp_provocation' &&
        empLaunch.result.highShieldsPopped === 1 &&
        empLaunch.result.lowShieldsPopped === 1 &&
        empLaunch.result.autoMortarsPaused === 1,
      'EMP Launcher Volley on dormant cluster must wake it (emp_provocation), pop both shields, and pause auto-mortar'
    );
    const targetedPike = launcherState.clusters[0]!.units.find((u) => u.id === 'u-pike-1')!;
    const untargetedScythe = launcherState.clusters[0]!.units.find((u) => u.id === 'u-scythe-2')!;
    check(
      targetedPike.empStunDays === 1.25 &&
        targetedPike.empAdaptedUntilDay === 14.25 &&
        untargetedScythe.empStunDays === 0 &&
        untargetedScythe.empAdaptedUntilDay === 0,
      'EMP Launcher targeted strike must apply 1.25d stun & adaptation only to targeted unit'
    );
    const launcherStep1 = stepMechanoidClustersDaily(launcherState, { days: 1 });
    check(
      launcherStep1.state.clusters[0]!.units.find((u) => u.id === 'u-pike-1')!.empStunDays === 0.25 &&
        launcherStep1.report.autoMortarsPausedByEmp === 1,
      'EMP Launcher 1.25d stun must leave 0.25d stun remaining after +1 day step'
    );
    const launcherStep2 = stepMechanoidClustersDaily(launcherStep1.state, { days: 1 });
    check(
      launcherStep2.state.clusters[0]!.units.find((u) => u.id === 'u-pike-1')!.empStunDays === 0 &&
        launcherStep2.state.clusters[0]!.units.find((u) => u.id === 'u-pike-1')!.empStunUntilDay === 0,
      'EMP stun must clear cleanly to 0 after 2 daily steps'
    );

    // Combined Arms Assault (mortar shells + mixed ranged/melee squad)
    const combinedRes = assaultMechanoidCluster(launcherState, {
      clusterId: 'mc-launcher-target',
      tactic: 'combined_arms',
      mortarShellsToFire: 2,
      squad: breachSquad,
      rounds: 2,
      focusTarget: 'structures',
    });
    check(
      combinedRes.result.ok &&
        combinedRes.result.tactic === 'combined_arms' &&
        combinedRes.result.mortarShellsSpent === 2 &&
        combinedRes.state.stockpile.mortarShells === launcherState.stockpile.mortarShells - 2 &&
        combinedRes.result.highShieldBlockedDamage === 0 &&
        combinedRes.result.damageDealtToBuildings > 0,
      'Combined Arms Assault after EMP must spend 2 mortar shells and penetrate directly onto cluster structures'
    );

    // Unnerfed Lethal Casualty Verification: unarmored low-HP colonists rushing active Lancer + Scyther + Centipede MUST take downed/fatal casualties!
    const lethalClusterState = createMechanoidClustersState({
      seed: 6422,
      day: 15,
      clusters: [
        {
          id: 'mc-lethal',
          name: 'Crimson Signal Drop',
          status: 'awakened',
          buildings: ['auto_mortar'],
          units: ['scyther', 'lancer', 'centipede_blaster', 'lancer'],
        },
      ],
    });
    const unarmoredSquad: AssaultSquadMemberInput[] = [
      {
        colonistId: realColonistId1,
        name: 'Recruit One',
        meleeSkill: 3,
        weaponDamage: 12,
        weaponArmorPenetration: 0.1,
        armorSharp: 0.05,
        armorBlunt: 0.05,
        armorHeat: 0.05,
        hp: 45,
        isMelee: true,
      },
      {
        colonistId: realColonistId2,
        name: 'Recruit Two',
        meleeSkill: 3,
        weaponDamage: 12,
        weaponArmorPenetration: 0.1,
        armorSharp: 0.05,
        armorBlunt: 0.05,
        armorHeat: 0.05,
        hp: 45,
        isMelee: true,
      },
    ];
    const lethalRes = assaultMechanoidCluster(lethalClusterState, {
      clusterId: 'mc-lethal',
      tactic: 'melee_breach',
      squad: unarmoredSquad,
      rounds: 4,
      focusTarget: 'mechs',
    });
    check(
      lethalRes.result.ok &&
        lethalRes.result.colonistsDowned >= 1 &&
        (lethalRes.result.colonistsKilled >= 1 || lethalRes.result.totalColonistDamageTaken >= 40) &&
        lethalRes.result.colonistOutcomes.some((o) => o.downed || o.killed),
      'Unarmored colonists rushing 4 unstunned mechanoids must suffer authentic downed/fatal casualties (zero enemy nerfs!)'
    );

    // Multi-Day Stepper (3 days) with colonistApproaches proximity breach + Auto-Mortar + Defoliator + Toxic Spewer
    const multiDayStart = createMechanoidClustersState({
      seed: 6433,
      day: 20,
      clusters: [
        {
          id: 'mc-multi-day',
          name: 'Shattered Relay Cluster',
          status: 'dormant',
          hasProximityActivator: true,
          proximityRadiusTiles: 10,
          hasCountdownActivator: false,
          buildings: ['auto_mortar', 'defoliator_ship', 'toxic_spewer'],
          units: ['pikeman'],
        },
      ],
    });
    const multiDayStep = stepMechanoidClustersDaily(multiDayStart, {
      days: 3,
      colonistApproaches: [
        {
          colonistId: realColonistId3,
          colonistName: 'Maren',
          distanceTiles: 6,
        },
      ],
    });
    check(
      multiDayStep.report.startDay === 20 &&
        multiDayStep.report.endDay === 23 &&
        multiDayStep.report.daysAdvanced === 3 &&
        multiDayStep.report.wokenClusterIds.includes('mc-multi-day'),
      '3-day daily step with colonistApproaches inside radius must wake cluster on day 1 and advance day 20 -> 23'
    );
    check(
      multiDayStep.report.autoMortarImpacts.length === 3 &&
        multiDayStep.report.totalColonyStructureDamage === AUTO_MORTAR_STRUCTURAL_DAMAGE * 3,
      `3-day awakened Auto-Mortar must fire 3 shells dealing ${AUTO_MORTAR_STRUCTURAL_DAMAGE * 3} damage (got ${multiDayStep.report.autoMortarImpacts.length} shells)`
    );
    check(
      multiDayStep.report.defoliatorExpansions.length === 3 &&
        multiDayStep.report.effects.maxDefoliatorRadiusTiles ===
          DEFOLIATOR_INITIAL_RADIUS_TILES + DEFOLIATOR_DAILY_EXPANSION_TILES * 3 &&
        multiDayStep.report.toxicSmogAddedPct === TOXIC_SPEWER_DAILY_SMOG_PCT * 3,
      '3-day step must expand Defoliator by exactly +7.5 tiles (4.0 -> 11.5) and accumulate 3x Toxic Spewer smog'
    );

    // Multiple Psychic Suppressors stacking cap verification (-70% consciousness cap, -20 mood cap)
    const doubleSupState = createMechanoidClustersState({
      seed: 6444,
      day: 25,
      clusters: [
        { id: 'sup-1', status: 'dormant', buildings: ['psychic_suppressor'], units: ['pikeman'] },
        { id: 'sup-2', status: 'dormant', buildings: ['psychic_suppressor'], units: ['pikeman'] },
      ],
    });
    const doubleSupEffects = computeColonyClusterEffects(doubleSupState);
    check(
      doubleSupEffects.consciousnessPenaltyPct === 70 &&
        doubleSupEffects.workSpeedMultiplier === 0.3 &&
        doubleSupEffects.moodPenalty === -20,
      'Two active Psychic Suppressors must stack unnerfed to -70% work penalty (0.3x mult) and -20 mood'
    );

    // Verify ALL 4 mechanoid types individually disassemble cleanly with exact tooling deduction
    let allFourDisState = state;
    const scytherW = allFourDisState.wreckages.find(
      (w) => w.unitType === 'scyther' && !w.disassembled
    )!;
    const lancerW = allFourDisState.wreckages.find(
      (w) => w.unitType === 'lancer' && !w.disassembled
    )!;
    const disScythe = disassembleMechWreckage(allFourDisState, {
      wreckageId: scytherW.id,
      crafterName: 'Kira',
      craftingSkill: 12,
      hasMachiningTable: true,
    });
    allFourDisState = disScythe.state;
    const disLancer = disassembleMechWreckage(allFourDisState, {
      wreckageId: lancerW.id,
      crafterName: 'Maren',
      craftingSkill: 14,
      hasMachiningTable: true,
    });
    allFourDisState = disLancer.state;
    check(
      disScythe.result.ok &&
        disScythe.result.toolingCostSilver === MECHANOID_UNIT_CATALOG.scyther.salvage.disassemblyToolingSilver &&
        disScythe.result.arbitrageAudit?.valid === true &&
        disScythe.result.yield.steel <= MECHANOID_UNIT_CATALOG.scyther.salvage.maxSteel,
      'Scyther wreckage disassembly must deduct exact tooling silver and satisfy zero-arbitrage audit'
    );
    check(
      disLancer.result.ok &&
        disLancer.result.toolingCostSilver === MECHANOID_UNIT_CATALOG.lancer.salvage.disassemblyToolingSilver &&
        disLancer.result.arbitrageAudit?.valid === true &&
        disLancer.result.yield.steel <= MECHANOID_UNIT_CATALOG.lancer.salvage.maxSteel,
      'Lancer wreckage disassembly must deduct exact tooling silver and satisfy zero-arbitrage audit'
    );

    // Cleared cluster eviction when spawning a new cluster at MAX_MECH_CLUSTERS
    let evictTest = createMechanoidClustersState({
      seed: 6455,
      day: 30,
      clusters: [
        { id: 'ev-1', status: 'awakened', buildings: ['low_shield'], units: ['pikeman'] },
        { id: 'ev-2', status: 'dormant', buildings: ['auto_mortar'], units: ['scyther'] },
        { id: 'ev-3', status: 'dormant', buildings: ['toxic_spewer'], units: ['lancer'] },
      ],
    });
    for (let i = 0; i < 6; i += 1) {
      if (evictTest.clusters[0]!.status === 'cleared') break;
      evictTest = assaultMechanoidCluster(evictTest, {
        clusterId: 'ev-1',
        tactic: 'melee_breach',
        squad: breachSquad,
        rounds: 4,
      }).state;
    }
    const postEvictSpawn = spawnMechanoidCluster(evictTest, {
      id: 'ev-4',
      name: 'Fresh Hive Drop',
      status: 'dormant',
    });
    check(
      postEvictSpawn.result.ok &&
        postEvictSpawn.state.clusters.length === MAX_MECH_CLUSTERS &&
        postEvictSpawn.state.clusters.some((c) => c.id === 'ev-4') &&
        !postEvictSpawn.state.clusters.some((c) => c.id === 'ev-1'),
      'Spawning a new cluster at capacity must evict a cleared cluster cleanly'
    );

    // Full-Lifecycle Determinism Twin Test (spawn -> wake -> EMP -> assault -> step -> disassemble -> save)
    const runLifecycle = (): { saved: string; digestHead: string } => {
      let s = createMechanoidClustersState({
        seed: 77777,
        day: 12,
        stockpile: { empShells: 3, mortarShells: 4, components: 10, silver: 500 },
      });
      s = spawnMechanoidCluster(s, {
        id: 'det-cluster-1',
        status: 'dormant',
        buildings: ['auto_mortar', 'high_shield', 'low_shield', 'psychic_suppressor', 'defoliator_ship', 'toxic_spewer'],
        units: ['pikeman', 'scyther', 'lancer', 'centipede_blaster'],
      }).state;
      s = checkClusterProximityWake(s, {
        colonistId: realColonistId1,
        colonistName: 'Vance',
        distanceTiles: 5,
      }).state;
      s = fireEmpStrikeOnCluster(s, {
        clusterId: 'det-cluster-1',
        deliveryMode: 'emp_shell',
        shooterName: 'Vance',
      }).state;
      s = assaultMechanoidCluster(s, {
        clusterId: 'det-cluster-1',
        tactic: 'combined_arms',
        mortarShellsToFire: 2,
        squad: breachSquad,
        rounds: 3,
      }).state;
      s = stepMechanoidClustersDaily(s, { days: 2 }).state;
      if (s.wreckages[0]) {
        s = disassembleMechWreckage(s, {
          wreckageId: s.wreckages[0].id,
          crafterName: 'Kira',
          craftingSkill: 14,
        }).state;
      }
      return {
        saved: serializeMechanoidClustersForSave(s),
        digestHead: getMechanoidClustersDigest(s).headline,
      };
    };
    const twin1 = runLifecycle();
    const twin2 = runLifecycle();
    check(
      twin1.saved === twin2.saved && twin1.digestHead === twin2.digestHead,
      'Full lifecycle simulation with identical seed must produce byte-for-byte identical compact save & digest'
    );

    // ========================================================================
    // 9. Plain-English Telemetry Digest & Zero Raw snake_case Audit
    // ========================================================================
    const digest = getMechanoidClustersDigest(heavy);
    check(
      digest.headline.includes('Mechanoid Hives & Clusters') &&
        digest.alerts.some((a) => a.includes('Psychic Suppressor') && a.includes('-35%')) &&
        digest.alerts.some((a) => a.includes('Defoliator Ship Part') && a.includes('+2.5 tiles/day')) &&
        digest.alerts.some((a) => a.includes('Toxic Spewer')) &&
        digest.alerts.some((a) => a.includes('EMP-adapted')) &&
        digest.clusterLines.length === 2 &&
        digest.injuryLines.length > 0 &&
        digest.recentChronicle.length > 0,
      'Plain-English digest must surface headline, all active cluster alerts, cluster lines, injuries, and chronicle'
    );

    const allUserFacingStrings: string[] = [
      digest.headline,
      digest.threatSummary,
      digest.auraSummary,
      digest.empSummary,
      digest.salvageSummary,
      ...digest.alerts,
      ...digest.clusterLines,
      ...digest.wreckageLines,
      ...digest.injuryLines,
      ...digest.recentChronicle,
      ...CLUSTER_STATUSES.map((s) => CLUSTER_STATUS_LABELS[s]),
      ...CLUSTER_WAKE_REASONS.map((r) => CLUSTER_WAKE_REASON_LABELS[r]),
      ...ASSAULT_TACTICS.map((t) => ASSAULT_TACTIC_LABELS[t]),
      CLUSTER_ACTIVATOR_LABELS.proximity_activator,
      CLUSTER_ACTIVATOR_LABELS.countdown_activator,
      ...CLUSTER_BUILDING_TYPES.flatMap((id) => [
        CLUSTER_BUILDING_CATALOG[id].label,
        CLUSTER_BUILDING_CATALOG[id].description,
      ]),
      ...MECHANOID_UNIT_TYPES.flatMap((id) => [
        MECHANOID_UNIT_CATALOG[id].label,
        MECHANOID_UNIT_CATALOG[id].roleLabel,
        MECHANOID_UNIT_CATALOG[id].weaponLabel,
        MECHANOID_UNIT_CATALOG[id].description,
      ]),
      ...EMP_DELIVERY_MODES.flatMap((id) => [
        EMP_DELIVERY_CATALOG[id].label,
        EMP_DELIVERY_CATALOG[id].description,
      ]),
      ...SALVAGE_MATERIAL_IDS.flatMap((id) => [
        SALVAGE_MATERIAL_CATALOG[id].label,
        SALVAGE_MATERIAL_CATALOG[id].description,
        computeSalvageMarketQuote(id, 5, 10).summary,
      ]),
      spawnDormant.result.summary,
      proxBreach.result.summary,
      day12Step.report.summary,
      day13Step.report.summary,
      day14Step.report.summary,
      emp1.result.summary,
      empCheeseSameDay.result.summary,
      bloodiedAssault.result.summary,
      disCent.result.summary,
      brokeEmp.result.summary,
      brokeDis.result.summary,
    ];

    const snakeLeaks = allUserFacingStrings.filter((str) => SNAKE_CASE_REGEX.test(str));
    check(
      snakeLeaks.length === 0,
      `0 raw snake_case tokens allowed in any user-facing label/chronicle/digest/summary (leaked: ${snakeLeaks.slice(0, 3).join(' | ')})`
    );

    const sanitizedCheck = sanitizePlainEnglishLabel(
      'centipede_blaster_psychic_suppressor',
      'Fallback'
    );
    check(
      sanitizedCheck === 'Centipede Blaster Psychic Suppressor' &&
        !SNAKE_CASE_REGEX.test(sanitizedCheck),
      `sanitizePlainEnglishLabel must cleanly convert raw snake_case (got "${sanitizedCheck}")`
    );

    // ========================================================================
    // 10. Static Purity & Determinism Audit (0 Math.random, 0 UI/Bridge imports)
    // ========================================================================
    const srcPath = path.resolve(
      process.cwd(),
      'src/game/systems/rimworldMechanoidClusters.ts'
    );
    const srcText = fs.readFileSync(srcPath, 'utf8');
    const forbiddenRng = ['Math', 'random'].join('.');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    check(
      !srcText.includes(forbiddenRng),
      'Static audit: 0 Math.random() allowed in rimworldMechanoidClusters.ts'
    );
    check(
      !srcText.includes(forbiddenBridge),
      'Static audit: 0 liveRuntimeBridge imports allowed in standalone core'
    );
    check(
      !srcText.includes("from 'react'") && !srcText.includes('from "react"'),
      'Static audit: 0 React/UI imports allowed in standalone core'
    );
  } finally {
    Math.random = originalRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (dormant->proximity/countdown wake, 6 cluster structures Auto-Mortar/High+Low Shield/Psychic Suppressor -35% -10 mood/Defoliator +2.5t/d/Toxic Spewer, 4 mech units Pikeman/Scyther/Lancer/Centipede Blaster + 3-band armor, EMP shield pop/mortar pause/stun + EMP adaptation anti-cheese, squad assault with real wound risk + 32-char uid(col) IDs, paid zero-arbitrage salvage disassembly, lossless save ${heavyBytes}B / max-cap ${maxCapBytes}B < 2.5KB, 0 Math.random, 0 raw snake_case)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 6).join(' | ')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave64MechanoidClustersCore'));

if (isDirectRun) {
  const res = runWave64MechanoidClustersCoreTests();
  console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave64MechanoidClustersCore]: ${res.summary}`);
  if (!res.passed) {
    process.exit(1);
  }
}
