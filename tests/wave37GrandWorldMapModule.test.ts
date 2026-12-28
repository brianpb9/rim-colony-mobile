import fs from 'node:fs';
import path from 'node:path';
import {
  GRAND_WORLD_HEIGHT,
  GRAND_WORLD_MAX_CHRONICLE_EVENTS,
  GRAND_WORLD_SAVE_MAX_BYTES,
  GRAND_WORLD_STEP_INTERVAL_DAYS,
  GRAND_WORLD_WIDTH,
  TRAVEL_MODE_SPECS,
  advanceWorldExpedition,
  applyPlayerDiplomacyAction,
  createActiveWorldExpedition,
  deserializeGrandWorldMap,
  discoverWorldPoi,
  findActiveWorldThreatSource,
  generateGrandWorldMap,
  getGrandWorldGeopoliticsSummary,
  getTreatyBetween,
  getWorldFactionById,
  getWorldSettlementById,
  getWorldTile,
  measureGrandWorldSaveBytes,
  planWorldExpeditionRoute,
  serializeGrandWorldMap,
  stepGrandWorldTurn,
  type DiplomaticTreatyStatus,
  type TravelMode,
  type WorldPowerArchetype,
  type WorldTerrainType,
} from '../src/game/systems/grandWorldMap';

export async function runWave37GrandWorldMapModuleTests(): Promise<{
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
  // 1. Deterministic Seeded Generation Parity Across Multiple Seeds
  // --------------------------------------------------------------------------
  const seeds = [101, 4242, 37001, 90091, 20261228];
  const generatedBySeed = seeds.map((s) => generateGrandWorldMap(s));

  for (let i = 0; i < seeds.length; i++) {
    const seed = seeds[i];
    const w1 = generatedBySeed[i];
    const w2 = generateGrandWorldMap(seed);
    check(
      JSON.stringify(w1) === JSON.stringify(w2),
      `Seed ${seed}: generateGrandWorldMap must be 100% deterministic`
    );
    check(
      w1.width === GRAND_WORLD_WIDTH && w1.height === GRAND_WORLD_HEIGHT,
      `Seed ${seed}: world dimensions must be ${GRAND_WORLD_WIDTH}x${GRAND_WORLD_HEIGHT}`
    );
    check(
      w1.tiles.length === GRAND_WORLD_HEIGHT &&
        w1.tiles.every((row) => row.length === GRAND_WORLD_WIDTH),
      `Seed ${seed}: tiles grid must be exact 16x12`
    );

    // All 8 terrain types present on every seed
    const terrains = new Set<WorldTerrainType>();
    let seaLaneCount = 0;
    let tradeRoadCount = 0;
    for (let y = 0; y < w1.height; y++) {
      for (let x = 0; x < w1.width; x++) {
        const t = w1.tiles[y][x];
        terrains.add(t.terrain);
        if (t.hasSeaLane) seaLaneCount++;
        if (t.hasTradeRoad) tradeRoadCount++;
        check(
          Number.isFinite(t.elevation) && Number.isFinite(t.movementCost) && t.movementCost > 0,
          `Seed ${seed} tile (${x},${y}): valid finite elevation and movementCost`
        );
      }
    }
    const expectedTerrains: WorldTerrainType[] = [
      'ocean',
      'river',
      'plains',
      'forest',
      'desert',
      'tundra',
      'mountain',
      'ruins',
    ];
    for (const et of expectedTerrains) {
      check(terrains.has(et), `Seed ${seed}: terrain '${et}' must be present on 16x12 grid`);
    }
    check(seaLaneCount >= 12, `Seed ${seed}: navigable sea/river lanes present (${seaLaneCount})`);
    check(tradeRoadCount >= 15, `Seed ${seed}: inland trade road network present (${tradeRoadCount})`);
  }

  // Distinct seeds produce distinct worlds (anchors/prices/rulers/terrain vary)
  check(
    JSON.stringify(generatedBySeed[0]) !== JSON.stringify(generatedBySeed[1]) &&
      JSON.stringify(generatedBySeed[1]) !== JSON.stringify(generatedBySeed[2]),
    'Different seeds produce distinct Grand World Maps'
  );

  // --------------------------------------------------------------------------
  // 2. Unique Named Geographic Regions (6-8), Home Colony, 8-10 Settlements & 5 Archetypes
  // --------------------------------------------------------------------------
  const world = generateGrandWorldMap(37037);

  check(
    world.regions.length >= 6 && world.regions.length <= 8,
    `World has 6-8 unique named geographic regions (got ${world.regions.length})`
  );
  const regionIds = new Set(world.regions.map((r) => r.id));
  const regionNames = new Set(world.regions.map((r) => r.name));
  check(regionIds.size === world.regions.length, 'All region IDs are unique');
  check(regionNames.size === world.regions.length, 'All region names are unique');

  const totalRegionTiles = world.regions.reduce((acc, r) => acc + r.tileCount, 0);
  check(
    totalRegionTiles === GRAND_WORLD_WIDTH * GRAND_WORLD_HEIGHT,
    `Region tile counts sum exactly to 192 (got ${totalRegionTiles})`
  );
  for (const reg of world.regions) {
    check(reg.tileCount >= 6, `Region ${reg.name} owns meaningful territory (${reg.tileCount} tiles)`);
    check(reg.specialtyResources.length >= 3, `Region ${reg.name} has specialty resources`);
    check(reg.landmarks.length >= 2, `Region ${reg.name} has named terrain landmarks`);
    check(reg.localHazard.length > 4 && reg.tradeBonus.summary.length > 10, `Region ${reg.name} has hazard & trade bonus`);
  }

  // Home Colony check
  const home = getWorldSettlementById(world, world.homeColonySettlementId);
  check(home !== undefined && home.isPlayerHome === true, 'Player Home Colony exists');
  check(
    home !== undefined && home.iconKind === 'home_colony' && home.hasPortAccess && home.hasRoadAccess,
    'Home Colony sits cleanly on river/coastal frontier node with both port and road access'
  );
  const homeTile = home ? getWorldTile(world, home.x, home.y) : null;
  check(
    homeTile !== null && homeTile.terrain !== 'ocean' && homeTile.settlementId === 'home_colony',
    'Home Colony occupies valid frontier land tile'
  );

  // Non-player named world settlements (8-10)
  const npcSettlements = world.settlements.filter((s) => !s.isPlayerHome);
  check(
    npcSettlements.length >= 8 && npcSettlements.length <= 10,
    `Expected 8-10 Named World Settlements (got ${npcSettlements.length})`
  );

  // All 5 World Power Archetypes present with Clans/Houses, Rulers & Heirs
  const expectedArchetypes: WorldPowerArchetype[] = [
    'feudal_kingdom',
    'viking_clan',
    'outlaw_syndicate',
    'spacer_enclave',
    'sacred_citadel',
  ];
  const presentArchetypes = new Set(world.factions.map((f) => f.archetype));
  for (const arch of expectedArchetypes) {
    check(presentArchetypes.has(arch), `World Power archetype '${arch}' must be present`);
  }

  // Verify named signature powers & goods
  const ironcrown = getWorldFactionById(world, 'ironcrown_kingdom');
  const goldenSun = getWorldFactionById(world, 'golden_sun_realm');
  const vikings = getWorldFactionById(world, 'frostfjord_clans');
  const cartel = getWorldFactionById(world, 'red_dust_cartel');
  const spacer = getWorldFactionById(world, 'orbital_meridian');
  const sacred = getWorldFactionById(world, 'sacred_citadel_order');
  check(
    Boolean(ironcrown && goldenSun && vikings && cartel && spacer && sacred),
    'All signature World Powers (Ironcrown, Golden Sun, Frostfjord, Red Dust, Orbital Meridian, Sanctuary of Dawn) exist'
  );
  check(
    Boolean(
      spacer &&
        spacer.tradeSpecialties.includes('Bionic Limbs') &&
        spacer.tradeSpecialties.includes('Charge Rifles') &&
        spacer.tradeSpecialties.includes('Neural AI Chips')
    ),
    'Orbital Meridian Guild sells Bionic Limbs, Charge Rifles & Neural AI Chips'
  );
  check(
    Boolean(sacred && sacred.tradeSpecialties.includes('Knowledge Books')),
    'Sanctuary of Dawn sells rare Knowledge Books'
  );
  for (const faction of world.factions) {
    check(
      faction.clanName.length > 3 &&
        faction.ruler.name.length > 3 &&
        faction.heir.name.length > 3 &&
        faction.ruler.name !== faction.heir.name,
      `Faction ${faction.name} has named Clan/House, distinct Ruler (${faction.ruler.name}) and Heir (${faction.heir.name})`
    );
    const cap = getWorldSettlementById(world, faction.capitalSettlementId);
    check(
      cap !== undefined && cap.factionId === faction.id && cap.isCapital,
      `Faction ${faction.name} owns valid capital settlement`
    );
  }

  // Verify 4-6 Discoverable Frontier POIs and zero coordinate collisions across all nodes
  check(
    world.pois.length >= 4 && world.pois.length <= 6,
    `Expected 4-6 Discoverable Frontier POIs (got ${world.pois.length})`
  );
  const coordSet = new Set<string>();
  for (const s of world.settlements) {
    const k = `${s.x},${s.y}`;
    check(!coordSet.has(k), `Settlement ${s.id} does not overlap another landmark at (${k})`);
    coordSet.add(k);
  }
  for (const p of world.pois) {
    const k = `${p.x},${p.y}`;
    check(!coordSet.has(k), `POI ${p.id} does not overlap another landmark at (${k})`);
    coordSet.add(k);
  }
  const sunkenPoi = world.pois.find((p) => p.kind === 'sunken_longship');
  check(
    sunkenPoi !== undefined && sunkenPoi.requiresSeaAccess === true,
    'Sunken Longship Wreck POI exists with requiresSeaAccess=true'
  );
  const disc1 = discoverWorldPoi(world, 'poi_archotech_vault', 2);
  const disc2 = discoverWorldPoi(world, 'poi_archotech_vault', 2);
  check(
    disc1.discovered && !disc1.alreadyExplored && disc1.rewards.length >= 2 && disc1.event !== null,
    'First POI exploration yields rewards and chronicle event'
  );
  check(
    disc2.discovered && disc2.alreadyExplored && disc2.rewards.length === 0,
    'Second POI exploration prevents double-looting'
  );

  // --------------------------------------------------------------------------
  // 3. All 5 Travel Modes & Realistic Multi-Day Expedition Pacing (Zero Mutation)
  // --------------------------------------------------------------------------
  const worldSnapshotBeforeRouting = JSON.stringify(world);

  // Route A: Mainland long-distance run to Meridian Arcology (across mountain barrier!)
  const footToMeridian = planWorldExpeditionRoute(world, 'home_colony', 'meridian_arcology', 'foot_caravan');
  const horseToMeridian = planWorldExpeditionRoute(world, 'home_colony', 'meridian_arcology', 'horse_cavalry');
  const roverToMeridian = planWorldExpeditionRoute(world, 'home_colony', 'meridian_arcology', 'steam_rover', {
    availableChemfuel: 100,
  });
  const roverLowFuel = planWorldExpeditionRoute(world, 'home_colony', 'meridian_arcology', 'steam_rover', {
    availableChemfuel: 5,
  });
  const podToMeridian = planWorldExpeditionRoute(world, 'home_colony', 'meridian_arcology', 'transport_pod', {
    availableChemfuel: 250,
  });
  const longshipToMeridian = planWorldExpeditionRoute(world, 'home_colony', 'meridian_arcology', 'river_longship');

  check(footToMeridian.reachable && footToMeridian.chemfuelCost === 0, 'Foot Caravan reaches Meridian with 0 chemfuel');
  check(
    footToMeridian.travelDays >= 4.0,
    `Foot Caravan takes realistic multi-day overland journey to Meridian (${footToMeridian.travelDays}d)`
  );
  check(
    horseToMeridian.reachable &&
      horseToMeridian.chemfuelCost === 0 &&
      horseToMeridian.travelDays < footToMeridian.travelDays &&
      horseToMeridian.travelDays >= 2.5,
    `Horse Cavalry (1.6x, 0 fuel) is realistically multi-day (${horseToMeridian.travelDays}d) and faster than Foot (${footToMeridian.travelDays}d)`
  );
  check(
    roverToMeridian.reachable &&
      roverToMeridian.chemfuelCost > 0 &&
      roverToMeridian.canAffordFuel === true &&
      roverLowFuel.canAffordFuel === false &&
      roverToMeridian.travelDays < horseToMeridian.travelDays &&
      roverToMeridian.cargoCapacityKg > footToMeridian.cargoCapacityKg,
    `Steam Rover (2.4x) burns real chemfuel (${roverToMeridian.chemfuelCost}), enforces fuel affordability, beats cavalry (${roverToMeridian.travelDays}d), carries heavy cargo (${roverToMeridian.cargoCapacityKg}kg)`
  );
  check(
    podToMeridian.reachable &&
      podToMeridian.tileDistance < roverToMeridian.tileDistance &&
      podToMeridian.travelDays < roverToMeridian.travelDays &&
      podToMeridian.chemfuelCost > roverToMeridian.chemfuelCost,
    `Transport Pod (8.0x) flies direct ignoring mountains (${podToMeridian.tileDistance} vs ${roverToMeridian.tileDistance} tiles, ${podToMeridian.travelDays}d) at high chemfuel cost (${podToMeridian.chemfuelCost})`
  );
  check(
    !longshipToMeridian.reachable && Boolean(longshipToMeridian.blockedReason),
    'River Longship is cleanly blocked for landlocked Meridian Arcology'
  );
  check(
    footToMeridian.milestones.length >= 3 &&
      footToMeridian.milestones.every((m) => m.day >= 1 && m.headline.length > 10 && m.regionName.length > 2),
    `Multi-day route emits daily journey milestones (${footToMeridian.milestones.length} milestones)`
  );

  // Route B: Maritime Sea-Lane voyages via River Longship vs Island Barrier!
  const longshipToVikings = planWorldExpeditionRoute(world, 'home_colony', 'skaldfjord_hall', 'river_longship');
  const longshipToSanctuary = planWorldExpeditionRoute(world, 'home_colony', 'sanctuary_of_dawn', 'river_longship');
  const longshipToWreck = planWorldExpeditionRoute(world, 'home_colony', 'poi_sunken_longship', 'river_longship');
  const footToSanctuary = planWorldExpeditionRoute(world, 'home_colony', 'sanctuary_of_dawn', 'foot_caravan');
  const horseToSanctuary = planWorldExpeditionRoute(world, 'home_colony', 'sanctuary_of_dawn', 'horse_cavalry');
  const roverToSanctuary = planWorldExpeditionRoute(world, 'home_colony', 'sanctuary_of_dawn', 'steam_rover');
  const podToSanctuary = planWorldExpeditionRoute(world, 'home_colony', 'sanctuary_of_dawn', 'transport_pod');

  check(
    longshipToVikings.reachable &&
      longshipToVikings.usesSeaLanes &&
      longshipToVikings.chemfuelCost === 0 &&
      longshipToVikings.travelDays >= 2.0,
    `River Longship sails river+sea lanes to Skaldfjord Hall (${longshipToVikings.travelDays}d, 0 fuel)`
  );
  check(
    longshipToSanctuary.reachable &&
      longshipToSanctuary.usesSeaLanes &&
      longshipToSanctuary.chemfuelCost === 0,
    `River Longship sails sea lanes to island Sanctuary of Dawn (${longshipToSanctuary.travelDays}d, 0 fuel)`
  );
  check(
    longshipToWreck.reachable && longshipToWreck.usesSeaLanes && longshipToWreck.chemfuelCost === 0,
    'River Longship reaches Sunken Longship Wreck POI on open ocean sea lane'
  );
  check(
    !footToSanctuary.reachable && !horseToSanctuary.reachable && !roverToSanctuary.reachable,
    'Land modes (Foot/Horse/Steam Rover) cannot cross open ocean to island Sanctuary of Dawn'
  );
  check(
    podToSanctuary.reachable &&
      podToSanctuary.chemfuelCost > 35 &&
      podToSanctuary.travelDays < longshipToSanctuary.travelDays,
    'Transport Pod flies directly over ocean to island Sanctuary of Dawn at high fuel cost'
  );

  // Verify every intermediate tile of River Longship route is water (river or ocean)
  const midLongshipTiles = longshipToVikings.path.slice(1, -1);
  check(
    midLongshipTiles.length > 0 &&
      midLongshipTiles.every((c) => {
        const t = getWorldTile(world, c.x, c.y);
        return t !== null && (t.terrain === 'ocean' || t.terrain === 'river');
      }),
    'River Longship intermediate path tiles are strictly ocean or river'
  );

  // Verify TRAVEL_MODE_SPECS covers all 5 modes with exact speed multipliers
  const allModes: TravelMode[] = [
    'foot_caravan',
    'horse_cavalry',
    'river_longship',
    'steam_rover',
    'transport_pod',
  ];
  check(
    allModes.every((m) => TRAVEL_MODE_SPECS[m].mode === m) &&
      TRAVEL_MODE_SPECS.river_longship.speedMultiplier === 2.2 &&
      TRAVEL_MODE_SPECS.horse_cavalry.speedMultiplier === 1.6 &&
      TRAVEL_MODE_SPECS.steam_rover.speedMultiplier === 2.4 &&
      TRAVEL_MODE_SPECS.transport_pod.speedMultiplier === 8.0,
    'TRAVEL_MODE_SPECS defines exact speed multipliers for all 5 modes'
  );

  // Active expedition progression helper
  const activeExp = createActiveWorldExpedition(world, {
    id: 'exp-1',
    label: 'Longship Fur Trade to Skaldfjord',
    purpose: 'trade',
    partyIds: ['p1', 'p2', 'p3'],
    from: 'home_colony',
    to: 'skaldfjord_hall',
    mode: 'river_longship',
    departedDay: 1,
    cargoLoadKg: 210,
  });
  const midExp = advanceWorldExpedition(activeExp, activeExp.route.travelDays * 0.5);
  const doneExp = advanceWorldExpedition(midExp, activeExp.route.travelDays);
  check(
    activeExp.progressPct === 0 &&
      midExp.progressPct >= 40 &&
      midExp.progressPct <= 60 &&
      doneExp.progressPct === 100 &&
      doneExp.status === 'arrived' &&
      doneExp.etaDaysRemaining === 0,
    'Active expedition advances smoothly from 0% -> ~50% -> 100% arrived with exact ETA'
  );

  // Confirm routing + expedition creation never mutated world state
  check(
    JSON.stringify(world) === worldSnapshotBeforeRouting,
    'planWorldExpeditionRoute and createActiveWorldExpedition are 100% pure (zero mutation)'
  );

  // --------------------------------------------------------------------------
  // 4. Autonomous Living Overworld Simulation, Wars, Territory Shifts & Chronicle Cap
  // --------------------------------------------------------------------------
  const simWorld = generateGrandWorldMap(37088);
  const initialPrices = JSON.stringify(simWorld.regions.map((r) => r.marketPrices));

  // Days 1 & 2 must NOT step (3-day cadence!)
  const d1 = stepGrandWorldTurn(simWorld, 1, 77);
  const d2 = stepGrandWorldTurn(simWorld, 2, 77);
  check(
    !d1.stepped && d1.turnsSimulated === 0 && !d2.stepped && d2.turnsSimulated === 0,
    `stepGrandWorldTurn enforces ${GRAND_WORLD_STEP_INTERVAL_DAYS}-day cadence (no step on Day 1 or 2)`
  );

  // Simulate 60 days (20 discrete 3-day turns) and verify rich world life
  const seenKinds = new Set<string>();
  let totalTerritoryShifts = 0;
  for (let day = 3; day <= 60; day += 3) {
    const res = stepGrandWorldTurn(simWorld, day, 77);
    check(res.stepped && res.turnsSimulated === 1, `Day ${day}: stepped cleanly by 1 turn`);
    check(
      simWorld.chronicle.length <= GRAND_WORLD_MAX_CHRONICLE_EVENTS,
      `Day ${day}: chronicle strictly bounded <= ${GRAND_WORLD_MAX_CHRONICLE_EVENTS} (got ${simWorld.chronicle.length})`
    );
    for (const ev of res.newEvents) seenKinds.add(ev.kind);
    totalTerritoryShifts += res.territorialShifts.length;
  }

  check(seenKinds.has('viking_raid'), 'Autonomous turns emitted Viking Longship coastal raids');
  check(seenKinds.has('spacer_supply_drop'), 'Autonomous turns emitted Spacer orbital supply drops');
  check(seenKinds.has('outlaw_smuggling'), 'Autonomous turns emitted Outlaw Cartel smuggling');
  check(seenKinds.has('sacred_edict'), 'Autonomous turns emitted Sacred Citadel peace/book edicts');
  check(
    totalTerritoryShifts > 0 && Object.keys(simWorld.tileOwnerDeltas).length > 0,
    `Autonomous faction wars produced real territorial shifts on the 16x12 map (${totalTerritoryShifts} shifts)`
  );
  check(
    JSON.stringify(simWorld.regions.map((r) => r.marketPrices)) !== initialPrices,
    'Regional market prices genuinely fluctuated during autonomous world turns'
  );
  check(
    simWorld.chronicle.length === GRAND_WORLD_MAX_CHRONICLE_EVENTS,
    `Chronicle ring buffer filled cleanly to cap ${GRAND_WORLD_MAX_CHRONICLE_EVENTS} after 20 turns`
  );
  // Monotonically increasing chronicle IDs
  let idsAscending = true;
  for (let i = 1; i < simWorld.chronicle.length; i++) {
    if (simWorld.chronicle[i].id <= simWorld.chronicle[i - 1].id) idsAscending = false;
  }
  check(idsAscending, 'Chronicle event IDs remain strictly ascending after ring-buffer trim');

  // Verify all 6 DiplomaticTreatyStatus values are structurally valid and Geopolitics Summary is pure
  const preGeoSnap = JSON.stringify(simWorld);
  const geo = getGrandWorldGeopoliticsSummary(simWorld);
  check(JSON.stringify(simWorld) === preGeoSnap, 'getGrandWorldGeopoliticsSummary is 100% pure (zero mutation)');
  check(
    geo.standings.length === simWorld.factions.length &&
      geo.links.length === simWorld.treaties.length &&
      geo.dominantFactionName.length > 3,
    'Geopolitics summary reports all faction standings, treaty links, and dominant power'
  );
  const validStatuses = new Set<DiplomaticTreatyStatus>([
    'allied',
    'trade_pact',
    'vassal',
    'neutral',
    'embargo',
    'at_war',
  ]);
  check(
    geo.links.every((l) => validStatuses.has(l.status) && !l.statusLabel.includes('_')) &&
      geo.standings.every((s) => !s.archetypeLabel.includes('_') && !s.playerTreatyLabel.includes('_')),
    'Geopolitics summary uses clean English display labels (zero raw snake_case)'
  );
  check(
    geo.totalDynasticMarriages >= 1 && geo.highestTensionPair !== null,
    `Geopolitics tracks dynastic marriages (${geo.totalDynasticMarriages}) and border tension`
  );

  // Verify deterministic jump-step parity (stepping 3 days at a time vs jumping directly to Day 18)
  const wStepByStep = generateGrandWorldMap(5555);
  for (let d = 3; d <= 18; d += 3) stepGrandWorldTurn(wStepByStep, d, 99);
  const wJump = generateGrandWorldMap(5555);
  const jumpRes = stepGrandWorldTurn(wJump, 18, 99);
  check(
    jumpRes.turnsSimulated === 6 && JSON.stringify(wStepByStep) === JSON.stringify(wJump),
    'Jumping directly to Day 18 produces bit-for-bit identical world state as stepping every 3 days'
  );

  // Verify treaty lookup helper
  const pairTreaty = getTreatyBetween(simWorld, 'golden_sun_realm', 'ironcrown_kingdom');
  const pairTreatyRev = getTreatyBetween(simWorld, 'ironcrown_kingdom', 'golden_sun_realm');
  check(
    pairTreaty !== undefined && pairTreaty === pairTreatyRev,
    'getTreatyBetween is symmetric regardless of faction argument order'
  );

  // --------------------------------------------------------------------------
  // 5. Threat Director Real Neighbor Sourcing (findActiveWorldThreatSource)
  // --------------------------------------------------------------------------
  const preThreatSnap = JSON.stringify(simWorld);
  const threatA = findActiveWorldThreatSource(simWorld, 24, 303);
  const threatB = findActiveWorldThreatSource(simWorld, 24, 303);
  check(JSON.stringify(simWorld) === preThreatSnap, 'findActiveWorldThreatSource is 100% pure (zero mutation)');
  check(
    JSON.stringify(threatA) === JSON.stringify(threatB),
    'findActiveWorldThreatSource is 100% deterministic for identical (world, day, seed)'
  );
  check(
    getWorldFactionById(simWorld, threatA.factionId) !== undefined &&
      getWorldSettlementById(simWorld, threatA.originSettlementId) !== undefined &&
      ['N', 'S', 'E', 'W'].includes(threatA.approachDirection) &&
      threatA.raiderRosterHint.length >= 2 &&
      threatA.reason.length > 20,
    `Threat source pulls from REAL neighbor settlement (${threatA.factionName} from ${threatA.originSettlementName} via ${threatA.approachMode})`
  );

  // Provoking Spacer Enclave produces drop-pod strike team threat capability
  const provokedWorld = generateGrandWorldMap(37037);
  applyPlayerDiplomacyAction(provokedWorld, 'red_dust_cartel', 'alliance', 5);
  applyPlayerDiplomacyAction(provokedWorld, 'frostfjord_clans', 'alliance', 5);
  applyPlayerDiplomacyAction(provokedWorld, 'ironcrown_kingdom', 'alliance', 5);
  applyPlayerDiplomacyAction(provokedWorld, 'golden_sun_realm', 'alliance', 5);
  applyPlayerDiplomacyAction(provokedWorld, 'sacred_citadel_order', 'alliance', 5);
  const warRes = applyPlayerDiplomacyAction(provokedWorld, 'orbital_meridian', 'declare_war', 5);
  check(warRes.ok && warRes.treaty === 'at_war', 'Player diplomacy action cleanly updates treaty status');
  const spacerThreat = findActiveWorldThreatSource(provokedWorld, 6, 404);
  check(
    spacerThreat.factionId === 'orbital_meridian' &&
      spacerThreat.approachMode === 'transport_pod' &&
      spacerThreat.raidStyle === 'drop_pod_strike',
    'Provoked Spacer Enclave fields drop-pod strike teams via findActiveWorldThreatSource'
  );

  // --------------------------------------------------------------------------
  // 6. Compact < 6 KB Serialization & 100% Lossless Round-Trip
  // --------------------------------------------------------------------------
  discoverWorldPoi(simWorld, 'poi_bionic_lab', 60);
  applyPlayerDiplomacyAction(simWorld, 'ironcrown_kingdom', 'trade_pact', 60);

  const day0Bytes = measureGrandWorldSaveBytes(world);
  const lateGameBytes = measureGrandWorldSaveBytes(simWorld);
  check(
    day0Bytes < GRAND_WORLD_SAVE_MAX_BYTES,
    `Day 0 compact save is strictly < 6 KB (${day0Bytes} bytes)`
  );
  check(
    lateGameBytes < GRAND_WORLD_SAVE_MAX_BYTES,
    `Late-game Day 60 save (20 chronicle events + territory shifts + POIs) is strictly < 6 KB (${lateGameBytes} bytes)`
  );

  const compactJson = JSON.stringify(serializeGrandWorldMap(simWorld));
  const restored = deserializeGrandWorldMap(JSON.parse(compactJson));
  check(
    JSON.stringify(restored) === JSON.stringify(simWorld),
    'deserializeGrandWorldMap(serializeGrandWorldMap(simWorld)) restores 100% bit-for-bit identical GrandWorldMapState'
  );

  // --------------------------------------------------------------------------
  // 7. Static Audit: Zero Math.random() & Zero NaN
  // --------------------------------------------------------------------------
  const srcPath = path.resolve(process.cwd(), 'src/game/systems/grandWorldMap.ts');
  const srcText = fs.readFileSync(srcPath, 'utf8');
  check(!/Math\.random\b/.test(srcText), 'Static audit: 0 Math.random() in src/game/systems/grandWorldMap.ts');
  check(!/\bNaN\b/.test(JSON.stringify(simWorld)), 'Runtime audit: 0 NaN values in serialized late-game world');
  check(!/\bNaN\b/.test(JSON.stringify(geo)), 'Runtime audit: 0 NaN values in geopolitics summary');

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (5 seeds 16x12 deterministic parity, 7 unique regions, all 5 World Power archetypes + 10 settlements + 5 POIs, all 5 travel modes with realistic multi-day pacing & sea lanes, 20-turn autonomous wars/raids/territory shifts/dynastic politics/<=20 chronicle cap, real neighbor Threat Director sourcing, 100% lossless round-trip at ${day0Bytes}B Day0 / ${lateGameBytes}B Day60 < 6KB, 0 Math.random)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 5).join(' | ')}`;

  return { passed, assertions, summary };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave37GrandWorldMapModule')) {
  runWave37GrandWorldMapModuleTests()
    .then((res) => {
      console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave37GrandWorldMapModule]: ${res.summary}`);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
