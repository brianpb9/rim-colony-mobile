import fs from 'node:fs';
import path from 'node:path';
import {
  AUTODOOR_BLACKOUT_OPEN_SPEED,
  AUTODOOR_POWER_W,
  AUTODOOR_POWERED_OPEN_SPEED,
  COMFORT_LINK_BONUS,
  HOSPITAL_BED_IMMUNITY_BONUS,
  HOSPITAL_BED_SURGERY_BONUS,
  PASSIVE_COOLER_FLOOR_C,
  PASSIVE_COOLER_FUEL_WOOD,
  ROOF_COLUMN_SUPPORT_RADIUS,
  ROYAL_BED_PRESTIGE_BONUS,
  ROYAL_BED_REST_MULTIPLIER,
  SPOUSE_BED_MOOD_BONUS,
  STRUCTURE_CATALOG,
  STRUCTURE_IDS,
  STRUCTURES_TEMP_SAVE_MAX_BYTES,
  VITALS_MONITOR_IMMUNITY_BONUS,
  VITALS_MONITOR_SURGERY_BONUS,
  applyColdChainSpoilage,
  buildStructure,
  buildStructuresTempDigest,
  canBuildStructure,
  canPlaceBridgeOnTerrain,
  checkPlacementClearance,
  checkRoofCollapse,
  createInitialStructuresTempState,
  deconstructStructure,
  deserializeStructuresTempState,
  evaluateAutodoor,
  evaluateBedComfortAndLinks,
  evaluateFreezerColdChain,
  evaluateLivestockPen,
  evaluateRiverCrossing,
  evaluateRoofSupport,
  evaluateRoomComfort,
  formatStructuresTempChronicleDigest,
  getBuildCostSilver,
  getDeconstructSalvageSilver,
  measureStructuresTempSaveBytes,
  refuelPassiveCooler,
  registerRoom,
  runRecreationSession,
  serializeStructuresTempState,
  setVentOpen,
  tickTemperatureSystem,
  verifyZeroArbitrageCatalog,
  type ResourceStockpile,
  type TileCoord,
} from '../src/game/systems/rimworldStructuresTemp';

