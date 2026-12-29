import fs from 'node:fs';
import path from 'node:path';
import {
  createExoplanetNewWorldState,
  createInitialGameState,
  getStartingResources,
  readActiveExoplanetProfile,
  type ActiveExoplanetProfile,
  type CompactExoplanetAlienTechCarryover,
  type CompactExoplanetOffworldEnvelope,
} from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { getSteamGeysers } from '../src/game/colonyIndex';
import { TRAIT_POOL } from '../src/game/constants';
import {
  EXOPLANET_CATALOG,
  EXOPLANET_IDS,
  createColonySupplyPool,
  createOffworldMigrationState,
  deserializeOffworldMigration,
  executeOffworldPlanetMigration,
  type ExoplanetId,
  type ModularStarshipStatus,
  type NewWorldSeedManifest,
  type OffworldLaunchManifest,
} from '../src/game/systems/offworldMigration';
import type { GameState, NaturalObjectType, SkillKey, TerrainType } from '../src/game/types';

const SNAKE_CASE_REGEX = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

const VALID_TERRAINS = new Set<TerrainType>([
  'grass',
  'rich_soil',
  'dirt',
  'sand',
  'snow',
  'water',
  'wood_floor',
  'stone_floor',
]);

const VALID_NATURALS = new Set<NaturalObjectType>([
  'none',
  'tree',
  'berry_bush',
  'rock',
  'steel_ore',
  'crop_rice',
]);

const VALID_TRAIT_NAMES = new Set<string>(TRAIT_POOL.map((t) => t.name));

const ALL_SKILL_KEYS: readonly SkillKey[] = [
  'shooting',
  'melee',
  'construction',
  'mining',
  'growing',
  'cooking',
  'medical',
  'intellectual',
];

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

function makeCompleteStarship(caskets = 6): ModularStarshipStatus {
  return {
    hasReactor: true,
    connectedBeams: 2,
    requiredBeams: 2,
    connectedEngines: 2,
    requiredEngines: 2,
    connectedAiCores: 1,
    requiredAiCores: 1,
    connectedCaskets: caskets,
    requiredCaskets: 1,
    hullComplete: true,
  };
}

function makeRichLaunchSupplies() {
  return createColonySupplyPool({
    wood: 2000,
    steel: 2000,
    stone: 1000,
    raw_food: 1000,
    meal: 500,
    cloth: 400,
    silver: 4000,
    component: 100,
    chemfuel: 1500,
  });
}

function makeRichManifest(
  blueprints: string[] = ['phase_lance_rifle', 'xeno_drive_gravship', 'zero_point_generator'],
  founderCount = 4,
  androidCount = 2,
  bookCount = 3
): OffworldLaunchManifest {
  const founderPool = [
    { id: 'f-elena', name: 'Elena Vance', dynastyRole: 'Matriarch', generation: 2, specialty: 'Research' },
    { id: 'f-marcus', name: 'Marcus Hale', dynastyRole: 'Marshal', generation: 2, specialty: 'Defense' },
    { id: 'f-soren', name: 'Soren Kael', dynastyRole: 'Chief Engineer', generation: 2, specialty: 'Construction' },
    { id: 'f-lyra', name: 'Lyra Chen', dynastyRole: 'Master Botanist', generation: 3, specialty: 'Botany' },
    { id: 'f-doran', name: 'Doran Pike', dynastyRole: 'Lead Geologist', generation: 3, specialty: 'Mining' },
    { id: 'f-mira', name: 'Mira Sol', dynastyRole: 'Chief Surgeon', generation: 3, specialty: 'Medical' },
    { id: 'f-tomas', name: 'Tomas Reed', dynastyRole: 'Quartermaster', generation: 3, specialty: 'Cooking' },
    { id: 'f-aria', name: 'Aria Ward', dynastyRole: 'Vanguard Blade', generation: 3, specialty: 'Melee' },
  ];
  const androidPool = [
    { id: 'a-vega', name: 'Vega-7', chassisTier: 'Xeno-Android' },
    { id: 'a-orion', name: 'Orion-3', chassisTier: 'Ascended Chassis' },
    { id: 'a-lyra', name: 'Helios-9', chassisTier: 'Archon Frame' },
    { id: 'a-extra1', name: 'Kestrel-4', chassisTier: 'Xeno-Android' },
    { id: 'a-extra2', name: 'Nova-5', chassisTier: 'Xeno-Android' },
  ];
  const bookPool = [
    { id: 'bk-1', title: 'Treatise of Iron Citadels', doctrineId: 'fortification' },
    { id: 'bk-2', title: 'Agrarian Hydrology Codex', doctrineId: 'agriculture' },
    { id: 'bk-3', title: 'Stellar Cartography Atlas', doctrineId: 'navigation' },
    { id: 'bk-4', title: 'Frontier Triage Compendium', doctrineId: 'medicine' },
    { id: 'bk-5', title: 'Foundry Metallurgy Ledger', doctrineId: 'metallurgy' },
    { id: 'bk-6', title: 'Chronicles of Drift Seven', doctrineId: 'history' },
    { id: 'bk-7', title: 'Civic Charter Almanac', doctrineId: 'governance' },
    { id: 'bk-8', title: 'Solar Array Schematics', doctrineId: 'power' },
    { id: 'bk-9', title: 'Overflow Folio Nine', doctrineId: 'overflow' },
    { id: 'bk-10', title: 'Overflow Folio Ten', doctrineId: 'overflow' },
  ];
  return {
    founders: founderPool.slice(0, founderCount),
    androids: androidPool.slice(0, androidCount),
    knowledgeBooks: bookPool.slice(0, bookCount),
    decodedAlienBlueprints: blueprints,
  };
}

