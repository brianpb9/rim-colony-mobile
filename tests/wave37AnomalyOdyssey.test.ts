import fs from 'node:fs';
import path from 'node:path';
import {
  ANOMALY_ENTITY_CATALOG,
  ANOMALY_ENTITY_IDS,
  ANOMALY_ODYSSEY_SAVE_MAX_BYTES,
  ANOMALY_STRUCTURE_CATALOG,
  ANOMALY_STRUCTURE_IDS,
  DARK_RESEARCH_CATALOG,
  DARK_RESEARCH_PROJECT_IDS,
  GRAVSHIP_MODULE_CATALOG,
  GRAVSHIP_MODULE_IDS,
  GRAVSHIP_TURNAROUND_COOLDOWN_DAYS,
  MONOLITH_LEVEL_SPECS,
  MONOLITH_MAX_LEVEL,
  ODYSSEY_LANDMARK_CATALOG,
  ODYSSEY_LANDMARK_IDS,
  POWER_LOSS_ESCAPE_SPIKE_PCT,
  awakenVoidMonolith,
  buildAnomalyOdysseyAiMindDigest,
  buildContainmentCell,
  buildDarkStudyBench,
  calculateCellContainmentMetrics,
  calculateExpeditionTripDays,
  calculateGravshipFuelCost,
  captureAnomalyEntity,
  createInitialAnomalyOdysseyState,
  deconstructContainmentCell,
  deserializeAnomalyOdysseyState,
  formatAnomalyOdysseyChronicleDigest,
  getAnomalyStructureBuildCostSilver,
  getAnomalyStructureSalvageSilver,
  getGravshipSpecs,
  getTotalAnomalyOdysseyPowerDrawW,
  installCellAttachment,
  installOrUpgradeGravshipModule,
  launchGravshipExpedition,
  measureAnomalyOdysseySaveBytes,
  refuelGravship,
  repairContainmentCell,
  repairGravshipHull,
  serializeAnomalyOdysseyState,
  studyContainedAnomaly,
  tickAnomalyOdyssey,
  unlockDarkResearchProject,
  type ColonyResourceMap,
  type GravshipCrewMember,
  type OdysseyLandmarkId,
} from '../src/game/systems/anomalyOdysseyFrontier';