export async function runWave35StructuresTempTests(): Promise<{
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

  const allTechs = [
    'electricity',
    'grand_architecture',
    'medicine_craft',
    'stonecutting',
  ];

  const richBag = (): ResourceStockpile => ({
    wood: 2000,
    stone: 1000,
    steel: 2000,
    cloth: 1000,
    gold: 500,
    component: 100,
  });

  // --------------------------------------------------------------------------
  // 1. Typed Catalog, Tech Gating & Zero-Arbitrage Proof
  // --------------------------------------------------------------------------
  check(STRUCTURE_IDS.length === 14, `Expected 14 catalog items, got ${STRUCTURE_IDS.length}`);
  const arbAudit = verifyZeroArbitrageCatalog();
  check(
    arbAudit.valid && arbAudit.violations.length === 0,
    `Zero-arbitrage audit failed: ${arbAudit.violations.join('; ')}`
  );

  for (const id of STRUCTURE_IDS) {
    const buildSilver = getBuildCostSilver(id);
    const salvageSilver = getDeconstructSalvageSilver(id);
    check(buildSilver > 0, `${id}: must have positive build cost`);
    check(
      salvageSilver < buildSilver,
      `${id}: salvage silver (${salvageSilver}) must be strictly < build silver (${buildSilver})`
    );
  }

  // Tech gating checks
  check(
    !canBuildStructure('autodoor', richBag(), []).ok,
    'Autodoor must require electricity tech'
  );
  check(
    canBuildStructure('autodoor', richBag(), ['electricity']).ok,
    'Autodoor must be buildable with electricity tech'
  );
  check(
    !canBuildStructure('royal_bed', richBag(), []).ok,
    'Royal bed must require grand_architecture tech'
  );
  check(
    !canBuildStructure('hospital_bed', richBag(), []).ok,
    'Hospital bed must require medicine_craft tech'
  );
  check(
    !canBuildStructure('billiards_table', richBag(), []).ok,
    'Billiards table must require stonecutting tech'
  );

  // Build + deconstruct cycle cannot produce free materials
  {
    const s0 = createInitialStructuresTempState(1, 8);
    const b0: ResourceStockpile = { steel: 100, component: 5 };
    const built = buildStructure(s0, b0, {
      id: 'autodoor',
      x: 2,
      y: 2,
      unlockedTechs: ['electricity'],
    });
    check(built.ok && built.placed !== null, 'Autodoor build should succeed');
    const decon = deconstructStructure(built.state, built.resources, built.placed!.uid);
    check(decon.ok, 'Autodoor deconstruct should succeed');
    check(
      (decon.resources.steel ?? 0) < (b0.steel ?? 0) &&
        (decon.resources.component ?? 0) < (b0.component ?? 0),
      'Build -> deconstruct must strictly consume net materials (zero arbitrage)'
    );
  }

  // --------------------------------------------------------------------------
  // 2. Structures: Autodoor, Bridge, Roof Column, Fence
  // --------------------------------------------------------------------------
  {
    let st = createInitialStructuresTempState(1, 8);
    let bag = richBag();

    // Autodoor: 4x powered at 50W, 0.45x manual fallback on blackout
    const adRes = buildStructure(st, bag, {
      id: 'autodoor',
      x: 5,
      y: 5,
      unlockedTechs: allTechs,
    });
    st = adRes.state;
    bag = adRes.resources;
    check(adRes.ok && adRes.placed !== null, 'Autodoor placed');

    const adPowered = evaluateAutodoor(adRes.placed!, true);
    check(
      adPowered.mode === 'powered' &&
        adPowered.openSpeedMultiplier === AUTODOOR_POWERED_OPEN_SPEED &&
        adPowered.powerDrawW === AUTODOOR_POWER_W,
      `Powered autodoor must be 4x speed & 50W (got ${adPowered.openSpeedMultiplier}x, ${adPowered.powerDrawW}W)`
    );

    const adBlackout = evaluateAutodoor(adRes.placed!, false);
    check(
      adBlackout.mode === 'manual_blackout' &&
        adBlackout.openSpeedMultiplier === AUTODOOR_BLACKOUT_OPEN_SPEED &&
        adBlackout.powerDrawW === 0,
      `Blackout autodoor must fall back to 0.45x speed & 0W (got ${adBlackout.openSpeedMultiplier}x, ${adBlackout.powerDrawW}W)`
    );

    // Bridge: river crossing
    check(canPlaceBridgeOnTerrain('river'), 'Bridge allowed on river');
    check(canPlaceBridgeOnTerrain('shallow_water'), 'Bridge allowed on shallow_water');
    check(!canPlaceBridgeOnTerrain('deep_water'), 'Bridge disallowed on deep_water');
    check(!canPlaceBridgeOnTerrain('rock'), 'Bridge disallowed on rock');

    const badBridge = buildStructure(st, bag, {
      id: 'bridge',
      x: 10,
      y: 10,
      terrain: 'deep_water',
    });
    check(!badBridge.ok, 'Bridge build on deep_water must fail');

    const riverPath: TileCoord[] = [
      { x: 10, y: 1 },
      { x: 10, y: 2 },
      { x: 10, y: 3 },
    ];
    const unbridged = evaluateRiverCrossing(riverPath, st);
    check(!unbridged.crossableDry && unbridged.blocked, 'Unbridged river crossing is blocked/wet');

    for (const tile of riverPath) {
      const br = buildStructure(st, bag, {
        id: 'bridge',
        x: tile.x,
        y: tile.y,
        terrain: 'river',
      });
      check(br.ok, `Bridge built at (${tile.x},${tile.y})`);
      st = br.state;
      bag = br.resources;
    }
    const bridged = evaluateRiverCrossing(riverPath, st);
    check(
      bridged.crossableDry && !bridged.blocked && bridged.moveSpeedMultiplier === 1.0,
      'Fully bridged river crossing must be dry-shod at 1.0x speed'
    );

    // Roof column: supports radius 6, prevents cave-in
    const colRes = buildStructure(st, bag, { id: 'roof_column', x: 20, y: 20 });
    st = colRes.state;
    bag = colRes.resources;
    check(colRes.ok, 'Roof column placed');

    const atRadius6 = evaluateRoofSupport({ x: 20 + ROOF_COLUMN_SUPPORT_RADIUS, y: 20 }, st);
    check(atRadius6.supported && !atRadius6.caveInRisk, 'Roof at exact distance 6 must be supported');

    const atRadius7 = evaluateRoofSupport({ x: 20 + ROOF_COLUMN_SUPPORT_RADIUS + 1, y: 20 }, st);
    check(!atRadius7.supported && atRadius7.caveInRisk, 'Roof at distance 7 must risk cave-in');

    const collapseReport = checkRoofCollapse(
      [
        { x: 20, y: 20 },
        { x: 26, y: 20 },
        { x: 27, y: 20 },
      ],
      st
    );
    check(
      collapseReport.supportedCount === 2 &&
        collapseReport.unsupportedTiles.length === 1 &&
        collapseReport.caveInTriggered,
      'Roof collapse check must detect exactly 1 unsupported cave-in tile'
    );

    // Fence: livestock pen containment
    const penInterior: TileCoord[] = [
      { x: 30, y: 30 },
      { x: 31, y: 30 },
      { x: 30, y: 31 },
      { x: 31, y: 31 },
    ];
    const openPen = evaluateLivestockPen(penInterior, st);
    check(!openPen.enclosed && openPen.escapeRisk && openPen.breachTiles.length === 8, 'Unfenced pen has 8 perimeter breaches');

    // Enclose all 8 orthogonal neighbors with fences
    for (const breach of openPen.breachTiles) {
      const fRes = buildStructure(st, bag, { id: 'fence', x: breach.x, y: breach.y });
      check(fRes.ok, `Fence placed at (${breach.x},${breach.y})`);
      st = fRes.state;
      bag = fRes.resources;
    }
    const closedPen = evaluateLivestockPen(penInterior, st);
    check(
      closedPen.enclosed &&
        !closedPen.escapeRisk &&
        closedPen.breachTiles.length === 0 &&
        closedPen.perimeterFenceCount === 8 &&
        closedPen.recommendedAnimalCapacity >= 1,
      'Fully fenced pen must contain livestock with 0 breaches'
    );
  }

  // --------------------------------------------------------------------------
  // 3. Furniture & Comfort Links: Double/Royal/Hospital Beds, Vitals, Dresser, End Table
  // --------------------------------------------------------------------------
  {
    let st = createInitialStructuresTempState(2, 9);
    let bag = richBag();
    st = registerRoom(st, {
      id: 'bedroom',
      name: 'Master Bedroom',
      areaTiles: 36,
      currentTempC: 21,
      ambientTempC: 21,
      isRoofed: true,
      insulation: 0.9,
    });
    st = registerRoom(st, {
      id: 'clinic',
      name: 'Infirmary',
      areaTiles: 24,
      currentTempC: 21,
      ambientTempC: 21,
      isRoofed: true,
      insulation: 0.9,
    });

    // Double bed + 2 dressers + 2 end tables within 3 tiles + 1 dresser at distance 5
    const dbl = buildStructure(st, bag, {
      id: 'double_bed',
      x: 2,
      y: 2,
      roomId: 'bedroom',
      quality: 'normal',
    });
    st = dbl.state;
    bag = dbl.resources;

    // Place 2 dressers within 3 tiles (max 1 should link!)
    const dr1 = buildStructure(st, bag, { id: 'dresser', x: 5, y: 2, roomId: 'bedroom' });
    st = dr1.state;
    bag = dr1.resources;
    const dr2 = buildStructure(st, bag, { id: 'dresser', x: 2, y: 5, roomId: 'bedroom' });
    st = dr2.state;
    bag = dr2.resources;

    // Place 2 end tables within 3 tiles (max 1 should link!)
    const et1 = buildStructure(st, bag, { id: 'end_table', x: 1, y: 2, roomId: 'bedroom' });
    st = et1.state;
    bag = et1.resources;
    const et2 = buildStructure(st, bag, { id: 'end_table', x: 4, y: 2, roomId: 'bedroom' });
    st = et2.state;
    bag = et2.resources;

    const dblReport = evaluateBedComfortAndLinks(dbl.placed!.uid, st, { hasSpouseSharing: true });
    check(dblReport !== null, 'Double bed comfort report exists');
    check(
      dblReport!.spouseMoodBonus === SPOUSE_BED_MOOD_BONUS,
      `Double bed spouse mood must be +${SPOUSE_BED_MOOD_BONUS} (got ${dblReport!.spouseMoodBonus})`
    );
    check(
      dblReport!.dresserBonus === COMFORT_LINK_BONUS &&
        dblReport!.endTableBonus === COMFORT_LINK_BONUS,
      'Dresser and end_table must cap at max 1 link each (+0.10 + +0.10 = +0.20)'
    );
    check(
      dblReport!.totalComfort === 0.95,
      `Normal double bed (0.75) + dresser (0.10) + end_table (0.10) must equal 0.95 (got ${dblReport!.totalComfort})`
    );

    const dblSolo = evaluateBedComfortAndLinks(dbl.placed!.uid, st, { hasSpouseSharing: false });
    check(dblSolo!.spouseMoodBonus === 0, 'Solo occupant in double bed gets 0 spouse mood bonus');

    // Out-of-range dresser (> 3 tiles) test on a separate bed
    const farBed = buildStructure(st, bag, {
      id: 'double_bed',
      x: 20,
      y: 20,
      roomId: 'bedroom',
    });
    st = farBed.state;
    bag = farBed.resources;
    const farDresser = buildStructure(st, bag, {
      id: 'dresser',
      x: 26,
      y: 20,
      roomId: 'bedroom',
    });
    st = farDresser.state;
    bag = farDresser.resources;
    const farReport = evaluateBedComfortAndLinks(farBed.placed!.uid, st);
    check(
      farReport!.dresserBonus === 0 && farReport!.linkedDresserUid === null,
      'Dresser > 3 tiles away must NOT link for comfort bonus'
    );

    // Royal bed: noble/mayor prestige + 1.08x rest
    const royal = buildStructure(st, bag, {
      id: 'royal_bed',
      x: 10,
      y: 10,
      roomId: 'bedroom',
      quality: 'excellent',
      unlockedTechs: allTechs,
    });
    st = royal.state;
    bag = royal.resources;
    const royalReport = evaluateBedComfortAndLinks(royal.placed!.uid, st, {
      hasSpouseSharing: true,
      occupantIsNobleOrMayor: true,
    });
    check(
      royalReport !== null &&
        royalReport.restMultiplier === ROYAL_BED_REST_MULTIPLIER &&
        royalReport.noblePrestigeBonus === ROYAL_BED_PRESTIGE_BONUS &&
        royalReport.nobleMoodBonus > 0 &&
        royalReport.spouseMoodBonus === SPOUSE_BED_MOOD_BONUS,
      'Royal bed must grant 1.08x rest, noble/mayor prestige & mood, and spouse mood'
    );

    // Hospital bed: +12% immunity, +10% surgery, links with vitals_monitor
    const hosp = buildStructure(st, bag, {
      id: 'hospital_bed',
      x: 30,
      y: 2,
      roomId: 'clinic',
      unlockedTechs: allTechs,
    });
    st = hosp.state;
    bag = hosp.resources;
    check(hosp.ok && hosp.placed !== null, 'Hospital bed placed in infirmary');
    const hospNoMon = evaluateBedComfortAndLinks(hosp.placed!.uid, st, { gridPowered: true });
    check(
      hospNoMon !== null &&
        hospNoMon.immunityGainBonus === HOSPITAL_BED_IMMUNITY_BONUS &&
        hospNoMon.surgerySuccessBonus === HOSPITAL_BED_SURGERY_BONUS &&
        hospNoMon.linkedVitalsMonitorUid === null,
      'Standalone hospital bed must grant +12% immunity and +10% surgery'
    );

    const mon = buildStructure(st, bag, {
      id: 'vitals_monitor',
      x: 31,
      y: 2,
      roomId: 'clinic',
      unlockedTechs: allTechs,
    });
    st = mon.state;
    bag = mon.resources;
    check(mon.ok && mon.placed !== null, 'Vitals monitor placed adjacent to hospital bed');
    const hospWithMon = evaluateBedComfortAndLinks(hosp.placed!.uid, st, { gridPowered: true });
    check(
      hospWithMon!.linkedVitalsMonitorUid === mon.placed!.uid &&
        hospWithMon!.vitalsMonitorPowered &&
        hospWithMon!.immunityGainBonus ===
          Math.round((HOSPITAL_BED_IMMUNITY_BONUS + VITALS_MONITOR_IMMUNITY_BONUS) * 100) / 100 &&
        hospWithMon!.surgerySuccessBonus ===
          Math.round((HOSPITAL_BED_SURGERY_BONUS + VITALS_MONITOR_SURGERY_BONUS) * 100) / 100,
      'Hospital bed linked to powered vitals_monitor must add monitor immunity & surgery bonuses'
    );

    const hospBlackout = evaluateBedComfortAndLinks(hosp.placed!.uid, st, { gridPowered: false });
    check(
      !hospBlackout!.vitalsMonitorPowered &&
        hospBlackout!.immunityGainBonus === HOSPITAL_BED_IMMUNITY_BONUS,
      'Blackout must disable vitals_monitor bonus while keeping base hospital_bed +12% immunity'
    );

    const roomComfort = evaluateRoomComfort('bedroom', st, { occupantIsNobleOrMayor: true });
    check(
      roomComfort.bedCount === 3 &&
        roomComfort.totalPrestige === ROYAL_BED_PRESTIGE_BONUS &&
        roomComfort.averageComfort > 0.7,
      'Room comfort calculator must aggregate beds, comfort, and prestige'
    );
  }

  // --------------------------------------------------------------------------
  // 4. Temperature & Cold-Chain: Vent, Passive Cooler (50w/5d, -14°C, 16°C floor), Freezer
  // --------------------------------------------------------------------------
  {
    let st = createInitialStructuresTempState(3, 6);
    let bag = richBag();

    // Hot room (36°C) with passive cooler -> should cool by 14°C down to ~22°C at 0W
    st = registerRoom(st, {
      id: 'bunk',
      name: 'Bunkhouse',
      areaTiles: 25,
      currentTempC: 36,
      ambientTempC: 36,
      isRoofed: true,
      insulation: 0.95,
    });
    // Mild room (22°C) with passive cooler -> must NOT cool below 16°C floor!
    st = registerRoom(st, {
      id: 'mild',
      name: 'Nursery',
      areaTiles: 20,
      currentTempC: 22,
      ambientTempC: 22,
      isRoofed: true,
      insulation: 0.95,
    });
    // Adjacent rooms connected by a vent
    st = registerRoom(st, {
      id: 'hall_hot',
      name: 'Forge Hall',
      areaTiles: 20,
      currentTempC: 34,
      ambientTempC: 34,
      isRoofed: true,
      insulation: 0.95,
    });
    st = registerRoom(st, {
      id: 'hall_cold',
      name: 'Cellar',
      areaTiles: 20,
      currentTempC: 10,
      ambientTempC: 10,
      isRoofed: true,
      insulation: 0.95,
    });

    const pcHot = buildStructure(st, bag, { id: 'passive_cooler', x: 1, y: 1, roomId: 'bunk' });
    st = pcHot.state;
    bag = pcHot.resources;
    const pcMild = buildStructure(st, bag, { id: 'passive_cooler', x: 2, y: 1, roomId: 'mild' });
    st = pcMild.state;
    bag = pcMild.resources;

    const ventRes = buildStructure(st, bag, {
      id: 'vent',
      x: 4,
      y: 4,
      roomId: 'hall_hot',
      linkedRoomId: 'hall_cold',
      isOpen: false,
    });
    st = ventRes.state;
    bag = ventRes.resources;

    check(
      STRUCTURE_CATALOG.passive_cooler.powerDrawW === 0 &&
        pcHot.placed!.fuelWood === PASSIVE_COOLER_FUEL_WOOD,
      'Passive cooler draws 0W and starts with 50 wood fuel'
    );

    // Closed vent: rooms stay isolated over 6 hours, while passive coolers cool at 0W even during blackout
    const tickClosed = tickTemperatureSystem(st, { hours: 6, gridPowered: false });
    st = tickClosed.state;
    check(tickClosed.report.totalPowerDrawW === 0, 'Passive coolers draw 0W');
    check(tickClosed.report.ventsEqualized === 0, 'Closed vent must not equalize rooms');

    const bunkAfter6 = st.rooms.find((r) => r.id === 'bunk')!;
    const mildAfter6 = st.rooms.find((r) => r.id === 'mild')!;
    const hotClosed = st.rooms.find((r) => r.id === 'hall_hot')!;
    const coldClosed = st.rooms.find((r) => r.id === 'hall_cold')!;

    check(
      bunkAfter6.currentTempC <= 23 && bunkAfter6.currentTempC >= 21.5,
      `Passive cooler must lower 36°C room by ~14°C toward 22°C (got ${bunkAfter6.currentTempC}°C)`
    );
    check(
      mildAfter6.currentTempC >= PASSIVE_COOLER_FLOOR_C && mildAfter6.currentTempC <= 17,
      `Passive cooler must respect 16°C floor (got ${mildAfter6.currentTempC}°C)`
    );
    check(
      Math.abs(hotClosed.currentTempC - coldClosed.currentTempC) > 20,
      'Closed vent keeps Forge Hall and Cellar thermally isolated'
    );

    // Open vent: adjacent rooms equalize
    st = setVentOpen(st, ventRes.placed!.uid, true);
    const tickOpen = tickTemperatureSystem(st, { hours: 6, gridPowered: false });
    st = tickOpen.state;
    const hotOpen = st.rooms.find((r) => r.id === 'hall_hot')!;
    const coldOpen = st.rooms.find((r) => r.id === 'hall_cold')!;
    check(
      tickOpen.report.ventsEqualized > 0 &&
        Math.abs(hotOpen.currentTempC - coldOpen.currentTempC) < 1.0,
      `Open vent must equalize adjacent room temps (got ${hotOpen.currentTempC}°C vs ${coldOpen.currentTempC}°C)`
    );

    // 5-day (120h) wood fuel burnout check + refuel
    const tickBurnout = tickTemperatureSystem(st, { hours: 112, gridPowered: false });
    st = tickBurnout.state;
    const dryCooler = st.placements.find((p) => p.uid === pcHot.placed!.uid)!;
    check(dryCooler.fuelWood === 0, `Passive cooler must run out of 50 wood after 5 days (got ${dryCooler.fuelWood})`);
    const refuel = refuelPassiveCooler(st, dryCooler.uid, bag);
    check(
      refuel.ok && refuel.woodUsed === PASSIVE_COOLER_FUEL_WOOD,
      `Refueling dry passive cooler must consume 50 wood (used ${refuel.woodUsed})`
    );

    // Freezer cold-chain checks
    const frozen = evaluateFreezerColdChain(-4);
    check(
      frozen.status === 'frozen' &&
        frozen.spoilageMultiplier === 0 &&
        frozen.spoilageReductionPct === 100 &&
        frozen.stopsSpoilageCompletely &&
        applyColdChainSpoilage(12, -4) === 0,
      'Freezer at <= -4°C must stop food spoilage 100%'
    );
    const deepFrozen = evaluateFreezerColdChain(-12);
    check(deepFrozen.status === 'frozen' && deepFrozen.spoilageMultiplier === 0, '-12°C is frozen');

    const chilled0 = evaluateFreezerColdChain(0);
    const chilled4 = evaluateFreezerColdChain(4);
    check(
      chilled0.status === 'refrigerated' &&
        chilled0.spoilageReductionPct === 70 &&
        chilled4.status === 'refrigerated' &&
        chilled4.spoilageMultiplier === 0.3 &&
        applyColdChainSpoilage(10, 2) === 3,
      'Refrigerated 0..4°C must slow food spoilage by 70% (0.30x rate)'
    );

    const uncooled = evaluateFreezerColdChain(16);
    check(
      uncooled.status === 'uncooled' &&
        uncooled.spoilageMultiplier === 1.0 &&
        applyColdChainSpoilage(10, 16) === 10,
      'Above 4°C must have normal 1.0x spoilage'
    );
  }

  // --------------------------------------------------------------------------
  // 5. Recreation: Chess Table & Billiards Table (3x2 clearance)
  // --------------------------------------------------------------------------
  {
    let st = createInitialStructuresTempState(4, 14);
    let bag = richBag();
    st = registerRoom(st, {
      id: 'rec',
      name: 'Rec Room',
      areaTiles: 40,
      currentTempC: 21,
      ambientTempC: 21,
      isRoofed: true,
      insulation: 0.9,
    });

    // Chess table: cerebral joy + Intellect XP
    const chess = buildStructure(st, bag, {
      id: 'chess_table',
      x: 2,
      y: 2,
      roomId: 'rec',
      quality: 'good',
    });
    st = chess.state;
    bag = chess.resources;
    check(chess.ok, 'Chess table placed');

    const chessSess = runRecreationSession(st, {
      structureUid: chess.placed!.uid,
      colonistId: 'Maya',
      durationHours: 2,
      recordChronicle: true,
    });
    st = chessSess.state;
    check(
      chessSess.result.ok &&
        chessSess.result.recreationKind === 'cerebral' &&
        chessSess.result.skillTrained === 'intellect' &&
        chessSess.result.joyGained > 0.25 &&
        chessSess.result.xpGained === 72,
      'Chess table must grant cerebral joy and Intellect XP'
    );

    // Billiards table: requires 3x2 clearance
    const blockedClearance = checkPlacementClearance(
      'billiards_table',
      1,
      1,
      st,
      { width: 20, height: 20 }
    );
    check(
      !blockedClearance.ok && blockedClearance.blockedBy.length === 1,
      'Billiards table overlapping chess_table at (2,2) must fail 3x2 clearance'
    );

    const oobClearance = checkPlacementClearance(
      'billiards_table',
      18,
      19,
      st,
      { width: 20, height: 20 }
    );
    check(!oobClearance.ok, 'Billiards table extending past map bounds must fail 3x2 clearance');

    const billiards = buildStructure(st, bag, {
      id: 'billiards_table',
      x: 6,
      y: 6,
      roomId: 'rec',
      quality: 'excellent',
      unlockedTechs: allTechs,
      mapBounds: { width: 20, height: 20 },
    });
    st = billiards.state;
    bag = billiards.resources;
    check(billiards.ok && billiards.placed !== null, 'Billiards table placed with full 3x2 clearance');

    const poolSess = runRecreationSession(st, {
      structureUid: billiards.placed!.uid,
      colonistId: 'Jax',
      durationHours: 1.5,
      recordChronicle: true,
    });
    st = poolSess.state;
    check(
      poolSess.result.ok &&
        poolSess.result.recreationKind === 'dexterity' &&
        poolSess.result.skillTrained === 'shooting' &&
        poolSess.result.joyGained > 0.3 &&
        poolSess.result.xpGained === 72,
      'Billiards table must grant dexterity joy and Shooting XP'
    );
  }

  // --------------------------------------------------------------------------
  // 6. Compact Lossless Serialization (< 4 KB), Chronicle Digests & Determinism Audit
  // --------------------------------------------------------------------------
  let heavy = createInitialStructuresTempState(18, 15);
  let heavyBag = richBag();
  heavyBag.wood = 5000;
  heavyBag.steel = 5000;
  heavyBag.stone = 2000;
  heavyBag.cloth = 2000;
  heavyBag.gold = 2000;
  heavyBag.component = 200;

  const roomDefs = [
    { id: 'r_frz', name: 'Freezer', areaTiles: 20, currentTempC: -8, ambientTempC: 24, electricTargetTempC: -8, electricCapacityC: 6, isRoofed: true, insulation: 0.98 },
    { id: 'r_pan', name: 'Pantry', areaTiles: 16, currentTempC: 2, ambientTempC: 24, electricTargetTempC: 2, electricCapacityC: 4, isRoofed: true, insulation: 0.95 },
    { id: 'r_bed', name: 'Royal Suite', areaTiles: 30, currentTempC: 21, ambientTempC: 24, isRoofed: true, insulation: 0.9 },
    { id: 'r_med', name: 'Hospital', areaTiles: 28, currentTempC: 20, ambientTempC: 24, isRoofed: true, insulation: 0.92 },
    { id: 'r_rec', name: 'Rec Hall', areaTiles: 42, currentTempC: 21, ambientTempC: 24, isRoofed: true, insulation: 0.88 },
  ];
  for (const r of roomDefs) {
    heavy = registerRoom(heavy, r);
  }

  // Place all 14 structure types + extra instances (26 total placements)
  const sampleBuilds: Array<{ id: (typeof STRUCTURE_IDS)[number]; x: number; y: number; roomId: string | null; linkedRoomId?: string | null }> = [
    { id: 'autodoor', x: 1, y: 1, roomId: 'r_frz' },
    { id: 'autodoor', x: 1, y: 3, roomId: 'r_med' },
    { id: 'bridge', x: 2, y: 1, roomId: null },
    { id: 'bridge', x: 2, y: 2, roomId: null },
    { id: 'roof_column', x: 5, y: 5, roomId: 'r_rec' },
    { id: 'roof_column', x: 11, y: 5, roomId: 'r_rec' },
    { id: 'fence', x: 20, y: 1, roomId: null },
    { id: 'fence', x: 21, y: 1, roomId: null },
    { id: 'fence', x: 22, y: 1, roomId: null },
    { id: 'fence', x: 23, y: 1, roomId: null },
    { id: 'double_bed', x: 3, y: 8, roomId: 'r_bed' },
    { id: 'royal_bed', x: 6, y: 8, roomId: 'r_bed' },
    { id: 'dresser', x: 3, y: 10, roomId: 'r_bed' },
    { id: 'end_table', x: 5, y: 8, roomId: 'r_bed' },
    { id: 'hospital_bed', x: 10, y: 10, roomId: 'r_med' },
    { id: 'hospital_bed', x: 12, y: 10, roomId: 'r_med' },
    { id: 'vitals_monitor', x: 11, y: 10, roomId: 'r_med' },
    { id: 'vent', x: 14, y: 2, roomId: 'r_frz', linkedRoomId: 'r_pan' },
    { id: 'passive_cooler', x: 15, y: 5, roomId: 'r_bed' },
    { id: 'passive_cooler', x: 16, y: 5, roomId: 'r_rec' },
    { id: 'chess_table', x: 1, y: 14, roomId: 'r_rec' },
    { id: 'billiards_table', x: 4, y: 14, roomId: 'r_rec' },
  ];

  for (const sb of sampleBuilds) {
    const res = buildStructure(heavy, heavyBag, {
      id: sb.id,
      x: sb.x,
      y: sb.y,
      roomId: sb.roomId,
      linkedRoomId: sb.linkedRoomId ?? null,
      unlockedTechs: allTechs,
    });
    check(res.ok, `Late-game build of ${sb.id} at (${sb.x},${sb.y}) succeeded`);
    heavy = res.state;
    heavyBag = res.resources;
  }

  const saveBytes = measureStructuresTempSaveBytes(heavy);
  check(
    saveBytes < STRUCTURES_TEMP_SAVE_MAX_BYTES,
    `Late-game save must be strictly < 4 KB (got ${saveBytes} bytes)`
  );

  const compactJson = JSON.stringify(serializeStructuresTempState(heavy));
  const restored = deserializeStructuresTempState(JSON.parse(compactJson));
  check(
    JSON.stringify(restored) === JSON.stringify(heavy),
    'deserializeStructuresTempState(serializeStructuresTempState(heavy)) must be 100% lossless'
  );

  // Plain-English Chronicle digests
  const digestLines = formatStructuresTempChronicleDigest(heavy, 5);
  check(digestLines.length === 5 && digestLines[0].startsWith('Day '), 'Chronicle digest formats plain-English Day entries');

  const fullDigestPowered = buildStructuresTempDigest(heavy, true);
  check(
    fullDigestPowered.headline.includes('Colony Infrastructure') &&
      fullDigestPowered.temperatureSummary.includes('1 frozen room(s)') &&
      fullDigestPowered.temperatureSummary.includes('1 refrigerated room(s)'),
    'Plain-English digest accurately summarizes frozen & refrigerated rooms'
  );

  const fullDigestBlackout = buildStructuresTempDigest(heavy, false);
  check(
    fullDigestBlackout.alerts.some((a) => a.includes('0.45x manual fallback')),
    'Blackout digest alerts about 0.45x autodoor fallback'
  );

  // Static determinism audit
  const srcPath = path.resolve(process.cwd(), 'src/game/systems/rimworldStructuresTemp.ts');
  const srcText = fs.readFileSync(srcPath, 'utf8');
  check(
    !/Math\.random\b/.test(srcText),
    'Static audit: 0 Math.random() in src/game/systems/rimworldStructuresTemp.ts'
  );
  check(!/\bNaN\b/.test(compactJson), 'Runtime audit: 0 NaN in serialized save');

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (14 catalog items, 0 arbitrage, autodoor 4x/50W vs 0.45x blackout, bridge river crossing, roof_column r=6 cave-in guard, fence pen containment, double/royal/hospital beds + vitals_monitor + max-1 dresser/end_table +0.10 links, vent equalization, passive_cooler 0W 50w/5d -14°C 16°C floor, freezer <=-4°C 100% stop & 0-4°C 70% slow, chess/billiards 3x2 clearance, lossless save ${saveBytes}B < 4KB, 0 Math.random)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 5).join(' | ')}`;

  return { passed, assertions, summary };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave35StructuresTemp')) {
  runWave35StructuresTempTests()
    .then((res) => {
      console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave35StructuresTemp]: ${res.summary}`);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