function produceRealManifest(
  exoplanetId: ExoplanetId,
  seed: number,
  options?: {
    blueprints?: string[];
    founderCount?: number;
    androidCount?: number;
    bookCount?: number;
    gravshipCount?: number;
    colonyName?: string;
    dynastyName?: string;
  }
): NewWorldSeedManifest {
  const migState = createOffworldMigrationState(seed, 42);
  const supplies = makeRichLaunchSupplies();
  const blueprints = options?.blueprints ?? ['phase_lance_rifle', 'zero_point_generator'];
  const founderCount = options?.founderCount ?? 4;
  const androidCount = options?.androidCount ?? 2;
  const bookCount = options?.bookCount ?? 3;
  const gravshipCount = options?.gravshipCount ?? (exoplanetId === 'archon_relic_world' ? 1 : 0);

  const res = executeOffworldPlanetMigration(migState, {
    day: 42,
    colonyName: options?.colonyName ?? 'New Horizon',
    dynastyName: options?.dynastyName ?? 'House Vance',
    eraReached: blueprints.length > 0 ? 'alien' : 'spacer',
    exoplanetId,
    starship: makeCompleteStarship(Math.max(1, founderCount)),
    alienTech: {
      xenoDriveGravshipBuilt: gravshipCount,
      decodedAlienBlueprints: blueprints,
      ascendedAndroidCount: Math.max(androidCount, 4),
    },
    supplies,
    manifest: makeRichManifest(blueprints, founderCount, androidCount, bookCount),
  });
  if (!res.ok || !res.seedManifest) {
    throw new Error(`Failed to generate seedManifest for ${exoplanetId}: ${res.reason}`);
  }
  return res.seedManifest;
}

function makeSeededBaseline(
  seed: number,
  biome: GameState['biome'],
  difficulty: GameState['difficulty'] = 'classic',
  colonyName = 'Baseline'
): GameState {
  return runWithClock({ rng: seed >>> 0 || 5101, sequence: 0, remainder: 0 }, () =>
    createInitialGameState(
      colonyName,
      biome,
      difficulty,
      'crashlanded',
      undefined,
      undefined,
      false,
      false,
      false,
      false,
      seed >>> 0 || 5101
    )
  );
}

function countTerrain(state: GameState, terrain: TerrainType): number {
  let count = 0;
  for (const row of state.tiles) {
    for (const tile of row) {
      if (tile.terrain === terrain) count += 1;
    }
  }
  return count;
}

function countNatural(state: GameState, natural: NaturalObjectType): number {
  let count = 0;
  for (const row of state.tiles) {
    for (const tile of row) {
      if (tile.natural === natural) count += 1;
    }
  }
  return count;
}

function countAncientSealWalls(state: GameState): number {
  let count = 0;
  for (const row of state.tiles) {
    for (const tile of row) {
      if (tile.structure && tile.structure.type === 'stone_wall' && tile.structure.isAncientSeal) {
        count += 1;
      }
    }
  }
  return count;
}

function getLivingExpansion(state: GameState): {
  activeExoplanet?: ActiveExoplanetProfile;
  offworld?: CompactExoplanetOffworldEnvelope;
  alienTech?: CompactExoplanetAlienTechCarryover;
} | undefined {
  return (state as unknown as {
    livingExpansion?: {
      activeExoplanet?: ActiveExoplanetProfile;
      offworld?: CompactExoplanetOffworldEnvelope;
      alienTech?: CompactExoplanetAlienTechCarryover;
    };
  }).livingExpansion;
}

function deterministicSnapshot(state: GameState): string {
  const { lastPlayedRealTime: _ignoredTime, ...rest } = state;
  return JSON.stringify(rest);
}

