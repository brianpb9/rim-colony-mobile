import fs from 'node:fs';
import path from 'node:path';
import {
  ASSAULT_STRATEGIES,
  TACTICAL_MAP_HEIGHT,
  TACTICAL_MAP_WIDTH,
  commandSquadMoveOrTarget,
  computeAssaultDirectionalCoverPct,
  computeLootBundleWeightKg,
  createMapSwitchState,
  createTacticalAssaultState,
  deserializeMapSwitchState,
  deserializeTacticalAssault,
  enterTacticalAssaultMap,
  extractAssaultParty,
  generateTacticalAssaultMap,
  getAssaultStructureAt,
  getAssaultTerrainAt,
  getAssaultTile,
  hasAssaultLineOfSight,
  isAssaultTileWalkable,
  measureAssaultSaveBytes,
  measureMapSwitchSaveBytes,
  openGrandWorldMap,
  prepareOffensiveRaidParty,
  recommendAssaultStrategy,
  returnToHomeColonyFromAssault,
  returnToHomeColonyFromWorld,
  serializeMapSwitchState,
  serializeTacticalAssault,
  setAssaultStrategy,
  stepTacticalAssaultMap,
  type AssaultLootCacheKind,
  type AssaultStrategy,
  type ColonyStockpileLike,
  type MapViewContext,
  type RaidTargetArchetype,
  type StrikeForceMemberInput,
  type TargetSettlementSpec,
} from '../src/game/systems/offensiveRaidMap';

function makeRoster(): StrikeForceMemberInput[] {
  return [
    {
      id: 'p-1',
      name: 'Kira Vance',
      hp: 105,
      maxHp: 105,
      shootingSkill: 13,
      meleeSkill: 9,
      medicalSkill: 7,
      weapon: 'charge_rifle',
      armorPct: 44,
      shieldBeltHp: 35,
      carryCapacityKg: 42,
    },
    {
      id: 'p-2',
      name: 'Bram Holt',
      hp: 110,
      maxHp: 110,
      shootingSkill: 11,
      meleeSkill: 12,
      medicalSkill: 5,
      weapon: 'rifle',
      armorPct: 40,
      shieldBeltHp: 25,
      carryCapacityKg: 44,
    },
    {
      id: 'p-3',
      name: 'Sera Lin',
      hp: 100,
      maxHp: 100,
      shootingSkill: 12,
      meleeSkill: 8,
      medicalSkill: 11,
      weapon: 'rifle',
      armorPct: 38,
      carryCapacityKg: 38,
    },
    {
      id: 'p-4',
      name: 'Doran Pike',
      hp: 112,
      maxHp: 112,
      shootingSkill: 8,
      meleeSkill: 13,
      medicalSkill: 4,
      weapon: 'battle_axe',
      armorPct: 46,
      shieldBeltHp: 30,
      carryCapacityKg: 46,
    },
    {
      id: 'p-5',
      name: 'Mina Rook',
      hp: 102,
      maxHp: 102,
      shootingSkill: 12,
      meleeSkill: 7,
      medicalSkill: 8,
      weapon: 'charge_rifle',
      armorPct: 42,
      carryCapacityKg: 40,
    },
    {
      id: 'p-wounded',
      name: 'Tovin Reed',
      hp: 32,
      maxHp: 100,
      shootingSkill: 8,
      meleeSkill: 6,
      weapon: 'pistol',
    },
    {
      id: 'p-downed',
      name: 'Edda Marsh',
      hp: 12,
      maxHp: 100,
      downed: true,
      weapon: 'bow',
    },
    {
      id: 'p-dead',
      name: 'Corin Vale',
      hp: 0,
      maxHp: 100,
      dead: true,
      weapon: 'knife',
    },
    {
      id: 'p-away',
      name: 'Jora Hale',
      hp: 100,
      maxHp: 100,
      alreadyAway: true,
      weapon: 'rifle',
    },
  ];
}

function makeTargets(): Record<Exclude<RaidTargetArchetype, 'sacred_citadel'>, TargetSettlementSpec> {
  return {
    feudal_kingdom: {
      id: 'ironcrown-keep',
      name: 'Ironcrown Castle',
      factionId: 'ironcrown_kingdom',
      factionName: 'Ironcrown Kingdom',
      archetype: 'feudal_kingdom',
      x: 11,
      y: 4,
      distanceTiles: 5,
      defenseRating: 58,
      wealthTier: 3,
      hasWaterAccess: false,
      goodwill: 35,
    },
    viking_clan: {
      id: 'frostfjord-hold',
      name: 'Frostfjord Stronghold',
      factionId: 'frostfjord_clans',
      factionName: 'Frostfjord Longships',
      archetype: 'viking_clan',
      x: 4,
      y: 2,
      distanceTiles: 6,
      defenseRating: 52,
      wealthTier: 3,
      hasWaterAccess: true,
      goodwill: -20,
    },
    outlaw_syndicate: {
      id: 'red-dust-fort',
      name: 'Red Dust Canyon Fort',
      factionId: 'red_dust_cartel',
      factionName: 'Red Dust Cartel',
      archetype: 'outlaw_syndicate',
      x: 12,
      y: 9,
      distanceTiles: 4,
      defenseRating: 48,
      wealthTier: 2,
      hasWaterAccess: false,
      goodwill: -65,
    },
    spacer_enclave: {
      id: 'meridian-citadel',
      name: 'Orbital Meridian Citadel',
      factionId: 'meridian_guild',
      factionName: 'Orbital Meridian Guild',
      archetype: 'spacer_enclave',
      x: 14,
      y: 6,
      distanceTiles: 7,
      defenseRating: 72,
      wealthTier: 4,
      hasWaterAccess: false,
      goodwill: 10,
    },
  };
}

export async function runWave40OffensiveRaidMapModuleTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  const assert = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(message);
    }
  };

  const roster = makeRoster();
  const targets = makeTargets();

  // ==========================================================================
  // 1. Strike Force Dispatch Validation & Real Provision Debits (Zero Freebies)
  // ==========================================================================
  {
    const stock: ColonyStockpileLike = { meal: 60, medicine: 15, chemfuel: 80 };

    // Reject empty party, duplicates, dead/downed/wounded/away pawns
    const emptyRes = prepareOffensiveRaidParty({
      partyIds: [],
      roster,
      targetSettlement: targets.feudal_kingdom,
      travelMode: 'foot_caravan',
      provisions: { meal: 20, medicine: 3, chemfuel: 0 },
      colonyStockpile: stock,
    });
    assert(!emptyRes.ok, 'Empty strike force must be rejected');
    assert(stock.meal === 60 && stock.medicine === 15, 'Failed dispatch must not debit stockpile');

    const badMembersRes = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-1', 'p-wounded', 'p-downed', 'p-dead', 'p-away', 'p-ghost'],
      roster,
      targetSettlement: targets.feudal_kingdom,
      travelMode: 'foot_caravan',
      provisions: { meal: 40, medicine: 8, chemfuel: 0 },
      colonyStockpile: stock,
    });
    assert(!badMembersRes.ok, 'Duplicate/unfit/away/unknown pawns must be rejected');
    assert(badMembersRes.errors.length >= 5, 'Should report distinct validation errors for unfit pawns');
    assert(stock.meal === 60, 'Stockpile untouched on unfit party error');

    // Reject attacking player home colony or razed/conquered settlements
    const selfRaid = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2'],
      roster,
      targetSettlement: { ...targets.feudal_kingdom, isPlayerHome: true },
      travelMode: 'foot_caravan',
      provisions: { meal: 24, medicine: 3, chemfuel: 0 },
      colonyStockpile: stock,
    });
    assert(!selfRaid.ok, 'Cannot raid player Home Colony');

    const razedRaid = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2'],
      roster,
      targetSettlement: { ...targets.outlaw_syndicate, alreadyRazed: true },
      travelMode: 'foot_caravan',
      provisions: { meal: 24, medicine: 3, chemfuel: 0 },
      colonyStockpile: stock,
    });
    assert(!razedRaid.ok, 'Cannot raid already-razed settlement');

    const conqueredRaid = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2'],
      roster,
      targetSettlement: { ...targets.feudal_kingdom, alreadyConquered: true },
      travelMode: 'foot_caravan',
      provisions: { meal: 24, medicine: 3, chemfuel: 0 },
      colonyStockpile: stock,
    });
    assert(!conqueredRaid.ok, 'Cannot raid already-conquered settlement');

    // Travel mode gates: river_longship needs water access; horse_cavalry needs horses; steam_rover & transport_pod need real Chemfuel
    const dryLongship = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2'],
      roster,
      targetSettlement: targets.feudal_kingdom, // hasWaterAccess: false
      travelMode: 'river_longship',
      provisions: { meal: 24, medicine: 3, chemfuel: 0 },
      colonyStockpile: stock,
    });
    assert(!dryLongship.ok, 'Longship assault must reject inland target without water access');

    const noHorses = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2', 'p-3'],
      roster,
      targetSettlement: targets.feudal_kingdom,
      travelMode: 'horse_cavalry',
      provisions: { meal: 24, medicine: 3, chemfuel: 0 },
      colonyStockpile: stock,
      availableTravelCapabilities: { hasTamedHorses: true, horseCount: 2 },
    });
    assert(!noHorses.ok, 'Horse cavalry must reject when tamed horse count < party size');

    const lowFuelRover = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2'],
      roster,
      targetSettlement: targets.outlaw_syndicate,
      travelMode: 'steam_rover',
      provisions: { meal: 14, medicine: 2, chemfuel: 5 },
      colonyStockpile: stock,
    });
    assert(!lowFuelRover.ok, 'Steam rover must enforce real round-trip Chemfuel minimum');

    const lowFuelPod = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2'],
      roster,
      targetSettlement: targets.spacer_enclave,
      travelMode: 'transport_pod',
      provisions: { meal: 10, medicine: 2, chemfuel: 20 },
      colonyStockpile: stock,
    });
    assert(!lowFuelPod.ok, 'Transport pod must enforce real launch/extraction Chemfuel minimum');

    const lowStock = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2'],
      roster,
      targetSettlement: targets.outlaw_syndicate,
      travelMode: 'foot_caravan',
      provisions: { meal: 20, medicine: 3, chemfuel: 0 },
      colonyStockpile: { meal: 8, medicine: 10, chemfuel: 0 },
    });
    assert(!lowStock.ok, 'Cannot dispatch when colony stockpile lacks packed Meals');

    // Valid atomic dispatch with real Chemfuel debit (Steam Rover)
    const roverStock: ColonyStockpileLike = { meal: 50, medicine: 12, chemfuel: 60 };
    const okRover = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2', 'p-3', 'p-4'],
      roster,
      targetSettlement: targets.outlaw_syndicate,
      travelMode: 'steam_rover',
      provisions: { meal: 18, medicine: 5, chemfuel: 30 },
      colonyStockpile: roverStock,
      currentDay: 14,
      seed: 4040,
    });
    assert(okRover.ok && Boolean(okRover.party), 'Valid Steam Rover strike force should prepare cleanly');
    assert(roverStock.meal === 32, `Expected atomic meal debit (50-18=32), got ${roverStock.meal}`);
    assert(roverStock.medicine === 7, `Expected atomic medicine debit (12-5=7), got ${roverStock.medicine}`);
    assert(roverStock.chemfuel === 30, `Expected atomic chemfuel debit (60-30=30), got ${roverStock.chemfuel}`);
    assert((okRover.party?.maxCarryKg ?? 0) > 400, 'Steam Rover should grant generous cargo carry cap');

    // Valid coastal Viking raid via River Longship (zero chemfuel required!)
    const shipStock: ColonyStockpileLike = { meal: 50, medicine: 12, chemfuel: 0 };
    const okLongship = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2', 'p-3'],
      roster,
      targetSettlement: targets.viking_clan,
      travelMode: 'river_longship',
      provisions: { meal: 18, medicine: 4, chemfuel: 0 },
      colonyStockpile: shipStock,
      availableTravelCapabilities: { hasRiverAccess: true, hasLongshipOrBoat: true },
      currentDay: 16,
      seed: 4041,
    });
    assert(okLongship.ok && Boolean(okLongship.party), 'River Longship raid against coastal fjord must succeed with 0 Chemfuel');
    assert(shipStock.meal === 32 && shipStock.medicine === 8, 'Longship dispatch debits real meals & medicine');
  }

  // ==========================================================================
  // 2. Procedural 24x18 Tactical Assault Map Across All 4 Faction Architectures
  // ==========================================================================
  {
    const countStruct = (rows: string[], targetChar: string): number =>
      rows.reduce((sum, r) => sum + [...r].filter((ch) => ch === targetChar).length, 0);

    const kMap = generateTacticalAssaultMap(targets.feudal_kingdom, 12345);
    const kMapClone = generateTacticalAssaultMap(targets.feudal_kingdom, 12345);
    assert(
      JSON.stringify(kMap) === JSON.stringify(kMapClone),
      'generateTacticalAssaultMap must be 100% deterministic for identical seed'
    );

    const vMap = generateTacticalAssaultMap(targets.viking_clan, 22345);
    const oMap = generateTacticalAssaultMap(targets.outlaw_syndicate, 32345);
    const sMap = generateTacticalAssaultMap(targets.spacer_enclave, 42345);

    for (const [label, m] of [
      ['Feudal Kingdom Castle', kMap],
      ['Viking Longship Fjord', vMap],
      ['Outlaw Canyon Fort', oMap],
      ['High-Tech Spacer Citadel', sMap],
    ] as const) {
      assert(m.width === TACTICAL_MAP_WIDTH && m.height === TACTICAL_MAP_HEIGHT, `${label} must be 24x18`);
      assert(m.terrainRows.length === 18 && m.structureRows.length === 18, `${label} must have 18 rows`);
      assert(
        m.terrainRows.every((r) => r.length === 24) && m.structureRows.every((r) => r.length === 24),
        `${label} every row must be 24 columns`
      );
      assert(m.lootCaches.length >= 4, `${label} must place >= 4 physical loot caches`);
      assert(m.defenders.length >= 5, `${label} must field >= 5 real defenders`);
      for (const cache of m.lootCaches) {
        assert(
          isAssaultTileWalkable(m, cache.x, cache.y),
          `${label} cache ${cache.id} at (${cache.x},${cache.y}) must sit on walkable tile`
        );
      }
      for (const def of m.defenders) {
        assert(
          isAssaultTileWalkable(m, def.x, def.y),
          `${label} defender ${def.name} at (${def.x},${def.y}) must spawn on walkable tile`
        );
      }
    }

    // Feudal Kingdom Castle signatures: stone walls, gatehouse, royal keep floor, treasury, library books, knights & crossbowmen
    assert(countStruct(kMap.structureRows, 'S') >= 50, 'Kingdom Castle must have stone curtain & keep walls');
    assert(countStruct(kMap.structureRows, 'G') >= 2, 'Kingdom Castle must have fortified gatehouse');
    assert(kMap.lootCaches.some((c) => c.kind === 'treasury_silver' && c.contents.silver > 200), 'Kingdom Castle must hold Royal Treasury silver');
    assert(kMap.lootCaches.some((c) => c.kind === 'library_books' && c.contents.books.length >= 1), 'Kingdom Castle must hold Knowledge Books in Royal Library');
    assert(kMap.defenders.some((d) => d.roleLabel.includes('Knight')), 'Kingdom Castle must field Knights');
    assert(kMap.defenders.some((d) => d.weapon === 'crossbow'), 'Kingdom Castle must field Crossbowmen');

    // Viking Longship Fjord signatures: timber palisade, fjord water + walkable pier dock, longhouse wood_floor, silver hoard, shield-wall axe raiders
    assert(countStruct(vMap.structureRows, 'W') >= 40, 'Viking Fjord must have timber palisade & longhouse walls');
    assert(countStruct(vMap.terrainRows, 'w') >= 40, 'Viking Fjord must have fjord water channel');
    assert(countStruct(vMap.terrainRows, 'k') >= 10, 'Viking Fjord must have walkable pier dock');
    assert(countStruct(vMap.terrainRows, 'u') >= 30, 'Viking Fjord must have longhouse wood floor');
    assert(vMap.lootCaches.some((c) => c.kind === 'treasury_silver' && c.contents.silver > 200), 'Viking Fjord must hold Jarl Silver Hoard');
    assert(vMap.defenders.some((d) => d.roleLabel.includes('Axe Raider') && d.weapon === 'battle_axe'), 'Viking Fjord must field Shield-Wall Axe Raiders');

    // Outlaw Canyon Fort signatures: canyon rock ridges, sandbag trenches, chemfuel barrels, weapon stash, bandit skirmishers
    assert(countStruct(oMap.terrainRows, 'r') >= 40, 'Outlaw Canyon Fort must have canyon rock ridges');
    assert(countStruct(oMap.structureRows, 'B') >= 12, 'Outlaw Canyon Fort must have layered sandbag trenches');
    assert(countStruct(oMap.structureRows, 'C') >= 3, 'Outlaw Canyon Fort must place explosive chemfuel barrels');
    assert(oMap.lootCaches.some((c) => c.kind === 'armory_weapons' && c.contents.weapons.length >= 2), 'Outlaw Fort must hold weapon stash');
    assert(oMap.lootCaches.some((c) => c.kind === 'supply_crates' && c.contents.chemfuel > 20), 'Outlaw Fort must hold chemfuel crates');
    assert(oMap.defenders.some((d) => d.roleLabel.includes('Skirmisher')), 'Outlaw Fort must field Bandit Skirmishers');

    // High-Tech Spacer Citadel signatures: steel walls, steel floor, autocannon turrets, bionic lab vault (Bionic Limbs + Components), shield-belt mercs
    assert(countStruct(sMap.structureRows, 'T') >= 50, 'Spacer Citadel must have steel walls');
    assert(countStruct(sMap.terrainRows, 'm') >= 120, 'Spacer Citadel must have steel deck floor');
    assert(sMap.turrets.filter((t) => t.kind === 'autocannon_turret').length >= 2, 'Spacer Citadel must deploy >= 2 Autocannon Turrets');
    const bionicCache = sMap.lootCaches.find((c) => c.kind === 'bionic_vault');
    assert(
      Boolean(bionicCache && bionicCache.contents.bionics.length >= 2 && bionicCache.contents.component >= 8),
      'Spacer Citadel must hold Bionic Lab Vault with Bionic Limbs & Components'
    );
    assert(sMap.defenders.every((d) => d.shieldHp >= 40), 'Spacer Citadel defenders must wear active Shield Belts');

    // Verify all 6 AssaultLootCacheKind values exist across the 4 archetypes
    const seenKinds = new Set<AssaultLootCacheKind>();
    for (const m of [kMap, vMap, oMap, sMap]) {
      for (const c of m.lootCaches) seenKinds.add(c.kind);
    }
    for (const requiredKind of [
      'treasury_silver',
      'armory_weapons',
      'library_books',
      'bionic_vault',
      'supply_crates',
      'prisoner_cage',
    ] as const) {
      assert(seenKinds.has(requiredKind), `Loot cache kind ${requiredKind} must be generated`);
    }

    // Verify all 4 layouts are architecturally distinct
    const sigs = new Set([
      kMap.structureRows.join('|'),
      vMap.structureRows.join('|'),
      oMap.structureRows.join('|'),
      sMap.structureRows.join('|'),
    ]);
    assert(sigs.size === 4, 'All 4 faction architectures must have distinct structure layouts');

    // Verify authentic RimWorld directional cover (55% sandbag, 75% wall/pillar, 0% open ground) & LOS
    assert(
      computeAssaultDirectionalCoverPct(oMap, 9, 7, 4, 7) === 55,
      'Defender behind sandbag trench at (8,7) toward west attacker must get 55% directional cover'
    );
    assert(
      computeAssaultDirectionalCoverPct(kMap, 4, 6, 9, 6) === 75,
      'Unit adjacent to stone pillar (5,6) toward east enemy must get 75% directional cover'
    );
    assert(
      computeAssaultDirectionalCoverPct(kMap, 2, 2, 7, 2) === 0,
      'Unit in open grass with no cover toward enemy must get 0% directional cover'
    );
    assert(
      hasAssaultLineOfSight(oMap, 6, 7, 10, 7),
      'Sandbag trench at (8,7) must NOT block line of sight'
    );
    assert(
      !hasAssaultLineOfSight(kMap, 6, 4, 12, 4),
      'Stone curtain wall at (9,4) must block direct line of sight'
    );
    const tileInfo = getAssaultTile(kMap, 9, 4);
    assert(tileInfo.structure === 'stone_wall' && tileInfo.blocksLos && tileInfo.breachable, 'Tile inspector returns accurate wall properties');
    assert(getAssaultTerrainAt(vMap, 5, 14) === 'pier' && getAssaultStructureAt(kMap, 9, 8) === 'gate', 'Direct terrain/structure getters match grid');
  }

  // ==========================================================================
  // 3. All 5 Tactical Strategies + Manual Orders + Spatial & Behavioral Proof
  // ==========================================================================
  {
    assert(ASSAULT_STRATEGIES.length === 5, 'Exactly 5 tactical assault strategies exported');

    const makeParty = (target: TargetSettlementSpec, seed: number, memberIds = ['p-1', 'p-2', 'p-3', 'p-4']) => {
      const res = prepareOffensiveRaidParty({
        partyIds: memberIds,
        roster,
        targetSettlement: target,
        travelMode: 'horse_cavalry',
        provisions: { meal: 30, medicine: 6, chemfuel: 0 },
        colonyStockpile: { meal: 100, medicine: 30, chemfuel: 100 },
        currentDay: 20,
        seed,
      });
      assert(res.ok && Boolean(res.party), `Helper party prep for ${target.id} must succeed`);
      return res.party!;
    };

    // 3a. Frontal Assault vs Flank Breach spatial divergence on identical Kingdom Castle & seed!
    const frontal = createTacticalAssaultState(makeParty(targets.feudal_kingdom, 7777), 'frontal_assault');
    const flank = createTacticalAssaultState(makeParty(targets.feudal_kingdom, 7777), 'flank_breach');

    stepTacticalAssaultMap(frontal, 8);
    stepTacticalAssaultMap(flank, 8);

    const avgY = (units: typeof frontal.attackers) =>
      units.reduce((s, u) => s + u.y, 0) / Math.max(1, units.length);
    const frontalDistToGate = Math.abs(avgY(frontal.attackers) - frontal.map.mainGate.y);
    const flankDistToFlank = Math.abs(avgY(flank.attackers) - flank.map.flankEntry.y);
    const flankDistToGate = Math.abs(avgY(flank.attackers) - flank.map.mainGate.y);

    assert(
      frontalDistToGate < 2.2,
      `Frontal assault squad should advance along main gate axis (dist=${frontalDistToGate.toFixed(2)})`
    );
    assert(
      flankDistToFlank < flankDistToGate,
      `Flank breach squad should swing toward flank corridor y=${flank.map.flankEntry.y} (avgY=${avgY(flank.attackers).toFixed(2)})`
    );

    // 3b. Suppressive Cover: seeks >=55% directional cover & suppresses enemies/turrets
    const suppressive = createTacticalAssaultState(makeParty(targets.outlaw_syndicate, 8888), 'suppressive_cover');
    const supStep = stepTacticalAssaultMap(suppressive, 12);
    const activeThreat =
      suppressive.defenders.find((d) => !d.dead && !d.downed) ?? suppressive.defenders[0];
    const inCoverCount = suppressive.attackers.filter((a) => {
      if (a.dead || a.downed) return false;
      return computeAssaultDirectionalCoverPct(suppressive.map, a.x, a.y, activeThreat.x, activeThreat.y) >= 55;
    }).length;
    const anyEnemySuppressedOrDamaged = suppressive.defenders.some(
      (d) => d.suppression > 0 || d.hp < d.maxHp || d.downed || d.dead
    );
    assert(inCoverCount >= 1, 'Suppressive cover strategy should position raiders in >= 55% directional cover');
    assert(supStep.shotsFired > 0 && anyEnemySuppressedOrDamaged, 'Suppressive cover should fire and suppress/damage entrenched outlaws');

    // 3c. Manual orders: commandSquadMoveOrTarget (focus target, breach tile, loot cache, move to, extract move)
    const manualAssault = createTacticalAssaultState(makeParty(targets.outlaw_syndicate, 9001), 'frontal_assault');
    const focusRes = commandSquadMoveOrTarget(
      manualAssault,
      manualAssault.defenders[0].x,
      manualAssault.defenders[0].y
    );
    assert(focusRes.ok && focusRes.order?.kind === 'focus_target', 'Tapping defender issues focus_target order');

    const breachRes = commandSquadMoveOrTarget(manualAssault, 9, 8); // chemfuel barrel!
    assert(breachRes.ok && breachRes.order?.kind === 'breach_tile', 'Tapping chemfuel barrel issues breach_tile order');

    const cacheTarget = manualAssault.lootCaches[0];
    const lootOrderRes = commandSquadMoveOrTarget(manualAssault, cacheTarget.x, cacheTarget.y);
    assert(lootOrderRes.ok && lootOrderRes.order?.kind === 'loot_cache', 'Tapping loot cache issues loot_cache order');

    const moveRes = commandSquadMoveOrTarget(manualAssault, 4, 8);
    assert(moveRes.ok && moveRes.order?.kind === 'move_to', 'Tapping open tile issues move_to order');

    const extractMoveRes = commandSquadMoveOrTarget(manualAssault, 0, 8);
    assert(extractMoveRes.ok && extractMoveRes.order?.kind === 'extract_move', 'Tapping west edge issues extract_move order');

    const oobRes = commandSquadMoveOrTarget(manualAssault, 99, 99);
    assert(!oobRes.ok, 'Out-of-bounds manual command must be rejected');

    // 3d. Strategy switching + Emergency Retreat pulls squad cleanly to extraction edge
    const retreatAssault = createTacticalAssaultState(makeParty(targets.viking_clan, 9100), 'frontal_assault');
    stepTacticalAssaultMap(retreatAssault, 8); // push forward first
    const avgXBefore =
      retreatAssault.attackers.reduce((s, a) => s + a.x, 0) / retreatAssault.attackers.length;
    assert(avgXBefore > 3.5, 'Squad should advance forward before emergency retreat');

    const stratChange = setAssaultStrategy(retreatAssault, 'emergency_retreat');
    assert(stratChange.ok && retreatAssault.strategy === 'emergency_retreat', 'setAssaultStrategy switches to emergency_retreat');
    stepTacticalAssaultMap(retreatAssault, 10);
    const consciousRetreat = retreatAssault.attackers.filter((a) => !a.dead && !a.downed);
    assert(
      consciousRetreat.length > 0 && consciousRetreat.every((a) => a.x <= 2.0),
      'Emergency retreat must bring conscious raiders back to west extraction edge'
    );
    assert(retreatAssault.readyToExtract, 'Emergency retreat at edge must mark readyToExtract = true');

    const retreatExtract = extractAssaultParty(retreatAssault);
    assert(retreatExtract.ok && retreatExtract.outcome === 'retreated', 'Extracting after emergency retreat yields retreated outcome');
    assert(!retreatExtract.settlementConquered && !retreatExtract.settlementRazed, 'Retreating must neither conquer nor raze settlement');
    assert(retreatExtract.diplomaticImpact.warDeclared, 'Retreated attack still triggers diplomatic war impact');

    // 3e. Loot and Extract strategy reaches vaults, loots them, and pivots to extraction edge
    const lootRaid = createTacticalAssaultState(
      makeParty(targets.viking_clan, 9200, ['p-1', 'p-2', 'p-3', 'p-4', 'p-5']),
      'loot_and_extract'
    );
    for (let i = 0; i < 20 && !lootRaid.extracted; i++) {
      stepTacticalAssaultMap(lootRaid, 5);
      if (lootRaid.lootCaches.some((c) => c.looted) && lootRaid.readyToExtract) {
        const atEdge = lootRaid.attackers.some((a) => !a.dead && !a.downed && a.x <= 2.0);
        if (atEdge || lootRaid.status === 'victory_secured') break;
      }
    }
    assert(lootRaid.lootCaches.some((c) => c.looted), 'loot_and_extract must physically loot at least one cache');
    assert(lootRaid.carriedWeightKg > 0 && lootRaid.carriedWeightKg <= lootRaid.maxCarryKg, 'Carried loot must be positive and within cargo cap');
    assert(lootRaid.readyToExtract, 'loot_and_extract must become readyToExtract');

    // Autopilot War Commander recommendation helper sanity
    const rec = recommendAssaultStrategy(createTacticalAssaultState(makeParty(targets.spacer_enclave, 9300), 'frontal_assault'));
    assert(rec.strategy === 'flank_breach', 'War Commander recommends flank_breach against twin-autocannon Spacer Citadel');
  }

  // ==========================================================================
  // 4. Real Combat Risk (ZERO Enemy Nerfs!), Chemfuel Barrels & Field Medicine
  // ==========================================================================
  {
    // 4a. Under-equipped lone scout charging Spacer Citadel -> real damage, injuries, wiped out, zero loot!
    const weakScoutRoster: StrikeForceMemberInput[] = [
      {
        id: 'weak-1',
        name: 'Pip Scout',
        hp: 80,
        maxHp: 80,
        shootingSkill: 2,
        meleeSkill: 2,
        weapon: 'pistol',
        armorPct: 0,
      },
    ];
    const scoutPrep = prepareOffensiveRaidParty({
      partyIds: ['weak-1'],
      roster: weakScoutRoster,
      targetSettlement: targets.spacer_enclave,
      travelMode: 'foot_caravan',
      provisions: { meal: 12, medicine: 1, chemfuel: 0 },
      colonyStockpile: { meal: 20, medicine: 5, chemfuel: 0 },
      seed: 5555,
    });
    assert(scoutPrep.ok && Boolean(scoutPrep.party), 'Lone scout raid prepares cleanly');
    const doomedAssault = createTacticalAssaultState(scoutPrep.party!, 'frontal_assault');
    for (let i = 0; i < 25 && doomedAssault.status === 'active'; i++) {
      stepTacticalAssaultMap(doomedAssault, 4);
    }
    const scout = doomedAssault.attackers[0];
    assert(
      scout.injuries.length > 0 && (scout.downed || scout.dead || scout.hp < scout.maxHp * 0.5),
      'Zero enemy nerfs: Spacer Citadel turrets & shield-belt mercs must inflict real wounds/incapacitation on lone scout'
    );
    assert(doomedAssault.status === 'wiped_out', `Lone unarmored scout vs Spacer Citadel should be wiped out (status=${doomedAssault.status})`);
    const failedExt = extractAssaultParty(doomedAssault);
    assert(failedExt.ok && failedExt.outcome === 'wiped_out', 'Wiped-out extraction settles cleanly');
    assert(failedExt.recoveredLoot.silver === 0 && failedExt.survivors.length === 0, 'Wiped-out raid recovers zero loot and zero survivors');
    assert(failedExt.casualties.length === 1, 'Wiped-out scout recorded as real casualty');

    // 4b. Outlaw Canyon Fort: explosive chemfuel barrel detonation + real injuries on both sides
    const outlawPrep = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2', 'p-3', 'p-4', 'p-5'],
      roster,
      targetSettlement: targets.outlaw_syndicate,
      travelMode: 'steam_rover',
      provisions: { meal: 22, medicine: 6, chemfuel: 30 },
      colonyStockpile: { meal: 60, medicine: 20, chemfuel: 60 },
      seed: 6060,
    });
    assert(outlawPrep.ok && Boolean(outlawPrep.party), 'Outlaw Fort assault party prepared');
    const outlawAssault = createTacticalAssaultState(outlawPrep.party!, 'frontal_assault');
    let barrelsBoom = 0;
    for (let i = 0; i < 20 && outlawAssault.status === 'active'; i++) {
      const s = stepTacticalAssaultMap(outlawAssault, 4);
      barrelsBoom += s.barrelsDetonated;
    }
    assert(barrelsBoom >= 1, 'Outlaw Canyon Fort assault should detonate at least one explosive Chemfuel Barrel');
    const anyAttackerHurt = outlawAssault.attackers.some((a) => a.injuries.length > 0 || a.hp < a.maxHp);
    const anyDefenderHurt = outlawAssault.defenders.some((d) => d.injuries.length > 0 || d.downed || d.dead);
    assert(anyAttackerHurt && anyDefenderHurt, 'Real combat must produce authentic wounds on both attackers and defenders');
  }

  // ==========================================================================
  // 5. Carry Capacity Cap Enforcement & ZERO Double-Loot / ZERO Double-Extract
  // ==========================================================================
  {
    const tightPartyRes = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2'],
      roster: roster.map((m) => ({ ...m, carryCapacityKg: 14 })),
      targetSettlement: targets.feudal_kingdom,
      travelMode: 'foot_caravan',
      provisions: { meal: 14, medicine: 2, chemfuel: 0 },
      colonyStockpile: { meal: 50, medicine: 20, chemfuel: 0 },
      seed: 7070,
    });
    assert(tightPartyRes.ok && Boolean(tightPartyRes.party), 'Tight carry-cap party prepares cleanly');
    const tightAssault = createTacticalAssaultState(tightPartyRes.party!, 'loot_and_extract');
    // Force a very tight 12 kg cap and clear defenders to isolate looting mechanics
    tightAssault.maxCarryKg = 12;
    for (const d of tightAssault.defenders) {
      d.dead = true;
      d.downed = true;
      d.hp = 0;
    }
    for (const t of tightAssault.turrets) {
      t.destroyed = true;
      t.hp = 0;
    }
    const vault = tightAssault.lootCaches.find((c) => c.kind === 'treasury_silver')!;
    // Place attacker directly on vault tile
    tightAssault.attackers[0].x = vault.x;
    tightAssault.attackers[0].y = vault.y;
    stepTacticalAssaultMap(tightAssault, 1);

    assert(vault.looted === true, 'Reaching vault tile must set lootCache.looted = true');
    assert(
      tightAssault.carriedWeightKg <= tightAssault.maxCarryKg + 1e-6,
      `Carried weight (${tightAssault.carriedWeightKg} kg) must NEVER exceed maxCarryKg (${tightAssault.maxCarryKg} kg)`
    );
    assert(tightAssault.carriedLoot.silver > 0, 'Squad should carry high-value silver up to capacity');
    const silverAfterFirst = tightAssault.carriedLoot.silver;
    const weightAfterFirst = tightAssault.carriedWeightKg;

    // Step again standing on the exact same vault tile -> ZERO double-loot!
    tightAssault.attackers[0].x = vault.x;
    tightAssault.attackers[0].y = vault.y;
    stepTacticalAssaultMap(tightAssault, 2);
    assert(
      tightAssault.carriedLoot.silver === silverAfterFirst &&
        tightAssault.carriedWeightKg === weightAfterFirst,
      'Standing on an already-looted cache must produce ZERO double-loot'
    );

    // Full extraction -> second extract call must be rejected with ZERO double-loot!
    const firstExt = extractAssaultParty(tightAssault, { postVictoryAction: 'conquer' });
    assert(firstExt.ok && firstExt.settlementConquered && !firstExt.settlementRazed, 'Victory extraction conquers settlement');
    const secondExt = extractAssaultParty(tightAssault);
    assert(!secondExt.ok && secondExt.reason === 'already_extracted', 'Second extractAssaultParty call must fail (zero double-extraction)');
    assert(secondExt.recoveredLoot.silver === 0, 'Duplicate extraction must return 0 loot');
  }

  // ==========================================================================
  // 6. Full End-to-End Conquest & Razing + Diplomatic War Impact + Map Switching
  // ==========================================================================
  {
    const stock: ColonyStockpileLike = { meal: 80, medicine: 25, chemfuel: 100 };
    const prep = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2', 'p-3', 'p-4', 'p-5'],
      roster,
      targetSettlement: targets.feudal_kingdom,
      travelMode: 'horse_cavalry',
      provisions: { meal: 30, medicine: 8, chemfuel: 0 },
      colonyStockpile: stock,
      currentDay: 25,
      seed: 8080,
    });
    assert(prep.ok && Boolean(prep.party), 'Full Kingdom conquest party prepared');

    // Map Switch State Contract: Home Colony -> Grand World -> Tactical Assault -> Peek Home -> Re-Enter -> Extract -> Home Colony
    let viewState = createMapSwitchState();
    const initialView: MapViewContext = viewState.activeView;
    assert(initialView === 'home_colony', 'Initial MapViewContext must be home_colony');

    viewState = openGrandWorldMap(viewState, 25);
    assert(viewState.activeView === 'grand_world' && viewState.previousView === 'home_colony', 'Switch to grand_world');

    const enterRes = enterTacticalAssaultMap(viewState, prep.party!, {
      initialStrategy: 'flank_breach',
      currentDay: 27,
    });
    assert(enterRes.ok && Boolean(enterRes.assault), 'enterTacticalAssaultMap succeeds');
    viewState = enterRes.state;
    assert(
      viewState.activeView === 'tactical_assault' && viewState.homeColonyPausedForAssault,
      'Active view switches to tactical_assault and pauses home colony safely'
    );

    const assault = viewState.activeAssault!;
    // Run first half of assault, then peek back at Home Colony mid-battle!
    stepTacticalAssaultMap(assault, 15);
    const peekHome = returnToHomeColonyFromAssault(viewState, {
      keepAssaultActiveInBackground: true,
      currentDay: 27,
    });
    assert(
      peekHome.ok && peekHome.keptActiveInBackground && peekHome.state.activeView === 'home_colony',
      'Can switch back to home_colony mid-assault while keeping tactical assault live'
    );
    assert(peekHome.state.activeAssault !== null, 'Active assault preserved during background peek');

    // Re-enter live tactical assault and finish conquering the castle + looting Royal Library & Treasury!
    const reenter = enterTacticalAssaultMap(peekHome.state, peekHome.state.activeAssault!, { currentDay: 27 });
    assert(reenter.ok && reenter.state.activeView === 'tactical_assault', 'Re-entering live tactical assault works cleanly');
    viewState = reenter.state;

    for (let i = 0; i < 45 && viewState.activeAssault!.status === 'active'; i++) {
      stepTacticalAssaultMap(viewState.activeAssault!, 4);
    }
    // Sweep caches after securing the castle
    setAssaultStrategy(viewState.activeAssault!, 'loot_and_extract');
    for (let i = 0; i < 20; i++) {
      stepTacticalAssaultMap(viewState.activeAssault!, 4);
      if (viewState.activeAssault!.lootCaches.every((c) => c.looted)) break;
    }

    assert(
      viewState.activeAssault!.status === 'victory_secured',
      `Well-armed 5-raider strike force should conquer Ironcrown Castle (status=${viewState.activeAssault!.status})`
    );
    assert(
      viewState.activeAssault!.carriedLoot.silver > 0 &&
        viewState.activeAssault!.carriedLoot.books.length >= 1,
      'Conquering Kingdom Castle should physically loot Treasury Silver and Royal Library Knowledge Books'
    );

    // Return to Home Colony with full extraction!
    const finishRes = returnToHomeColonyFromAssault(viewState, {
      extractIfReady: true,
      postVictoryAction: 'conquer',
      currentDay: 28,
    });
    assert(finishRes.ok && Boolean(finishRes.extractionResult), 'returnToHomeColonyFromAssault extracts & returns cleanly');
    assert(finishRes.state.activeView === 'home_colony', 'Returned to home_colony after extraction');
    assert(finishRes.state.activeAssault === null, 'activeAssault cleared after extraction');
    assert(finishRes.state.completedRaidHistory.length === 1, 'Compact raid history records completed conquest');

    const ext = finishRes.extractionResult!;
    assert(ext.settlementConquered && !ext.settlementRazed, 'Castle flagged settlementConquered = true');
    assert(ext.recoveredLoot.silver > 0, 'Recovered Treasury Silver returned to Home Colony');
    assert(ext.recoveredLoot.books.length >= 1, 'Recovered Knowledge Books returned to Home Colony');
    assert(ext.captivesRecovered.length >= 1, 'Freed dungeon prisoner or captured defender returned');
    assert(
      ext.diplomaticImpact.goodwillDelta <= -75 &&
        ext.diplomaticImpact.warDeclared &&
        ext.diplomaticImpact.treatyBroken,
      'Conquering a friendly/neutral Kingdom triggers severe diplomatic fallout & broken treaty'
    );

    // Also verify settlementRazed path on Viking Fjord!
    const razePrep = prepareOffensiveRaidParty({
      partyIds: ['p-1', 'p-2', 'p-3', 'p-4', 'p-5'],
      roster,
      targetSettlement: targets.viking_clan,
      travelMode: 'river_longship',
      provisions: { meal: 30, medicine: 8, chemfuel: 0 },
      colonyStockpile: { meal: 60, medicine: 20, chemfuel: 0 },
      currentDay: 30,
      seed: 8089,
    });
    const razeAssault = createTacticalAssaultState(razePrep.party!, 'frontal_assault');
    for (let i = 0; i < 45 && razeAssault.status === 'active'; i++) {
      stepTacticalAssaultMap(razeAssault, 4);
    }
    const razeExt = extractAssaultParty(razeAssault, { razeSettlement: true });
    assert(razeExt.ok && razeExt.settlementRazed && !razeExt.settlementConquered, 'Raze option sets settlementRazed = true');
    assert(razeExt.diplomaticImpact.goodwillDelta <= -90 && razeExt.diplomaticImpact.reputationTag === 'ravager', 'Razing triggers harshest diplomatic ravager fallout');

    // Return from World helper
    const worldThenHome = returnToHomeColonyFromWorld(openGrandWorldMap(finishRes.state, 31), 31);
    assert(worldThenHome.activeView === 'home_colony', 'returnToHomeColonyFromWorld switches cleanly back to home_colony');
  }

  // ==========================================================================
  // 7. Determinism Parity, Zero Math.random() & < 6 KB Compact Serialization
  // ==========================================================================
  {
    const runReplay = () => {
      const p = prepareOffensiveRaidParty({
        partyIds: ['p-1', 'p-2', 'p-3', 'p-4'],
        roster,
        targetSettlement: targets.spacer_enclave,
        travelMode: 'transport_pod',
        provisions: { meal: 20, medicine: 6, chemfuel: 80 },
        colonyStockpile: { meal: 60, medicine: 20, chemfuel: 120 },
        currentDay: 35,
        seed: 99991,
      });
      const a = createTacticalAssaultState(p.party!, 'flank_breach');
      stepTacticalAssaultMap(a, 18);
      return a;
    };
    const replayA = runReplay();
    const replayB = runReplay();
    assert(
      JSON.stringify(replayA) === JSON.stringify(replayB),
      'Two runs with identical inputs & seed must be 100% bit-for-bit identical'
    );

    // Compact serialization (< 6 KB) & lossless round-trip across ALL 4 faction architectures mid-battle!
    for (const [arch, target] of Object.entries(targets) as Array<[string, TargetSettlementSpec]>) {
      const p = prepareOffensiveRaidParty({
        partyIds: ['p-1', 'p-2', 'p-3', 'p-4'],
        roster,
        targetSettlement: target,
        travelMode: target.hasWaterAccess ? 'river_longship' : 'horse_cavalry',
        provisions: { meal: 28, medicine: 6, chemfuel: 0 },
        colonyStockpile: { meal: 80, medicine: 20, chemfuel: 0 },
        currentDay: 22,
        seed: 4444 + arch.length * 17,
      });
      const live = createTacticalAssaultState(p.party!, 'frontal_assault');
      stepTacticalAssaultMap(live, 14); // mid-combat with injuries, damaged walls & combat log!

      const saveBytes = measureAssaultSaveBytes(live);
      assert(
        saveBytes < 6144,
        `${arch} compact serialized assault must be < 6 KB (got ${saveBytes} bytes)`
      );
      const swEntered = enterTacticalAssaultMap(createMapSwitchState(), live, { currentDay: 22 });
      const swBytes = measureMapSwitchSaveBytes(swEntered.state);
      assert(
        swBytes < 6144,
        `${arch} full MapSwitchState compact save must be < 6 KB (got ${swBytes} bytes)`
      );
      const swRestored = deserializeMapSwitchState(serializeMapSwitchState(swEntered.state));
      assert(
        swRestored.activeView === 'tactical_assault' && swRestored.activeAssault?.id === live.id,
        `${arch} MapSwitchState round-trip must restore activeView & live assault`
      );

      const serialized = serializeTacticalAssault(live);
      const restored = deserializeTacticalAssault(serialized);
      assert(
        restored.map.width === 24 &&
          restored.map.height === 18 &&
          restored.map.structureRows.join('|') === live.map.structureRows.join('|') &&
          restored.map.terrainRows.join('|') === live.map.terrainRows.join('|'),
        `${arch} deserialize must losslessly restore 24x18 grid & breached walls`
      );
      assert(
        restored.tickCount === live.tickCount &&
          restored.carriedWeightKg === live.carriedWeightKg &&
          restored.attackers.length === live.attackers.length &&
          restored.defenders.length === live.defenders.length &&
          restored.turrets.length === live.turrets.length,
        `${arch} deserialize must preserve units, turrets, loot weight, and simulation clock`
      );
      // Verify deterministic continuation parity after deserialization!
      stepTacticalAssaultMap(live, 6);
      stepTacticalAssaultMap(restored, 6);
      assert(
        JSON.stringify(live.attackers) === JSON.stringify(restored.attackers) &&
          JSON.stringify(live.defenders) === JSON.stringify(restored.defenders),
        `${arch} post-deserialize simulation must match live continuation deterministically`
      );
    }

    // Static audit: ZERO Math.random() in source file!
    const sourcePath = path.resolve(process.cwd(), 'src/game/systems/offensiveRaidMap.ts');
    const sourceText = fs.readFileSync(sourcePath, 'utf8');
    assert(!/\bMath\.random\b/.test(sourceText), 'offensiveRaidMap.ts must contain ZERO Math.random() calls');
    assert(computeLootBundleWeightKg({ ...replayA.carriedLoot }) === replayA.carriedWeightKg, 'Loot weight accounting matches bundle helper');
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `PASS: Wave 40 Offensive Raid Map & Tactical Assault tests (${assertions} assertions, 0 failures)`
    : `FAIL: ${failures.length} failure(s) out of ${assertions} assertions:\n- ${failures.join('\n- ')}`;

  return { passed, assertions, summary };
}