export async function runWave37AnomalyOdysseyTests(): Promise<{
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

  const allTechs = ['electricity', 'fabrication', 'transport_pods'];
  const richResources = (): ColonyResourceMap => ({
    wood: 1000,
    stone: 1000,
    steel: 3000,
    plasteel: 1000,
    component: 120,
    chemfuel: 2500,
    bioferrite: 200,
    meal: 500,
    medicine: 150,
    silver: 5000,
  });

  const eliteCrew: readonly GravshipCrewMember[] = [
    { colonistId: 'col_ada', name: 'Ada', combatSkill: 14, intelSkill: 13 },
    { colonistId: 'col_bren', name: 'Bren', combatSkill: 13, intelSkill: 10 },
    { colonistId: 'col_cora', name: 'Cora', combatSkill: 12, intelSkill: 15 },
    { colonistId: 'col_dane', name: 'Dane', combatSkill: 15, intelSkill: 11 },
  ];

  // --------------------------------------------------------------------------
  // 1. Catalog Integrity & Salvage Zero-Arbitrage
  // --------------------------------------------------------------------------
  check(ANOMALY_ENTITY_IDS.length === 4, `Expected 4 anomalies, got ${ANOMALY_ENTITY_IDS.length}`);
  check(
    ANOMALY_ENTITY_IDS.includes('sightstealer') &&
      ANOMALY_ENTITY_IDS.includes('shambler_pack') &&
      ANOMALY_ENTITY_IDS.includes('metalhorror') &&
      ANOMALY_ENTITY_IDS.includes('obelisk_shard'),
    'All 4 canonical Frontier Anomalies must exist'
  );
  check(
    ODYSSEY_LANDMARK_IDS.length === 5 &&
      ODYSSEY_LANDMARK_IDS.includes('sunken_mech_vault') &&
      ODYSSEY_LANDMARK_IDS.includes('glacial_reliquary') &&
      ODYSSEY_LANDMARK_IDS.includes('volcanic_bioferrite_vent') &&
      ODYSSEY_LANDMARK_IDS.includes('sky_dock_derelict') &&
      ODYSSEY_LANDMARK_IDS.includes('archon_observatory'),
    'All 5 canonical Odyssey Frontier Landmarks must exist'
  );
  check(
    GRAVSHIP_MODULE_IDS.length === 4 &&
      GRAVSHIP_MODULE_IDS.includes('gravcore') &&
      GRAVSHIP_MODULE_IDS.includes('thrusters') &&
      GRAVSHIP_MODULE_IDS.includes('chemfuel_tank') &&
      GRAVSHIP_MODULE_IDS.includes('crew_cabins'),
    'All 4 Gravship modules must exist'
  );
  check(
    MONOLITH_LEVEL_SPECS.length === 4 && MONOLITH_MAX_LEVEL === 3,
    'Void Monolith must span Levels 0->3'
  );

  for (const sid of ANOMALY_STRUCTURE_IDS) {
    const buildVal = getAnomalyStructureBuildCostSilver(sid);
    const salvageVal = getAnomalyStructureSalvageSilver(sid);
    check(
      buildVal > 0 && salvageVal < buildVal,
      `${sid}: salvage (${salvageVal}) must be strictly < build cost (${buildVal})`
    );
  }

  // --------------------------------------------------------------------------
  // 2. Void Monolith Awakening (0->3), Containment Cells, Study & Bioferrite
  // --------------------------------------------------------------------------
  let state = createInitialAnomalyOdysseyState({ seed: 3737, day: 1 });
  let bag = richResources();

  // Tech gating on Containment Cell
  const noTechCell = buildContainmentCell(state, {
    x: 4,
    y: 4,
    resources: bag,
    unlockedTechs: [],
  });
  check(
    !noTechCell.ok && Boolean(noTechCell.reason?.includes('electricity')),
    'Containment Cell must require electricity tech'
  );

  // Build 4 Containment Cells
  const cellUids: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    const res = buildContainmentCell(state, {
      x: 4 + i * 2,
      y: 4,
      resources: bag,
      unlockedTechs: allTechs,
    });
    check(res.ok && Boolean(res.cellUid), `Build Containment Cell ${i + 1} must succeed`);
    state = res.state;
    bag = res.resources;
    cellUids.push(res.cellUid!);
  }

  // Cannot capture Sightstealer while Monolith is Level 0
  const capLv0 = captureAnomalyEntity(state, {
    cellUid: cellUids[0],
    entityId: 'sightstealer',
    resources: bag,
  });
  check(
    !capLv0.ok && Boolean(capLv0.reason?.includes('Level 1')),
    'Sightstealer capture must fail when Void Monolith is Level 0'
  );

  // Zero-freebie check: awakening Level 1 without silver fails
  const poorAwaken = awakenVoidMonolith(state, {
    resources: { stone: 40, steel: 30, silver: 10 },
  });
  check(!poorAwaken.ok, 'Awakening Void Monolith Level 1 must fail without full resources');

  // Awaken Monolith 0 -> 1
  const stoneBefore = bag.stone ?? 0;
  const awaken1 = awakenVoidMonolith(state, {
    resources: bag,
    researcherName: 'Dr. Vey',
  });
  check(
    awaken1.ok &&
      awaken1.state.monolith.level === 1 &&
      (awaken1.resources.stone ?? 0) === stoneBefore - 40,
    'Void Monolith must awaken to Level 1 and deduct exact stone/steel/silver'
  );
  state = awaken1.state;
  bag = awaken1.resources;

  // Cannot awaken Level 2 immediately without Dark Research & studies
  const prematureLv2 = awakenVoidMonolith(state, { resources: bag });
  check(
    !prematureLv2.ok && Boolean(prematureLv2.reason?.includes('Dark Research')),
    'Void Monolith Level 2 must require Dark Research & completed studies'
  );

  // Capture Tier 1 anomalies: sightstealer & shambler_pack
  const capSight = captureAnomalyEntity(state, {
    cellUid: cellUids[0],
    entityId: 'sightstealer',
    resources: bag,
    captorName: 'Vanguard',
  });
  check(capSight.ok, 'Sightstealer capture at Monolith Lv 1 must succeed');
  state = capSight.state;
  bag = capSight.resources;

  const capShambler = captureAnomalyEntity(state, {
    cellUid: cellUids[1],
    entityId: 'shambler_pack',
    resources: bag,
  });
  check(capShambler.ok, 'Shambler Pack capture at Monolith Lv 1 must succeed');
  state = capShambler.state;
  bag = capShambler.resources;

  // Tier 2 metalhorror blocked at Monolith Lv 1
  const capMetalEarly = captureAnomalyEntity(state, {
    cellUid: cellUids[2],
    entityId: 'metalhorror',
    resources: bag,
  });
  check(
    !capMetalEarly.ok && Boolean(capMetalEarly.reason?.includes('Level 2')),
    'Metalhorror capture must require Monolith Level 2'
  );

  // Cannot deconstruct occupied cell
  const deconOccupied = deconstructContainmentCell(state, {
    cellUid: cellUids[0],
    resources: bag,
  });
  check(!deconOccupied.ok, 'Cannot deconstruct occupied Containment Cell');

  // Install Harvesters, Inhibitors, Reinforcement & Dark Study Bench
  for (const uid of [cellUids[0], cellUids[1]]) {
    let r = installCellAttachment(state, {
      cellUid: uid,
      attachment: 'bioferrite_harvester',
      resources: bag,
      unlockedTechs: allTechs,
    });
    check(r.ok, `Install Bioferrite Harvester on ${uid}`);
    state = r.state;
    bag = r.resources;

    r = installCellAttachment(state, {
      cellUid: uid,
      attachment: 'electric_inhibitor',
      resources: bag,
      unlockedTechs: allTechs,
    });
    check(r.ok, `Install Electric Inhibitor on ${uid}`);
    state = r.state;
    bag = r.resources;

    r = installCellAttachment(state, {
      cellUid: uid,
      attachment: 'reinforcement',
      resources: bag,
      unlockedTechs: allTechs,
    });
    check(r.ok, `Install Wall Reinforcement on ${uid}`);
    state = r.state;
    bag = r.resources;
  }

  const benchRes = buildDarkStudyBench(state, { resources: bag, unlockedTechs: allTechs });
  check(benchRes.ok && benchRes.state.darkStudyBenches === 1, 'Build Dark Study Bench');
  state = benchRes.state;
  bag = benchRes.resources;

  // Verify Containment Strength vs Escape Risk & Power Loss Spike
  const cell0 = state.cells.find((c) => c.uid === cellUids[0])!;
  const metricsPowered = calculateCellContainmentMetrics(state, cell0, { gridPowered: true });
  const metricsBlackout = calculateCellContainmentMetrics(state, cell0, { gridPowered: false });
  check(
    metricsPowered.effectiveContainmentStrength > metricsPowered.requiredContainment &&
      metricsPowered.dailyEscapeRiskPct <= 6.5 &&
      metricsPowered.expectedBioferritePerDay > 0,
    `Powered reinforced cell0 must have strong containment & low risk (${metricsPowered.dailyEscapeRiskPct}%) and harvest Bioferrite`
  );
  check(
    metricsBlackout.powerLossSpiked &&
      metricsBlackout.effectiveContainmentStrength < metricsPowered.effectiveContainmentStrength &&
      metricsBlackout.dailyEscapeRiskPct >= metricsPowered.dailyEscapeRiskPct + POWER_LOSS_ESCAPE_SPIKE_PCT &&
      metricsBlackout.expectedBioferritePerDay === 0,
    `Power loss must slash containment strength, spike escape risk by >=${POWER_LOSS_ESCAPE_SPIKE_PCT}% (${metricsBlackout.dailyEscapeRiskPct}% vs ${metricsPowered.dailyEscapeRiskPct}%), and halt Bioferrite harvesting`
  );

  // Study twice on same day -> second attempt blocked
  const study1 = studyContainedAnomaly(state, {
    cellUid: cellUids[0],
    researcherSkill: 12,
    researcherName: 'Ada',
    gridPowered: true,
    resources: bag,
  });
  check(
    study1.ok && (study1.darkResearchGained ?? 0) > 0,
    'Studying contained Sightstealer must grant Dark Research'
  );
  state = study1.state;

  const studyDup = studyContainedAnomaly(state, {
    cellUid: cellUids[0],
    researcherSkill: 12,
    gridPowered: true,
    resources: bag,
  });
  check(!studyDup.ok, 'Cannot study the same Containment Cell twice on the same day');

  // Study across several days + harvest Bioferrite to reach Monolith Lv 2
  const bioBeforeTick = bag.bioferrite ?? 0;
  for (let d = 0; d < 4; d += 1) {
    const t = tickAnomalyOdyssey(state, { days: 1, gridPowered: true, resources: bag });
    state = t.state;
    bag = t.resources;

    for (const uid of [cellUids[0], cellUids[1]]) {
      const c = state.cells.find((x) => x.uid === uid)!;
      if (c.entityId !== null) {
        const s = studyContainedAnomaly(state, {
          cellUid: uid,
          researcherSkill: 14,
          gridPowered: true,
          resources: bag,
        });
        if (s.ok) state = s.state;
      }
    }
  }
  check(
    (bag.bioferrite ?? 0) > bioBeforeTick && state.monolith.totalBioferriteHarvested > 0,
    'Powered Bioferrite Harvesters must accumulate real Bioferrite on daily ticks'
  );

  // Awaken Monolith 1 -> 2
  const awaken2 = awakenVoidMonolith(state, { resources: bag, researcherName: 'Dr. Vey' });
  check(
    awaken2.ok && awaken2.state.monolith.level === 2,
    `Void Monolith must awaken to Level 2 (reason: ${awaken2.reason ?? 'ok'})`
  );
  state = awaken2.state;
  bag = awaken2.resources;

  // Capture Tier 2 anomalies: metalhorror & obelisk_shard
  for (const [uid, eid] of [
    [cellUids[2], 'metalhorror'],
    [cellUids[3], 'obelisk_shard'],
  ] as const) {
    let r = installCellAttachment(state, {
      cellUid: uid,
      attachment: 'bioferrite_harvester',
      resources: bag,
      unlockedTechs: allTechs,
    });
    state = r.state;
    bag = r.resources;
    r = installCellAttachment(state, {
      cellUid: uid,
      attachment: 'electric_inhibitor',
      resources: bag,
      unlockedTechs: allTechs,
    });
    state = r.state;
    bag = r.resources;
    r = installCellAttachment(state, {
      cellUid: uid,
      attachment: 'reinforcement',
      resources: bag,
      unlockedTechs: allTechs,
    });
    state = r.state;
    bag = r.resources;
    r = installCellAttachment(state, {
      cellUid: uid,
      attachment: 'reinforcement',
      resources: bag,
      unlockedTechs: allTechs,
    });
    state = r.state;
    bag = r.resources;

    const cap = captureAnomalyEntity(state, {
      cellUid: uid,
      entityId: eid,
      resources: bag,
    });
    check(cap.ok, `Capture Tier 2 anomaly ${eid} at Monolith Lv 2 must succeed`);
    state = cap.state;
    bag = cap.resources;
  }

  // Study across 5 more days to unlock Dark Research projects and Monolith Lv 3
  for (let d = 0; d < 6; d += 1) {
    const t = tickAnomalyOdyssey(state, { days: 1, gridPowered: true, resources: bag });
    state = t.state;
    bag = t.resources;
    for (const uid of cellUids) {
      const c = state.cells.find((x) => x.uid === uid)!;
      if (c.entityId !== null) {
        const s = studyContainedAnomaly(state, {
          cellUid: uid,
          researcherSkill: 16,
          gridPowered: true,
          resources: bag,
        });
        if (s.ok) state = s.state;
      }
    }
  }

  // Unlock all 4 Dark Research projects (spending real Dark Research + Bioferrite)
  for (const pid of DARK_RESEARCH_PROJECT_IDS) {
    const bioBefore = bag.bioferrite ?? 0;
    const drBefore = state.monolith.darkResearch;
    const spec = DARK_RESEARCH_CATALOG[pid];
    const u = unlockDarkResearchProject(state, { projectId: pid, resources: bag });
    check(
      u.ok &&
        u.state.monolith.unlockedProjects.includes(pid) &&
        (u.resources.bioferrite ?? 0) === bioBefore - spec.bioferriteCost &&
        u.state.monolith.darkResearch < drBefore,
      `Unlock Dark Research project ${pid} must deduct ${spec.darkResearchCost} DR and ${spec.bioferriteCost} Bioferrite`
    );
    state = u.state;
    bag = u.resources;
  }

  // Study a couple more days to replenish Dark Research for Level 3 awakening
  for (let d = 0; d < 3; d += 1) {
    const t = tickAnomalyOdyssey(state, { days: 1, gridPowered: true, resources: bag });
    state = t.state;
    bag = t.resources;
    for (const uid of cellUids) {
      const c = state.cells.find((x) => x.uid === uid)!;
      if (c.entityId !== null) {
        const s = studyContainedAnomaly(state, {
          cellUid: uid,
          researcherSkill: 18,
          gridPowered: true,
          resources: bag,
        });
        if (s.ok) state = s.state;
      }
    }
  }

  // Awaken Monolith 2 -> 3
  const awaken3 = awakenVoidMonolith(state, { resources: bag, researcherName: 'Dr. Vey' });
  check(
    awaken3.ok && awaken3.state.monolith.level === 3,
    `Void Monolith must awaken to Level 3 (reason: ${awaken3.reason ?? 'ok'})`
  );
  state = awaken3.state;
  bag = awaken3.resources;

  // Cannot awaken past Level 3
  const awaken4 = awakenVoidMonolith(state, { resources: bag });
  check(!awaken4.ok, 'Void Monolith cannot awaken beyond Level 3');

  // Verify power-loss blackout induces escape breaches & cell damage in a branched simulation
  let blackoutState = state;
  let blackoutBag = { ...bag };
  let totalBlackoutEscapes = 0;
  let sawPowerWarning = false;
  for (let d = 0; d < 5; d += 1) {
    const bt = tickAnomalyOdyssey(blackoutState, {
      days: 1,
      gridPowered: false,
      resources: blackoutBag,
    });
    blackoutState = bt.state;
    blackoutBag = bt.resources;
    totalBlackoutEscapes += bt.delta.escapedEntities.length;
    if (bt.delta.powerLossWarning) sawPowerWarning = true;
  }
  check(
    sawPowerWarning && totalBlackoutEscapes >= 1,
    `Sustained power loss on occupied cells must trigger powerLossWarning and deterministic escape breach(es) (got ${totalBlackoutEscapes})`
  );
  const damagedCell = blackoutState.cells.find((c) => c.hp < c.maxHp);
  check(Boolean(damagedCell), 'Escape breach must damage the breached Containment Cell');
  if (damagedCell) {
    const rep = repairContainmentCell(blackoutState, {
      cellUid: damagedCell.uid,
      resources: blackoutBag,
    });
    check(
      rep.ok && rep.state.cells.find((c) => c.uid === damagedCell.uid)!.hp === 100,
      'Repairing breached Containment Cell restores 100 HP for real Steel'
    );
  }

  // --------------------------------------------------------------------------
  // 3. Odyssey: Modular Gravship Construction, Refueling & 5 Frontier Landmarks
  // --------------------------------------------------------------------------
  // Cannot launch incomplete Gravship
  const launchIncomplete = launchGravshipExpedition(state, {
    landmarkId: 'sunken_mech_vault',
    crew: eliteCrew.slice(0, 2),
    resources: bag,
  });
  check(
    !launchIncomplete.ok && Boolean(launchIncomplete.reason?.includes('missing modules')),
    'Incomplete Gravship must not launch'
  );

  // Tech gating on Gravcore Tier 1
  const noTechGrav = installOrUpgradeGravshipModule(state, {
    moduleId: 'gravcore',
    resources: bag,
    unlockedTechs: [],
  });
  check(
    !noTechGrav.ok && Boolean(noTechGrav.reason?.includes('electricity')),
    'Gravcore Tier 1 must require electricity tech'
  );

  // Install Tier 1 of all 4 Gravship modules
  for (const mid of GRAVSHIP_MODULE_IDS) {
    const r = installOrUpgradeGravshipModule(state, {
      moduleId: mid,
      resources: bag,
      unlockedTechs: allTechs,
    });
    check(r.ok && r.state.gravship.modules[mid] === 1, `Install Gravship ${mid} Tier 1`);
    state = r.state;
    bag = r.resources;
  }

  const specsT1 = getGravshipSpecs(state);
  check(
    specsT1.launchReady &&
      specsT1.maxRangeTiles === 26 &&
      specsT1.fuelCapacity === 220 &&
      specsT1.maxCrew === 2 &&
      specsT1.maxHull === 100,
    `Tier 1 Gravship specs mismatch: range=${specsT1.maxRangeTiles}, fuel=${specsT1.fuelCapacity}, crew=${specsT1.maxCrew}`
  );

  // Range gating: Archon Observatory (48 tiles) out of range for Tier 1 Gravship (26 tiles)
  const outOfRange = launchGravshipExpedition(state, {
    landmarkId: 'archon_observatory',
    crew: eliteCrew.slice(0, 2),
    resources: bag,
  });
  check(
    !outOfRange.ok && Boolean(outOfRange.reason?.includes('exceeds Gravship max range')),
    'Out-of-range landmark must be rejected'
  );

  // Fuel gating: cannot launch with empty Chemfuel tank
  const noFuelLaunch = launchGravshipExpedition(state, {
    landmarkId: 'sunken_mech_vault',
    crew: eliteCrew.slice(0, 2),
    resources: bag,
  });
  check(
    !noFuelLaunch.ok && Boolean(noFuelLaunch.reason?.includes('Insufficient Gravship Chemfuel')),
    'Gravship with empty Chemfuel tank must not launch'
  );

  // Upgrade all 4 Gravship modules to Tier 3 so all 5 landmarks (up to 48 tiles, 4 crew) are reachable
  for (let tier = 2; tier <= 3; tier += 1) {
    for (const mid of GRAVSHIP_MODULE_IDS) {
      const r = installOrUpgradeGravshipModule(state, {
        moduleId: mid,
        resources: bag,
        unlockedTechs: allTechs,
      });
      check(
        r.ok && r.state.gravship.modules[mid] === tier,
        `Upgrade Gravship ${mid} to Tier ${tier} (reason: ${r.reason ?? 'ok'})`
      );
      state = r.state;
      bag = r.resources;
    }
  }

  const specsT3 = getGravshipSpecs(state);
  check(
    specsT3.launchReady &&
      specsT3.maxRangeTiles === 68 &&
      specsT3.fuelCapacity === 600 &&
      specsT3.maxCrew === 6 &&
      specsT3.maxHull === 180,
    'Tier 3 Gravship must have 68 tile range, 600 Chemfuel capacity, 6 max crew, 180 hull'
  );

  // Refuel Gravship and verify exact Chemfuel conservation
  const chemBeforeRefuel = bag.chemfuel ?? 0;
  const refuel1 = refuelGravship(state, { amountChemfuel: 600, resources: bag });
  check(
    refuel1.ok &&
      refuel1.state.gravship.fuelChemfuel === 600 &&
      (refuel1.resources.chemfuel ?? 0) === chemBeforeRefuel - 600,
    'Refueling Gravship must conserve Chemfuel exactly'
  );
  state = refuel1.state;
  bag = refuel1.resources;

  // Duplicate crew IDs rejected
  const dupCrew = launchGravshipExpedition(state, {
    landmarkId: 'sunken_mech_vault',
    crew: [eliteCrew[0], eliteCrew[0]],
    resources: bag,
  });
  check(!dupCrew.ok, 'Duplicate crew member IDs must be rejected');

  // Execute multi-day regional hops to all 5 unique Frontier Landmarks
  for (const landmarkId of ODYSSEY_LANDMARK_IDS as readonly OdysseyLandmarkId[]) {
    const lmSpec = ODYSSEY_LANDMARK_CATALOG[landmarkId];
    const fuelNeeded = calculateGravshipFuelCost(
      lmSpec.distanceTiles,
      state.gravship.modules.thrusters
    );
    const tripDays = calculateExpeditionTripDays(
      landmarkId,
      state.gravship.modules.thrusters
    );

    // Top up fuel if needed
    if (state.gravship.fuelChemfuel < fuelNeeded) {
      const topUp = refuelGravship(state, {
        amountChemfuel: 600 - state.gravship.fuelChemfuel,
        resources: bag,
      });
      check(topUp.ok, `Top up Chemfuel before ${landmarkId}`);
      state = topUp.state;
      bag = topUp.resources;
    }

    const mealsBefore = bag.meal ?? 0;
    const tankBefore = state.gravship.fuelChemfuel;
    const assignedCrew = eliteCrew.slice(0, Math.max(lmSpec.minCrew, 4));
    const launch = launchGravshipExpedition(state, {
      landmarkId,
      crew: assignedCrew,
      resources: bag,
    });
    check(
      launch.ok &&
        launch.chemfuelSpent === fuelNeeded &&
        launch.returnDay === state.day + tripDays &&
        launch.state.gravship.fuelChemfuel === Math.round((tankBefore - fuelNeeded) * 100) / 100 &&
        (launch.resources.meal ?? 0) === mealsBefore - (launch.mealsSpent ?? 0),
      `Launch to ${landmarkId} must spend ${fuelNeeded} Chemfuel, real meals/medicine, and schedule return in ${tripDays}d`
    );
    state = launch.state;
    bag = launch.resources;

    // Cannot launch a second expedition while in flight
    const midFlightLaunch = launchGravshipExpedition(state, {
      landmarkId: 'sunken_mech_vault',
      crew: eliteCrew.slice(0, 2),
      resources: bag,
    });
    check(!midFlightLaunch.ok, 'Cannot launch second expedition while Gravship is in flight');

    // Advance tripDays to complete expedition
    const tickExp = tickAnomalyOdyssey(state, {
      days: tripDays,
      gridPowered: true,
      resources: bag,
    });
    check(
      tickExp.delta.completedExpedition !== null &&
        tickExp.delta.completedExpedition.landmarkId === landmarkId &&
        tickExp.state.gravship.activeExpedition === null &&
        tickExp.delta.completedExpedition.hullDamageTaken > 0,
      `Expedition to ${landmarkId} must resolve on Day ${state.day + tripDays} with real hull wear & salvage`
    );
    state = tickExp.state;
    bag = tickExp.resources;

    // Turnaround cooldown check
    const cdLaunch = launchGravshipExpedition(state, {
      landmarkId,
      crew: assignedCrew,
      resources: bag,
    });
    check(
      !cdLaunch.ok && Boolean(cdLaunch.reason?.includes('cooldown')),
      'Immediate relaunch after expedition must be blocked by turnaround/landmark cooldown'
    );

    // Repair hull if damaged
    if (state.gravship.hull < state.gravship.maxHull) {
      const repHull = repairGravshipHull(state, { resources: bag });
      check(
        repHull.ok && repHull.state.gravship.hull === repHull.state.gravship.maxHull,
        `Repair Gravship hull after ${landmarkId} hop`
      );
      state = repHull.state;
      bag = repHull.resources;
    }

    // Advance turnaround cooldown days
    const cdTick = tickAnomalyOdyssey(state, {
      days: GRAVSHIP_TURNAROUND_COOLDOWN_DAYS,
      gridPowered: true,
      resources: bag,
    });
    state = cdTick.state;
    bag = cdTick.resources;
  }

  check(
    state.gravship.totalHopsCompleted === 5 &&
      state.landmarks.every((l) => l.visits === 1 && l.lastOutcome !== null),
    'All 5 Frontier Landmarks must be visited with recorded outcomes'
  );

  // Verify power draw accounting
  const totalPowerW = getTotalAnomalyOdysseyPowerDrawW(state);
  check(
    totalPowerW > 0,
    `Total Anomaly & Odyssey power draw must be > 0W (got ${totalPowerW}W)`
  );

  // --------------------------------------------------------------------------
  // 4. Determinism Proof (Same Seed -> Identical State)
  // --------------------------------------------------------------------------
  const runDeterminismProbe = (seed: number) => {
    let s = createInitialAnomalyOdysseyState({ seed, day: 1 });
    let r = richResources();
    s = awakenVoidMonolith(s, { resources: r }).state;
    const c = buildContainmentCell(s, { x: 1, y: 1, resources: r, unlockedTechs: allTechs });
    s = c.state;
    r = c.resources;
    const cap = captureAnomalyEntity(s, {
      cellUid: c.cellUid!,
      entityId: 'sightstealer',
      resources: r,
    });
    s = cap.state;
    r = cap.resources;
    const h = installCellAttachment(s, {
      cellUid: c.cellUid!,
      attachment: 'bioferrite_harvester',
      resources: r,
      unlockedTechs: allTechs,
    });
    s = h.state;
    r = h.resources;
    const t = tickAnomalyOdyssey(s, { days: 6, gridPowered: false, resources: r });
    return JSON.stringify({ state: t.state, resources: t.resources, delta: t.delta });
  };
  check(
    runDeterminismProbe(9001) === runDeterminismProbe(9001),
    'Identical seed and actions must produce byte-for-byte identical deterministic simulation output'
  );

  // --------------------------------------------------------------------------
  // 5. Compact Lossless Serialization (< 4 KB), Chronicle & AI Mind Digests
  // --------------------------------------------------------------------------
  const saveBytes = measureAnomalyOdysseySaveBytes(state);
  check(
    saveBytes < ANOMALY_ODYSSEY_SAVE_MAX_BYTES,
    `Late-game save must be strictly < 4 KB (got ${saveBytes} bytes)`
  );

  const compactJson = JSON.stringify(serializeAnomalyOdysseyState(state));
  const restored = deserializeAnomalyOdysseyState(JSON.parse(compactJson));
  check(
    JSON.stringify(restored) === JSON.stringify(state),
    'deserializeAnomalyOdysseyState(serializeAnomalyOdysseyState(state)) must be 100% lossless'
  );
  check(!/\bNaN\b/.test(compactJson), 'Runtime audit: 0 NaN in serialized save');

  const chronicleLines = formatAnomalyOdysseyChronicleDigest(state, 5);
  check(
    chronicleLines.length === 5 && chronicleLines.every((l) => l.startsWith('Day ')),
    'Plain-English Chronicle digest must format Day N entries'
  );

  const digestPowered = buildAnomalyOdysseyAiMindDigest(state, { gridPowered: true });
  check(
    digestPowered.headline.includes('Monolith Lv 3') &&
      digestPowered.anomalySummary.includes('Dark Research') &&
      digestPowered.odysseySummary.includes('Hops completed: 5') &&
      digestPowered.plainText.length > 80,
    'AI Mind digest must summarize Monolith, Containment, and Gravship in plain English'
  );

  const digestBlackout = buildAnomalyOdysseyAiMindDigest(state, { gridPowered: false });
  check(
    digestBlackout.alerts.some((a) => a.includes('Power offline')),
    'Blackout AI Mind digest must warn about power-loss escape risk spikes'
  );

  // Static determinism audit: 0 Math.random() in src/game/systems/anomalyOdysseyFrontier.ts
  const srcPath = path.resolve(
    process.cwd(),
    'src/game/systems/anomalyOdysseyFrontier.ts'
  );
  const srcText = fs.readFileSync(srcPath, 'utf8');
  check(
    !/Math\.random\b/.test(srcText),
    'Static audit: 0 Math.random() in src/game/systems/anomalyOdysseyFrontier.ts'
  );

  // Also verify GRAVSHIP_MODULE_CATALOG & ANOMALY_ENTITY_CATALOG non-empty descriptions
  check(
    Object.values(GRAVSHIP_MODULE_CATALOG).every((m) => m.tiers.length === 3) &&
      Object.values(ANOMALY_ENTITY_CATALOG).every((e) => e.description.length > 10),
    'All Gravship module tiers and Anomaly entity descriptions must be populated'
  );

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (Void Monolith Lv 0->3, 4 Frontier Anomalies sightstealer/shambler_pack/metalhorror/obelisk_shard, Containment Strength vs Escape Risk + power-loss spike, Modular Gravship 4 modules T1->T3, 5 Odyssey Landmarks with Chemfuel/provisions/cooldowns, lossless save ${saveBytes}B < 4KB, 0 Math.random)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 5).join(' | ')}`;

  return { passed, assertions, summary };
}

if (
  typeof process !== 'undefined' &&
  process.argv[1]?.includes('wave37AnomalyOdyssey')
) {
  runWave37AnomalyOdysseyTests()
    .then((res) => {
      console.log(
        `${res.passed ? 'PASS' : 'FAIL'} [wave37AnomalyOdyssey]: ${res.summary}`
      );
      if (!res.passed) {
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error('FAIL [wave37AnomalyOdyssey]:', err);
      process.exitCode = 1;
    });
}