export function runWave51ExoplanetNewWorldTests(): {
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
    throw new Error('Non-seeded RNG call detected during Wave 51 Exoplanet New-World tests!');
  };

  try {
    // =========================================================================
    // 1. World #1 Homeworld Isolation & Zero-Mutation Read-Only Profile Check
    // =========================================================================
    for (const biome of ['temperate', 'desert', 'tundra'] as const) {
      const homeworld = makeSeededBaseline(51001, biome, 'classic', 'New Horizon');
      const beforeSnap = deterministicSnapshot(homeworld);
      const profile = readActiveExoplanetProfile(homeworld);
      const afterSnap = deterministicSnapshot(homeworld);

      check(profile === null, `World #1 ${biome} homeworld returns null from readActiveExoplanetProfile`);
      check(
        getLivingExpansion(homeworld) === undefined,
        `World #1 ${biome} homeworld has no livingExpansion attached by createInitialGameState`
      );
      check(
        beforeSnap === afterSnap,
        `readActiveExoplanetProfile performs zero mutation on World #1 ${biome} homeworld`
      );
      check(
        homeworld.day === 1 && homeworld.nextEventAt === 70 && homeworld.directorState?.tension === 10,
        `World #1 ${biome} homeworld keeps standard Day 1 timing and tension unchanged`
      );
    }

    // =========================================================================
    // 2. All 4 Exoplanets Real Playable Worlds, Terrain Modifiers & Zero Freebies
    // =========================================================================

    // --- 2A. Verdant Gaia-IV (verdant_gaia) ---
    const verdantManifest = produceRealManifest('verdant_gaia', 51101, {
      founderCount: 3,
      androidCount: 1,
      bookCount: 3,
      blueprints: [],
    });
    const verdantBaseline = makeSeededBaseline(verdantManifest.seed, 'temperate', 'classic', 'Verdant Haven');
    const verdantState = createExoplanetNewWorldState(verdantManifest, {
      difficulty: 'classic',
      colonyName: 'Verdant Haven',
    });

    const verdantRichBefore = countTerrain(verdantBaseline, 'rich_soil');
    const verdantRichAfter = countTerrain(verdantState, 'rich_soil');
    const verdantRichAdded = verdantRichAfter - verdantRichBefore;
    check(
      verdantState.biome === 'temperate' && verdantState.day === 1,
      'Verdant Gaia-IV boots playable Day-1 temperate world'
    );
    check(
      verdantRichAdded > 0 && verdantRichAdded <= 14,
      `Verdant Gaia-IV enriches up to 14 safe open ground tiles into rich_soil (added=${verdantRichAdded})`
    );
    check(
      verdantRichAdded === 14,
      `Verdant Gaia-IV enriches exact 14 safe open tiles on standard temperate map (added=${verdantRichAdded})`
    );
    // Verify none of the enriched rich_soil tiles broke water/structures/zones
    let verdantInvalidEnrichment = 0;
    for (let y = 0; y < verdantState.height; y += 1) {
      for (let x = 0; x < verdantState.width; x += 1) {
        const tAfter = verdantState.tiles[y][x];
        const tBefore = verdantBaseline.tiles[y][x];
        if (tAfter.terrain === 'rich_soil' && tBefore.terrain !== 'rich_soil') {
          if (
            tBefore.terrain === 'water' ||
            tBefore.natural !== 'none' ||
            tBefore.structure !== null ||
            tBefore.blueprint !== null ||
            tBefore.zone !== 'none'
          ) {
            verdantInvalidEnrichment += 1;
          }
        }
      }
    }
    check(
      verdantInvalidEnrichment === 0,
      'Verdant Gaia-IV rich_soil enrichment strictly avoids water, natural obstacles, structures, and zones'
    );

    // --- 2B. Crystalline Forge-IX (crystalline_forge) ---
    const forgeManifest = produceRealManifest('crystalline_forge', 51202, {
      founderCount: 3,
      androidCount: 2,
      bookCount: 2,
      blueprints: ['phase_lance_rifle'],
    });
    const forgeBaseline = makeSeededBaseline(forgeManifest.seed, 'desert', 'classic', 'Basalt Forge');
    const forgeState = createExoplanetNewWorldState(forgeManifest, {
      difficulty: 'classic',
      colonyName: 'Basalt Forge',
    });
    const forgeProfile = readActiveExoplanetProfile(forgeState);
    const forgeBaseGeysers = getSteamGeysers(forgeBaseline);
    const forgeCx = forgeState.landing?.x ?? Math.floor(forgeState.width / 2);
    const forgeCy = forgeState.landing?.y ?? Math.floor(forgeState.height / 2);

    check(
      forgeState.biome === 'desert' && forgeProfile !== null && forgeProfile.id === 'crystalline_forge',
      'Crystalline Forge-IX boots playable Day-1 desert world with canonical crystalline_forge id'
    );
    check(
      Array.isArray(forgeProfile?.geo) && forgeProfile!.geo!.length === 2,
      'Crystalline Forge-IX seeds exact 2 extra geothermal steam geyser spots'
    );
    if (forgeProfile?.geo && forgeProfile.geo.length === 2) {
      let geoSafe = true;
      for (const [gx, gy] of forgeProfile.geo) {
        const tile = forgeState.tiles[gy]?.[gx];
        const baseTile = forgeBaseline.tiles[gy]?.[gx];
        const distFromLanding = Math.hypot(gx - forgeCx, gy - forgeCy);
        const clashesBaseGeyser = forgeBaseGeysers.some((g) => Math.hypot(g.x - gx, g.y - gy) < 4);
        if (
          !tile ||
          !baseTile ||
          baseTile.terrain === 'water' ||
          baseTile.structure !== null ||
          baseTile.zone !== 'none' ||
          tile.terrain !== 'dirt' ||
          tile.natural !== 'none' ||
          tile.structure !== null ||
          distFromLanding < 8 ||
          clashesBaseGeyser
        ) {
          geoSafe = false;
        }
      }
      const [g1, g2] = forgeProfile.geo;
      check(
        geoSafe && Math.hypot(g1[0] - g2[0], g1[1] - g2[1]) >= 6,
        'Crystalline Forge-IX 2 extra geothermal spots avoid landing, water, structures, base geysers, and each other'
      );
    }

    const forgeOreBefore = countNatural(forgeBaseline, 'steel_ore');
    const forgeOreAfter = countNatural(forgeState, 'steel_ore');
    check(
      forgeOreAfter - forgeOreBefore === 10,
      `Crystalline Forge-IX enriches exact 10 safe rocky/mountain tiles into steel_ore (added=${forgeOreAfter - forgeOreBefore})`
    );
    // Zero free built geothermal_generator structures
    let freeGeoBuilt = 0;
    for (const row of forgeState.tiles) {
      for (const tile of row) {
        if (tile.structure?.type === 'geothermal_generator') freeGeoBuilt += 1;
      }
    }
    check(freeGeoBuilt === 0, 'Crystalline Forge-IX grants 0 free prebuilt geothermal generators');

    // --- 2C. Archon Prime (archon_relic_world) ---
    const archonBps = ['phase_lance_rifle', 'xeno_drive_gravship', 'zero_point_generator', 'bio_alloy_wall'];
    const archonManifest = produceRealManifest('archon_relic_world', 51303, {
      founderCount: 4,
      androidCount: 3,
      bookCount: 4,
      blueprints: archonBps,
      gravshipCount: 1,
    });
    const archonBaseline = makeSeededBaseline(archonManifest.seed, 'temperate', 'classic', 'Archon Sanctum');
    const archonState = createExoplanetNewWorldState(archonManifest, {
      difficulty: 'classic',
      colonyName: 'Archon Sanctum',
    });
    const archonExp = getLivingExpansion(archonState);
    const archonCx = archonState.landing?.x ?? Math.floor(archonState.width / 2);
    const archonCy = archonState.landing?.y ?? Math.floor(archonState.height / 2);

    check(
      archonState.biome === 'temperate' && archonExp?.activeExoplanet?.id === 'archon_relic_world',
      'Archon Prime boots playable Day-1 temperate relic world with canonical archon_relic_world id'
    );
    check(
      countAncientSealWalls(archonState) === 8 && countAncientSealWalls(archonBaseline) === 0,
      'Archon Prime seeds 2 ancient ruin sites (8 ancient-sealed corner stone walls total)'
    );
    check(
      countTerrain(archonState, 'stone_floor') - countTerrain(archonBaseline, 'stone_floor') === 18,
      'Archon Prime lays two 3x3 ancient stone_floor ruin foundations (+18 stone_floor tiles)'
    );
    check(
      Boolean(archonExp?.alienTech && archonExp.alienTech.archonRuinSites?.length === 2),
      'Archon Prime records 2 ancient ruin site coordinates in compact livingExpansion.alienTech'
    );
    if (archonExp?.alienTech?.archonRuinSites) {
      let ruinsSafeAndOpen = true;
      for (const [rx, ry] of archonExp.alienTech.archonRuinSites) {
        if (Math.hypot(rx - archonCx, ry - archonCy) < 13) ruinsSafeAndOpen = false;
        // Center and 4 cardinal entrances must remain open (no blocking wall)
        const openOffsets = [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const;
        for (const [dx, dy] of openOffsets) {
          const t = archonState.tiles[ry + dy]?.[rx + dx];
          if (!t || t.terrain !== 'stone_floor' || t.structure !== null) ruinsSafeAndOpen = false;
        }
        // 4 corners must have ancient sealed stone walls
        const cornerOffsets = [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ] as const;
        for (const [dx, dy] of cornerOffsets) {
          const t = archonState.tiles[ry + dy]?.[rx + dx];
          if (!t || t.structure?.type !== 'stone_wall' || !t.structure.isAncientSeal) {
            ruinsSafeAndOpen = false;
          }
        }
      }
      check(
        ruinsSafeAndOpen,
        'Archon Prime ancient ruin sites sit safely on outer tiles (dist >= 13) with 4 open cardinal entrances'
      );
    }
    check(
      Boolean(
        archonExp?.alienTech &&
          archonExp.alienTech.decodedBlueprints.length === archonBps.length &&
          archonBps.every((bp) => archonExp.alienTech!.decodedBlueprints.includes(bp)) &&
          archonExp.alienTech.archonSignalResonance > 0
      ),
      'Archon Prime carries decodedAlienBlueprints into compact livingExpansion.alienTech with positive Archon signal resonance'
    );

    // --- 2D. Crimson Frontier (crimson_frontier) ---
    const crimsonManifest = produceRealManifest('crimson_frontier', 51404, {
      founderCount: 3,
      androidCount: 1,
      bookCount: 2,
      blueprints: ['adaptive_phase_exo_armor'],
    });
    const crimsonBaseline = makeSeededBaseline(crimsonManifest.seed, 'tundra', 'merciless', 'Iron Bastion');
    const crimsonState = createExoplanetNewWorldState(crimsonManifest, {
      difficulty: 'merciless',
      colonyName: 'Iron Bastion',
    });

    check(
      crimsonState.biome === 'tundra' && crimsonState.difficulty === 'merciless',
      'Crimson Frontier boots playable Day-1 tundra world respecting chosen difficulty'
    );
    check(
      crimsonState.nextEventAt < crimsonBaseline.nextEventAt && crimsonState.nextEventAt >= 30,
      `Crimson Frontier tightens initial nextEventAt (${crimsonState.nextEventAt} < ${crimsonBaseline.nextEventAt}) for heightened frontier threat readiness`
    );
    check(
      (crimsonState.directorState?.tension ?? 0) > (crimsonBaseline.directorState?.tension ?? 0),
      `Crimson Frontier elevates initial storyteller tension (${crimsonState.directorState?.tension} > ${crimsonBaseline.directorState?.tension})`
    );
    // Verify ZERO enemy nerfs (faction strengths never lowered)
    const crimsonHostilesNotNerfed = (crimsonState.factions ?? []).every((fac, idx) => {
      const baseFac = crimsonBaseline.factions?.[idx];
      return !baseFac || fac.strength >= baseFac.strength;
    });
    check(crimsonHostilesNotNerfed, 'Crimson Frontier NEVER nerfs enemy faction strength');

    // =========================================================================
    // 3. Universal Zero-Freebies, Valid Tile Types & Compact Persistence Audit
    // =========================================================================
    const exoStates: Array<{
      id: ExoplanetId;
      state: GameState;
      baseline: GameState;
      difficulty: GameState['difficulty'];
      manifest: NewWorldSeedManifest;
    }> = [
      { id: 'verdant_gaia', state: verdantState, baseline: verdantBaseline, difficulty: 'classic', manifest: verdantManifest },
      { id: 'crystalline_forge', state: forgeState, baseline: forgeBaseline, difficulty: 'classic', manifest: forgeManifest },
      { id: 'archon_relic_world', state: archonState, baseline: archonBaseline, difficulty: 'classic', manifest: archonManifest },
      { id: 'crimson_frontier', state: crimsonState, baseline: crimsonBaseline, difficulty: 'merciless', manifest: crimsonManifest },
    ];

    for (const item of exoStates) {
      const { id, state, baseline, difficulty, manifest } = item;
      const spec = EXOPLANET_CATALOG[id];
      const expectedRes = getStartingResources('crashlanded', spec.recommendedBiome, difficulty);

      // Zero free resources
      const resMatchesExact =
        state.resources.wood === expectedRes.wood &&
        state.resources.steel === expectedRes.steel &&
        state.resources.stone === expectedRes.stone &&
        state.resources.raw_food === expectedRes.raw_food &&
        state.resources.meal === expectedRes.meal &&
        state.resources.medicine === expectedRes.medicine &&
        state.resources.silver === expectedRes.silver &&
        (state.resources.component ?? 0) === (expectedRes.component ?? 0) &&
        (state.resources.chemfuel ?? 0) === 0;
      check(resMatchesExact, `${spec.name}: ZERO free silver/wood/food/steel/component/chemfuel resources`);

      // Zero extra ground items dropped
      check(
        state.groundItems.length === baseline.groundItems.length &&
          state.groundItems.every(
            (g, idx) =>
              g.type === baseline.groundItems[idx].type && g.amount === baseline.groundItems[idx].amount
          ),
        `${spec.name}: ZERO extra ground items dropped beyond standard Day-1 baseline`
      );

      // Zero free tech unlocks
      const anyFreeTechUnlocked = Object.values(state.research.unlocked).some(Boolean);
      check(!anyFreeTechUnlocked, `${spec.name}: ZERO free tech tree unlocks on Day 1`);

      // All tiles strictly use valid TerrainType & NaturalObjectType from types.ts
      let invalidTileCount = 0;
      for (const row of state.tiles) {
        for (const tile of row) {
          if (!VALID_TERRAINS.has(tile.terrain) || !VALID_NATURALS.has(tile.natural)) {
            invalidTileCount += 1;
          }
        }
      }
      check(invalidTileCount === 0, `${spec.name}: 100% of tiles use valid TerrainType & NaturalObjectType`);

      // Compact persistence budgets (< 450 B activeExoplanet, < 1.4 KB offworld)
      const exp = getLivingExpansion(state);
      check(Boolean(exp?.activeExoplanet && exp?.offworld), `${spec.name}: persists both livingExpansion.activeExoplanet and livingExpansion.offworld`);

      const activeBytes = utf8ByteLength(JSON.stringify(exp?.activeExoplanet ?? {}));
      const offworldBytes = utf8ByteLength(JSON.stringify(exp?.offworld ?? {}));
      check(
        activeBytes > 0 && activeBytes < 450,
        `${spec.name}: livingExpansion.activeExoplanet is strictly < 450 B (${activeBytes} B)`
      );
      check(
        offworldBytes > 0 && offworldBytes < 1400,
        `${spec.name}: livingExpansion.offworld is strictly < 1.4 KB (${offworldBytes} B)`
      );
      check(
        exp?.offworld?.v === 1 && exp?.offworld?.d === 1 && typeof exp?.offworld?.p === 'object',
        `${spec.name}: livingExpansion.offworld uses Wave 50 Track 1 compact envelope { v: 1, d: 1, p }`
      );

      // Lossless offworld deserialization round-trip
      const decodedOffworld = deserializeOffworldMigration(JSON.stringify(exp!.offworld!.p));
      check(
        decodedOffworld.worldNumber === manifest.worldNumber &&
          decodedOffworld.currentExoplanetId === id &&
          decodedOffworld.currentPlanetName === spec.name &&
          decodedOffworld.totalMigrationsCompleted >= 1 &&
          decodedOffworld.legacyArchive.length === 1 &&
          decodedOffworld.legacyArchive[0].destinationExoplanetId === id,
        `${spec.name}: livingExpansion.offworld round-trips losslessly through deserializeOffworldMigration`
      );

      // Zero-mutation readActiveExoplanetProfile parity + defensive clone isolation
      const snapPreRead = deterministicSnapshot(state);
      const readProfile = readActiveExoplanetProfile(state);
      const snapPostRead = deterministicSnapshot(state);
      check(
        snapPreRead === snapPostRead &&
          readProfile !== null &&
          readProfile.id === id &&
          readProfile.name === spec.name &&
          readProfile.worldNumber === manifest.worldNumber,
        `${spec.name}: readActiveExoplanetProfile is pure zero-mutation and matches activeExoplanet`
      );
      if (readProfile) {
        readProfile.name = 'MUTATED';
        readProfile.modifiers.threatScale = 99;
        const reRead = readActiveExoplanetProfile(state);
        check(
          reRead?.name === spec.name && reRead?.modifiers.threatScale !== 99,
          `${spec.name}: mutating returned profile object does not mutate GameState`
        );
      }

      // Plain-English Chronicle in eventLog, eventHistory, worldNews (0 raw snake_case leaks!)
      const hasLandfallLog = (state.eventLog ?? []).some(
        (line) => line.includes(spec.name) && line.includes(`World ${manifest.worldNumber}`)
      );
      const hasLandfallHist = (state.eventHistory ?? []).some(
        (h) => h.title.includes(spec.name) && h.detail.includes(manifest.dynastyName)
      );
      check(hasLandfallLog && hasLandfallHist, `${spec.name}: records plain-English landing Chronicle in eventLog & eventHistory`);

      const allChronicleText = [
        state.openingEventTitle ?? '',
        ...(state.eventLog ?? []),
        ...(state.worldNews ?? []),
        ...(state.eventHistory ?? []).flatMap((h) => [h.title, h.detail]),
        ...decodedOffworld.chronicle.map((c) => c.text),
      ];
      const leakedSnake = allChronicleText.find((line) => SNAKE_CASE_REGEX.test(line));
      check(!leakedSnake, `${spec.name}: 0 raw snake_case leaks in Chronicle/eventLog/eventHistory/worldNews${leakedSnake ? ` (found: ${leakedSnake})` : ''}`);
    }

    // =========================================================================
    // 4. Deterministic Seed Parity (Same Seed === Identical; Diff Seed !==)
    // =========================================================================
    for (const exoId of EXOPLANET_IDS) {
      const m = produceRealManifest(exoId, 61000 + EXOPLANET_IDS.indexOf(exoId) * 17, {
        founderCount: 5,
        androidCount: 3,
        bookCount: 4,
        blueprints: ['phase_lance_rifle', 'zero_point_generator'],
        gravshipCount: 1,
      });
      const runA = createExoplanetNewWorldState(m, { difficulty: 'classic', colonyName: 'Parity Reach' });
      const runB = createExoplanetNewWorldState(m, { difficulty: 'classic', colonyName: 'Parity Reach' });
      check(
        deterministicSnapshot(runA) === deterministicSnapshot(runB),
        `Deterministic seed parity: ${EXOPLANET_CATALOG[exoId].name} reproduces identical world state across runs`
      );
    }

    const diffSeedManifest: NewWorldSeedManifest = {
      ...verdantManifest,
      seed: verdantManifest.seed + 7919,
    };
    const verdantDiff = createExoplanetNewWorldState(diffSeedManifest, {
      difficulty: 'classic',
      colonyName: 'Verdant Haven',
    });
    check(
      verdantDiff.mapSeed !== verdantState.mapSeed &&
        deterministicSnapshot(verdantDiff) !== deterministicSnapshot(verdantState),
      'Distinct manifest.seed produces a distinct deterministic planetary layout'
    );

    // =========================================================================
    // 5. Interstellar Legacy Carryover: 6 Founders, 3 Androids, 8 Books, 14 BPs
    // =========================================================================
    const maxBlueprints = [
      'phase_lance_rifle',
      'singularity_arc_cannon',
      'plasma_edge_glaive',
      'adaptive_phase_exo_armor',
      'xeno_android_chassis',
      'anti_grav_skimmer',
      'phase_gate_teleporter',
      'xeno_drive_gravship',
      'holographic_dream_dome',
      'zero_g_arena',
      'empathic_resonance_spire',
      'zero_point_generator',
      'bio_alloy_wall',
      'molecular_synth_kitchen',
    ];
    const maxManifest: NewWorldSeedManifest = {
      worldNumber: 4,
      seed: 995151,
      exoplanetId: 'crystalline_forge',
      exoplanetName: 'Crystalline Forge-IX',
      recommendedBiome: 'desert',
      startingDay: 1,
      originColonyName: 'New Horizon Citadel Alpha',
      originWorldNumber: 3,
      vesselMode: 'dual_fleet',
      dynastyName: 'House Sovereign Vanguard',
      heirloomFounders: makeRichManifest(maxBlueprints, 8, 5, 10).founders as NewWorldSeedManifest['heirloomFounders'],
      xenoAndroids: makeRichManifest(maxBlueprints, 8, 5, 10).androids as NewWorldSeedManifest['xenoAndroids'],
      knowledgeBooks: makeRichManifest(maxBlueprints, 8, 5, 10).knowledgeBooks as NewWorldSeedManifest['knowledgeBooks'],
      decodedAlienBlueprints: maxBlueprints,
      alliedStarFederationPartners: 3,
      worldModifiers: { ...EXOPLANET_CATALOG.crystalline_forge.worldModifiers },
      legacyPrestigeTotal: 720,
      chronicleHeadline: 'World 3 ascended to Crystalline Forge-IX.',
    };

    const maxState = createExoplanetNewWorldState(maxManifest, {
      difficulty: 'classic',
      colonyName: 'Sovereign Forge',
    });
    const maxExp = getLivingExpansion(maxState);
    const maxProfile = readActiveExoplanetProfile(maxState);
    const activeColonists = maxState.pawns.filter((p) => p.faction === 'colony' && !p.dead && !p.downed);

    check(
      activeColonists.length === 6 && maxProfile?.foundersCarried === 6,
      `Caps and maps up to 6 Heirloom Founders onto playable Day-1 starter colonists (got ${activeColonists.length})`
    );
    check(
      maxProfile?.androidsCarried === 3 && maxExp?.alienTech?.xenoAndroids.length === 3,
      `Caps carried Xeno-Androids strictly at 3 in activeExoplanet & livingExpansion.alienTech (got ${maxExp?.alienTech?.xenoAndroids.length})`
    );
    check(
      maxProfile?.booksCarried === 8,
      `Caps carried Knowledge Books strictly at 8 (got ${maxProfile?.booksCarried})`
    );
    check(
      maxProfile?.blueprintsCarried === 14 && maxExp?.alienTech?.decodedBlueprints.length === 14,
      `Carries all 14 decoded Alien Blueprints cleanly (got ${maxExp?.alienTech?.decodedBlueprints.length})`
    );

    // Verify worst-case byte budgets even with 6 founders, 3 androids, 8 books, 14 blueprints, 2 geo sites, long names!
    const worstActiveBytes = utf8ByteLength(JSON.stringify(maxExp?.activeExoplanet ?? {}));
    const worstOffworldBytes = utf8ByteLength(JSON.stringify(maxExp?.offworld ?? {}));
    check(
      worstActiveBytes < 450,
      `Worst-case max-carryover activeExoplanet stays strictly < 450 B (${worstActiveBytes} B)`
    );
    check(
      worstOffworldBytes < 1400,
      `Worst-case max-carryover offworld envelope stays strictly < 1.4 KB (${worstOffworldBytes} B)`
    );

    // Verify every mapped founder preserves name, valid TRAIT_POOL trait, bounded skills [1..14], origin memory, 0 snake_case
    const expectedFounderNames = maxManifest.heirloomFounders.slice(0, 6).map((f) => f.name);
    let foundersValid = true;
    let androidMemoryCount = 0;
    let bookMemoryCount = 0;
    for (let i = 0; i < 6; i += 1) {
      const pawn = activeColonists[i];
      if (!pawn || pawn.name !== expectedFounderNames[i]) foundersValid = false;
      if (!VALID_TRAIT_NAMES.has(pawn.trait)) foundersValid = false;
      if (pawn.hasArmor) foundersValid = false;
      for (const sk of ALL_SKILL_KEYS) {
        const val = pawn.skills[sk];
        if (!Number.isInteger(val) || val < 1 || val > 14) foundersValid = false;
      }
      const mems = pawn.memories ?? [];
      if (!mems.some((m) => m.kind === 'expedition' && m.summary.includes('Crystalline Forge-IX'))) {
        foundersValid = false;
      }
      for (const m of mems) {
        if (SNAKE_CASE_REGEX.test(m.summary)) foundersValid = false;
        if (m.summary.includes('Xeno-Android')) androidMemoryCount += 1;
        if (m.summary.includes('codex archive')) bookMemoryCount += 1;
      }
      if (
        (pawn.backstory && SNAKE_CASE_REGEX.test(pawn.backstory)) ||
        (pawn.epithet && SNAKE_CASE_REGEX.test(pawn.epithet))
      ) {
        foundersValid = false;
      }
    }
    check(
      foundersValid,
      'All 6 mapped founders preserve exact names, valid TRAIT_POOL traits, bounded skills [1..14], zero free armor, veteran origin memories, and 0 snake_case'
    );
    check(
      androidMemoryCount === 3,
      `All 3 carried Xeno-Androids are recorded in starter colonist lineage memories (got ${androidMemoryCount})`
    );
    check(
      bookMemoryCount === 1,
      `Carried Knowledge Books archive recorded in lead scholar memory (got ${bookMemoryCount})`
    );

    // Verify specialty alignment on Elena Vance (Research -> intellectual >= 9) and Marcus Hale (Defense -> shooting >= 9)
    check(
      activeColonists[0].skills.intellectual >= 9 && activeColonists[0].passions?.intellectual === 2,
      'Founder specialty Research aligns intellectual skill (>= 9) and burning passion'
    );
    check(
      activeColonists[1].skills.shooting >= 9 && activeColonists[1].passions?.shooting === 2,
      'Founder specialty Defense aligns shooting skill (>= 9) and burning passion'
    );

    // =========================================================================
    // 6. Edge Cases: Android-Only Launch (0 Founders) & Alias ID Normalization
    // =========================================================================
    const androidOnlyManifest: NewWorldSeedManifest = {
      ...verdantManifest,
      seed: 51999,
      heirloomFounders: [],
      xenoAndroids: [
        { id: 'a-solo-1', name: 'Astra-1', chassisTier: 'Xeno-Android' },
        { id: 'a-solo-2', name: 'Astra-2', chassisTier: 'Archon Frame' },
      ],
      decodedAlienBlueprints: [],
    };
    const androidOnlyState = createExoplanetNewWorldState(androidOnlyManifest);
    const androidOnlyProfile = readActiveExoplanetProfile(androidOnlyState);
    const androidOnlyExp = getLivingExpansion(androidOnlyState);
    check(
      androidOnlyProfile?.foundersCarried === 0 &&
        androidOnlyProfile?.androidsCarried === 2 &&
        androidOnlyExp?.alienTech?.xenoAndroids.length === 2 &&
        androidOnlyExp?.alienTech?.decodedBlueprints.length === 0,
      'Android-only launch (0 founders, 2 androids, 0 blueprints) builds cleanly with 0 invented blueprints'
    );

    // Defensive alias normalization check (verdant_gaia_iv / crystalline_forge_ix / archon_prime)
    const aliasChecks: Array<[string, ExoplanetId]> = [
      ['verdant_gaia_iv', 'verdant_gaia'],
      ['crystalline_forge_ix', 'crystalline_forge'],
      ['archon_prime', 'archon_relic_world'],
    ];
    for (const [alias, expectedCanonical] of aliasChecks) {
      const aliasState = createExoplanetNewWorldState(
        {
          ...verdantManifest,
          seed: 52123,
          exoplanetId: alias as ExoplanetId,
          recommendedBiome: EXOPLANET_CATALOG[expectedCanonical].recommendedBiome,
        },
        { originColonyName: 'Solaris Gate' }
      );
      const aliasProfile = readActiveExoplanetProfile(aliasState);
      check(
        aliasProfile?.id === expectedCanonical &&
          aliasProfile?.name === EXOPLANET_CATALOG[expectedCanonical].name &&
          aliasProfile?.originColonyName === 'Solaris Gate',
        `Alias ${alias} normalizes cleanly to canonical ExoplanetId ${expectedCanonical} and respects originColonyName override`
      );
    }

    // Multi-world ascension progression (World #1 -> World #2 -> World #3) & malformed activeExoplanet guard
    const multiMig = createOffworldMigrationState(52777, 50);
    const multiSupplies = makeRichLaunchSupplies();
    const w2Res = executeOffworldPlanetMigration(multiMig, {
      day: 50,
      colonyName: 'Origin Watch',
      dynastyName: 'House Meridian',
      eraReached: 'spacer',
      exoplanetId: 'verdant_gaia',
      starship: makeCompleteStarship(4),
      alienTech: { xenoDriveGravshipBuilt: 0, decodedAlienBlueprints: [], ascendedAndroidCount: 0 },
      supplies: multiSupplies,
      manifest: makeRichManifest([], 2, 0, 2),
    });
    const w3Res = executeOffworldPlanetMigration(multiMig, {
      day: 88,
      colonyName: 'Gaia Reach',
      dynastyName: 'House Meridian',
      eraReached: 'alien',
      exoplanetId: 'crimson_frontier',
      starship: makeCompleteStarship(4),
      alienTech: {
        xenoDriveGravshipBuilt: 1,
        decodedAlienBlueprints: ['phase_lance_rifle'],
        ascendedAndroidCount: 2,
      },
      supplies: multiSupplies,
      manifest: makeRichManifest(['phase_lance_rifle'], 3, 2, 4),
    });
    check(
      Boolean(w2Res.ok && w2Res.seedManifest && w3Res.ok && w3Res.seedManifest),
      'Real offworldMigration executes multi-world World #1 -> #2 -> #3 chain cleanly'
    );
    if (w2Res.seedManifest && w3Res.seedManifest) {
      const w2State = createExoplanetNewWorldState(w2Res.seedManifest);
      const w3State = createExoplanetNewWorldState(w3Res.seedManifest);
      const w2Prof = readActiveExoplanetProfile(w2State);
      const w3Prof = readActiveExoplanetProfile(w3State);
      const w2Exp = getLivingExpansion(w2State);
      check(
        w2Prof?.worldNumber === 2 &&
          w2Prof.id === 'verdant_gaia' &&
          w2Exp?.alienTech === undefined,
        'World #2 Verdant Gaia-IV with 0 blueprints and 0 androids omits unnecessary livingExpansion.alienTech'
      );
      check(
        w3Prof?.worldNumber === 3 &&
          w3Prof.id === 'crimson_frontier' &&
          w3Prof.vesselMode === 'dual_fleet' &&
          w3State.biome === 'tundra' &&
          w3State.nextEventAt < 70,
        'World #3 Crimson Frontier inherits dual_fleet vesselMode, World #3 counter, tundra biome, and heightened threat readiness'
      );
    }

    // Malformed / World #1 activeExoplanet guard in readActiveExoplanetProfile
    const fakeW1State = makeSeededBaseline(52900, 'temperate', 'classic', 'Home');
    (fakeW1State as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
      version: 1,
      lastExpansionDay: 1,
      activeExoplanet: { id: 'verdant_gaia', worldNumber: 1, name: 'RimFront Prime' },
    };
    check(
      readActiveExoplanetProfile(fakeW1State) === null,
      'readActiveExoplanetProfile returns null when worldNumber < 2'
    );
    (fakeW1State as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
      version: 1,
      lastExpansionDay: 1,
      activeExoplanet: { id: 'unknown_planet', worldNumber: 2, name: 'Bogus' },
    };
    check(
      readActiveExoplanetProfile(fakeW1State) === null,
      'readActiveExoplanetProfile returns null for unknown exoplanet id'
    );

    // =========================================================================
    // 7. Static Hygiene Audit (0 unseeded RNG, 0 runtime bridge, 0 URL path helper)
    // =========================================================================
    const mapGenPath = path.resolve(process.cwd(), 'src/game/mapGen.ts');
    const mapGenSrc = fs.readFileSync(mapGenPath, 'utf8');
    const testPath = path.resolve(process.cwd(), 'tests/wave51ExoplanetNewWorld.test.ts');
    const testSrc = fs.readFileSync(testPath, 'utf8');

    const forbiddenRng = ['Math', '.random'].join('');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenUrlHelper = ['fileURL', 'ToPath('].join('');

    check(
      !mapGenSrc.includes(forbiddenRng),
      'Source file src/game/mapGen.ts contains 0 non-seeded RNG calls'
    );
    check(
      !mapGenSrc.includes(forbiddenBridge),
      'Source file src/game/mapGen.ts contains 0 runtime-bridge imports or references'
    );
    check(
      !testSrc.includes(forbiddenUrlHelper),
      'Test file tests/wave51ExoplanetNewWorld.test.ts uses path.resolve(process.cwd(), ...) with 0 URL-to-path helper calls'
    );
  } finally {
    Math.random = originalMathRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `PASS: Wave 51 Track 1 Real Playable New-World Exoplanet Colony Engine (${assertions} assertions passed)`
    : `FAIL: Wave 51 Track 1 (${failures.length} failed out of ${assertions}):\n${failures.join('\n')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave51ExoplanetNewWorld'));

if (isDirectRun) {
  const res = runWave51ExoplanetNewWorldTests();
  console.log(res.summary);
  if (!res.passed) {
    process.exit(1);
  }
}
