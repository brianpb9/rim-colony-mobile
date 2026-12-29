import fs from 'node:fs';
import path from 'node:path';
import {
  createExoplanetNewWorldState,
  createInitialGameState,
  getStartingResources,
  readActiveExoplanetProfile,
  resolveCanonicalAlienBlueprintId,
  type ActiveExoplanetProfile,
  type CompactExoplanetAlienAscensionEnvelope,
  type CompactExoplanetAlienTechCarryover,
  type CompactExoplanetOffworldEnvelope,
  type ExoplanetNewWorldManifestInput,
} from '../src/game/mapGen';
import { hasAlienSalvageOrTechUnlocked } from '../src/game/ai/neighborhood';
import { getLiveAlienAscensionSnapshot } from '../src/game/liveRuntimeBridge';
import { runWithClock } from '../src/game/simulation';
import { deserializeGameState, serializeGameState } from '../src/game/storage';
import {
  ALIEN_BLUEPRINT_CATALOG,
  ALIEN_BLUEPRINT_IDS,
  ALIEN_SALVAGE_IDS,
  buildAlienAscensionAiMindDigest,
  deserializeAlienTechAscension,
  formatAlienAscensionChronicleDigest,
  getAlienAscensionModifiers,
  type AlienBlueprintId,
} from '../src/game/systems/alienTechAscension';
import {
  createColonySupplyPool,
  createOffworldMigrationState,
  deserializeOffworldMigration,
  executeOffworldPlanetMigration,
  type ExoplanetId,
  type ModularStarshipStatus,
  type NewWorldSeedManifest,
} from '../src/game/systems/offworldMigration';
import type { GameState } from '../src/game/types';

const SNAKE_CASE_REGEX = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

interface Wave56TestLivingExpansion {
  activeExoplanet?: ActiveExoplanetProfile;
  offworld?: CompactExoplanetOffworldEnvelope;
  alienTech?: CompactExoplanetAlienTechCarryover;
  alienAscension?: CompactExoplanetAlienAscensionEnvelope;
}

function getLivingExpansion(state: GameState): Wave56TestLivingExpansion | undefined {
  return (state as unknown as { livingExpansion?: Wave56TestLivingExpansion }).livingExpansion;
}

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

function deterministicSnapshot(state: GameState): string {
  const { lastPlayedRealTime: _ignoredTime, ...rest } = state;
  return JSON.stringify(rest);
}

function makeCompleteStarship(caskets = 5): ModularStarshipStatus {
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

function produceRealManifest(
  exoplanetId: ExoplanetId,
  seed: number,
  blueprints: string[]
): NewWorldSeedManifest {
  const migState = createOffworldMigrationState(seed, 42);
  const supplies = createColonySupplyPool({
    wood: 1800,
    steel: 1800,
    stone: 900,
    raw_food: 900,
    meal: 500,
    cloth: 350,
    silver: 3600,
    component: 90,
    chemfuel: 1400,
  });

  const res = executeOffworldPlanetMigration(migState, {
    day: 42,
    colonyName: 'Origin Hearth',
    dynastyName: 'House Vance',
    eraReached: blueprints.length > 0 ? 'alien' : 'spacer',
    exoplanetId,
    starship: makeCompleteStarship(4),
    alienTech: {
      xenoDriveGravshipBuilt: exoplanetId === 'archon_relic_world' ? 1 : 0,
      decodedAlienBlueprints: blueprints,
      ascendedAndroidCount: 2,
    },
    supplies,
    manifest: {
      founders: [
        { id: 'f-elena', name: 'Elena Vance', dynastyRole: 'Matriarch', generation: 2, specialty: 'Research' },
        { id: 'f-marcus', name: 'Marcus Hale', dynastyRole: 'Marshal', generation: 2, specialty: 'Defense' },
        { id: 'f-soren', name: 'Soren Kael', dynastyRole: 'Engineer', generation: 2, specialty: 'Construction' },
      ],
      androids: [{ id: 'a-vega', name: 'Vega-7', chassisTier: 'Xeno-Android' }],
      knowledgeBooks: [{ id: 'bk-1', title: 'Treatise of Iron Citadels', doctrineId: 'fortification' }],
      decodedAlienBlueprints: blueprints,
    },
  });

  if (!res.ok || !res.seedManifest) {
    throw new Error(`Failed to generate manifest for ${exoplanetId}: ${res.reason}`);
  }
  return res.seedManifest;
}

function makeSeededHomeworld(
  seed: number,
  biome: GameState['biome'],
  difficulty: GameState['difficulty'] = 'classic'
): GameState {
  return runWithClock({ rng: seed >>> 0 || 5601, sequence: 0, remainder: 0 }, () =>
    createInitialGameState(
      'Homeworld Baseline',
      biome,
      difficulty,
      'crashlanded',
      undefined,
      undefined,
      false,
      false,
      false,
      false,
      seed >>> 0 || 5601
    )
  );
}

export async function runWave56ExoplanetBlueprintCarryFixTests(): Promise<{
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
    throw new Error('Non-seeded RNG call detected during Wave 56 Exoplanet Blueprint Carry Fix tests!');
  };

  try {
    // =========================================================================
    // 1. Canonical AlienBlueprintId & Facility/Shorthand Alias Normalization
    // =========================================================================
    for (const id of ALIEN_BLUEPRINT_IDS) {
      check(
        resolveCanonicalAlienBlueprintId(id) === id,
        `Canonical blueprint "${id}" resolves directly to itself`
      );
    }

    const aliasExpectations: ReadonlyArray<[string, AlienBlueprintId]> = [
      ['plasma_lance', 'phase_lance_rifle'],
      ['phase_lance', 'phase_lance_rifle'],
      ['xeno_forge', 'phase_lance_rifle'],
      ['Phase-Lance Rifle', 'phase_lance_rifle'],
      ['singularity_cannon', 'singularity_arc_cannon'],
      ['plasma_glaive', 'plasma_edge_glaive'],
      ['phase_exo_armor', 'adaptive_phase_exo_armor'],
      ['exo_armor', 'adaptive_phase_exo_armor'],
      ['android_chassis', 'xeno_android_chassis'],
      ['android_cradle', 'xeno_android_chassis'],
      ['grav_pad', 'anti_grav_skimmer'],
      ['phase_gate', 'phase_gate_teleporter'],
      ['xeno_gravship', 'xeno_drive_gravship'],
      ['dream_dome', 'holographic_dream_dome'],
      ['zero_g', 'zero_g_arena'],
      ['empathic_spire', 'empathic_resonance_spire'],
      ['xeno_lab', 'empathic_resonance_spire'],
      ['Xeno-Lab', 'empathic_resonance_spire'],
      ['zero_point_reactor', 'zero_point_generator'],
      ['zero_point_gen', 'zero_point_generator'],
      ['  ZERO-POINT REACTOR  ', 'zero_point_generator'],
      ['bio_wall', 'bio_alloy_wall'],
      ['synth_kitchen', 'molecular_synth_kitchen'],
    ];
    for (const [alias, expected] of aliasExpectations) {
      const resolved = resolveCanonicalAlienBlueprintId(alias);
      check(
        resolved === expected && Object.prototype.hasOwnProperty.call(ALIEN_BLUEPRINT_CATALOG, resolved),
        `Alias "${alias}" normalizes to canonical AlienBlueprintId "${expected}" (got "${String(resolved)}")`
      );
    }

    const invalidInputs: unknown[] = [
      '',
      '   ',
      'bogus_nonexistent_blueprint',
      'toString',
      'constructor',
      '__proto__',
      'valueOf',
      null,
      undefined,
      42,
    ];
    for (const bad of invalidInputs) {
      check(
        resolveCanonicalAlienBlueprintId(bad) === null,
        `Invalid/prototype input ${JSON.stringify(bad)} strictly resolves to null`
      );
    }

    // =========================================================================
    // 2. Archon Prime World #2 Genesis Hydration via decodedAlienBlueprints
    // =========================================================================
    const archonBps: AlienBlueprintId[] = [
      'phase_lance_rifle',
      'adaptive_phase_exo_armor',
      'zero_point_generator',
      'xeno_drive_gravship',
    ];
    const archonManifest = produceRealManifest('archon_relic_world', 56101, archonBps);
    const archonState = createExoplanetNewWorldState(archonManifest, {
      difficulty: 'classic',
      colonyName: 'Archon Bastion',
    });
    const archonExp = getLivingExpansion(archonState);
    const archonProfile = readActiveExoplanetProfile(archonState);

    check(
      Boolean(archonExp?.alienAscension && archonExp.alienAscension.v === 1 && archonExp.alienAscension.d === 1),
      'Archon Prime initializes compact livingExpansion.alienAscension envelope { v: 1, d: 1, p } on Day-1 map genesis'
    );

    const archonPayload = archonExp?.alienAscension?.p as Record<string, unknown> | undefined;
    check(
      Array.isArray(archonPayload?.sv) &&
        archonPayload.sv.length === 4 &&
        archonPayload.sv.every((v) => v === 0),
      'Archon Prime hydrated alienAscension starts with ZERO freebie salvage (sv: [0,0,0,0])'
    );
    check(
      Array.isArray(archonPayload?.u) && archonPayload.u.length === archonBps.length,
      `Archon Prime hydrated alienAscension pre-unlocks exact ${archonBps.length} blueprint indices (got ${Array.isArray(archonPayload?.u) ? archonPayload.u.length : -1})`
    );

    const decodedArchonAlien = deserializeAlienTechAscension(JSON.stringify(archonPayload ?? {}));
    const archonMods = getAlienAscensionModifiers(decodedArchonAlien, 'spacer');
    check(
      decodedArchonAlien.unlockedTechs.length === archonBps.length &&
        archonBps.every((bp) => decodedArchonAlien.unlockedTechs.includes(bp)),
      'Archon Prime alienAscension round-trips all carried decodedAlienBlueprints losslessly through deserializeAlienTechAscension'
    );
    check(
      ALIEN_SALVAGE_IDS.every((sid) => decodedArchonAlien.salvage[sid] === 0) &&
        decodedArchonAlien.activeDecoding === null &&
        decodedArchonAlien.androids.length === 0 &&
        archonMods.cleanPowerWatts === 0 &&
        archonMods.colonyMoodBonus === 0 &&
        archonMods.combatPowerBonusPct === 0 &&
        archonMods.equipmentCount === 0 &&
        archonMods.transportCount === 0 &&
        archonMods.civicCount === 0 &&
        archonMods.unlockedCount === archonBps.length &&
        archonMods.civEra === 'alien',
      'Archon Prime hydrated alienAscension grants ZERO freebie salvage/power/gear/civics while preserving Alien Era unlockedCount'
    );

    // Backward compatibility with Wave 51 Suite 340 livingExpansion.alienTech
    check(
      Boolean(
        archonExp?.alienTech &&
          archonExp.alienTech.decodedBlueprints.length === archonBps.length &&
          archonBps.every((bp) => archonExp.alienTech!.decodedBlueprints.includes(bp)) &&
          archonExp.alienTech.archonRuinSites?.length === 2 &&
          archonExp.alienTech.archonSignalResonance > 0 &&
          archonProfile?.blueprintsCarried === archonBps.length
      ),
      'Archon Prime preserves Wave 51 Suite 340 livingExpansion.alienTech.decodedBlueprints, ruin sites, and activeExoplanet count'
    );

    // Live bridge & AI readiness consumers immediately see hydrated blueprints on Day 1
    const liveSnap = getLiveAlienAscensionSnapshot(archonState);
    check(
      liveSnap.initialized &&
        liveSnap.totalSalvageCount === 0 &&
        liveSnap.unlockedTechs.length === archonBps.length &&
        archonBps.every((bp) => liveSnap.unlockedTechs.includes(bp)),
      'getLiveAlienAscensionSnapshot immediately reports all carried blueprints unlocked with 0 freebie salvage on Day 1'
    );
    const aiReadiness = hasAlienSalvageOrTechUnlocked(archonState);
    check(
      aiReadiness.hasAccess &&
        aiReadiness.totalSalvage === 0 &&
        aiReadiness.unlockedCount === archonBps.length &&
        !aiReadiness.activeDecoding,
      'neighborhood.ts hasAlienSalvageOrTechUnlocked immediately sees carried blueprints on World #2 Day 1'
    );

    // Zero resource & tech-tree freebies on Day 1
    const expectedArchonRes = getStartingResources('crashlanded', 'temperate', 'classic');
    check(
      archonState.resources.wood === expectedArchonRes.wood &&
        archonState.resources.steel === expectedArchonRes.steel &&
        archonState.resources.stone === expectedArchonRes.stone &&
        archonState.resources.meal === expectedArchonRes.meal &&
        archonState.resources.silver === expectedArchonRes.silver &&
        (archonState.resources.component ?? 0) === (expectedArchonRes.component ?? 0) &&
        (archonState.resources.chemfuel ?? 0) === 0 &&
        !Object.values(archonState.research.unlocked).some(Boolean),
      'Archon Prime Day-1 resources and standard research tree remain 100% zero-freebie'
    );

    // =========================================================================
    // 3. Wave 55 Forensics Regression: carriedAlienBlueprints Alias & Deduplication
    // =========================================================================

    // 3A. Exact Wave 55 stress-bench shape: carriedAlienBlueprints: ['xeno_lab'] with NO decodedAlienBlueprints
    const wave55ArchonManifest: ExoplanetNewWorldManifestInput = {
      ...archonManifest,
      seed: 155502,
      decodedAlienBlueprints: undefined,
      carriedAlienBlueprints: ['xeno_lab'],
    };
    const wave55ArchonState = createExoplanetNewWorldState(wave55ArchonManifest, {
      difficulty: 'chill',
      colonyName: 'Archon Survey',
    });
    const wave55Exp = getLivingExpansion(wave55ArchonState);
    const wave55Decoded = deserializeAlienTechAscension(
      JSON.stringify(wave55Exp?.alienAscension?.p ?? {})
    );
    check(
      Boolean(wave55Exp?.alienAscension) &&
        wave55Decoded.unlockedTechs.length === 1 &&
        wave55Decoded.unlockedTechs[0] === 'empathic_resonance_spire' &&
        ALIEN_SALVAGE_IDS.every((sid) => wave55Decoded.salvage[sid] === 0) &&
        wave55Exp?.alienTech?.decodedBlueprints.length === 1 &&
        wave55Exp.alienTech.decodedBlueprints[0] === 'empathic_resonance_spire' &&
        readActiveExoplanetProfile(wave55ArchonState)?.blueprintsCarried === 1 &&
        hasAlienSalvageOrTechUnlocked(wave55ArchonState).hasAccess,
      'Wave 55 Archon Prime manifest using carriedAlienBlueprints: ["xeno_lab"] hydrates livingExpansion.alienAscension with 1 canonical unlocked blueprint & 0 salvage'
    );

    // 3B. All 5 shorthand/facility aliases via carriedAlienBlueprints
    const fiveAliasManifest: ExoplanetNewWorldManifestInput = {
      ...archonManifest,
      seed: 56202,
      decodedAlienBlueprints: undefined,
      carriedAlienBlueprints: [
        'plasma_lance',
        'phase_exo_armor',
        'zero_point_reactor',
        'android_chassis',
        'xeno_lab',
      ],
    };
    const fiveAliasExpected: AlienBlueprintId[] = [
      'phase_lance_rifle',
      'adaptive_phase_exo_armor',
      'zero_point_generator',
      'xeno_android_chassis',
      'empathic_resonance_spire',
    ];
    const fiveAliasState = createExoplanetNewWorldState(fiveAliasManifest, {
      difficulty: 'classic',
      colonyName: 'Alias Reach',
    });
    const fiveAliasExp = getLivingExpansion(fiveAliasState);
    const fiveAliasDecoded = deserializeAlienTechAscension(
      JSON.stringify(fiveAliasExp?.alienAscension?.p ?? {})
    );
    check(
      fiveAliasDecoded.unlockedTechs.length === 5 &&
        fiveAliasExpected.every((id) => fiveAliasDecoded.unlockedTechs.includes(id)) &&
        fiveAliasExp?.alienTech?.decodedBlueprints.length === 5 &&
        fiveAliasExpected.every((id) => fiveAliasExp.alienTech!.decodedBlueprints.includes(id)),
      'All 5 shorthand/facility aliases (plasma_lance, phase_exo_armor, zero_point_reactor, android_chassis, xeno_lab) normalize into 5 distinct canonical blueprints in alienAscension and alienTech'
    );

    // 3C. Combined decodedAlienBlueprints + carriedAlienBlueprints with duplicates, bogus IDs & > 14 cap
    const mergedManifest: ExoplanetNewWorldManifestInput = {
      ...archonManifest,
      seed: 56303,
      exoplanetId: 'crystalline_forge',
      recommendedBiome: 'desert',
      decodedAlienBlueprints: [
        'phase_lance_rifle',
        'bogus_laser_cannon',
        'zero_point_generator',
        '__proto__',
        'singularity_arc_cannon',
        'plasma_edge_glaive',
        'adaptive_phase_exo_armor',
        'xeno_android_chassis',
        'anti_grav_skimmer',
        'phase_gate_teleporter',
      ],
      carriedAlienBlueprints: [
        'plasma_lance', // duplicate of phase_lance_rifle
        'xeno_forge', // duplicate of phase_lance_rifle
        'zero_point_reactor', // duplicate of zero_point_generator
        'android_chassis', // duplicate of xeno_android_chassis
        'xeno_drive_gravship',
        'dream_dome',
        'zero_g_arena',
        'xeno_lab',
        'bio_wall',
        'synth_kitchen',
        'constructor', // invalid prototype key
        '', // empty
      ],
    };
    const mergedState = createExoplanetNewWorldState(mergedManifest, {
      difficulty: 'classic',
      colonyName: 'Obsidian Spire',
    });
    const mergedExp = getLivingExpansion(mergedState);
    const mergedDecoded = deserializeAlienTechAscension(
      JSON.stringify(mergedExp?.alienAscension?.p ?? {})
    );
    check(
      mergedDecoded.unlockedTechs.length === 14 &&
        new Set(mergedDecoded.unlockedTechs).size === 14 &&
        ALIEN_BLUEPRINT_IDS.every((id) => mergedDecoded.unlockedTechs.includes(id)) &&
        mergedExp?.alienTech?.decodedBlueprints.length === 14 &&
        readActiveExoplanetProfile(mergedState)?.blueprintsCarried === 14,
      'Merging decodedAlienBlueprints + carriedAlienBlueprints deduplicates canonical/alias overlaps, drops bogus entries, and bounds strictly at 14 canonical AlienBlueprintIds'
    );

    // =========================================================================
    // 4. Zero-Blueprint, Bogus-Only & World #1 Homeworld Isolation
    // =========================================================================
    const zeroBpManifest = produceRealManifest('verdant_gaia', 56401, []);
    const zeroBpState = createExoplanetNewWorldState(zeroBpManifest);
    const zeroBpExp = getLivingExpansion(zeroBpState);
    check(
      zeroBpExp?.alienAscension === undefined &&
        readActiveExoplanetProfile(zeroBpState)?.blueprintsCarried === 0 &&
        !hasAlienSalvageOrTechUnlocked(zeroBpState).hasAccess,
      'World #2 Exoplanet with 0 carried blueprints leaves livingExpansion.alienAscension undefined (no premature unlock)'
    );

    const bogusOnlyManifest: ExoplanetNewWorldManifestInput = {
      ...archonManifest,
      seed: 56402,
      decodedAlienBlueprints: ['totally_fake_bp', 'toString'],
      carriedAlienBlueprints: ['   ', 'unknown_alien_thing'],
    };
    const bogusOnlyState = createExoplanetNewWorldState(bogusOnlyManifest);
    const bogusOnlyExp = getLivingExpansion(bogusOnlyState);
    check(
      bogusOnlyExp?.alienAscension === undefined &&
        readActiveExoplanetProfile(bogusOnlyState)?.blueprintsCarried === 0 &&
        bogusOnlyExp?.alienTech?.decodedBlueprints.length === 0,
      'Manifest with ONLY bogus/unknown blueprint strings rejects all of them and leaves alienAscension undefined'
    );

    for (const biome of ['temperate', 'desert', 'tundra'] as const) {
      const home = makeSeededHomeworld(56450, biome, 'classic');
      check(
        getLivingExpansion(home) === undefined && readActiveExoplanetProfile(home) === null,
        `World #1 ${biome} homeworld createInitialGameState remains 100% untouched (no livingExpansion)`
      );
    }

    // =========================================================================
    // 5. Compact Byte Budgets (< 450 B / < 1.4 KB / < 500 B), Storage Round-Trip,
    //    Plain-English Chronicle, Determinism & Zero Enemy Nerfs
    // =========================================================================
    const activeBytes = utf8Bytes(JSON.stringify(mergedExp?.activeExoplanet ?? {}));
    const offworldBytes = utf8Bytes(JSON.stringify(mergedExp?.offworld ?? {}));
    const alienAscBytes = utf8Bytes(JSON.stringify(mergedExp?.alienAscension ?? {}));
    check(
      activeBytes > 0 && activeBytes < 450,
      `Worst-case 14-blueprint activeExoplanet stays strictly < 450 B (${activeBytes} B)`
    );
    check(
      offworldBytes > 0 && offworldBytes < 1400,
      `Worst-case 14-blueprint offworld stays strictly < 1.4 KB (${offworldBytes} B)`
    );
    check(
      alienAscBytes > 0 && alienAscBytes < 500,
      `Worst-case 14-blueprint livingExpansion.alienAscension stays strictly < 500 B (${alienAscBytes} B)`
    );

    // Storage serializeGameState / deserializeGameState lossless round-trip
    const serialized = serializeGameState(mergedState);
    const reloaded = deserializeGameState(serialized);
    check(reloaded !== null, 'Worst-case hydrated Exoplanet colony survives serializeGameState/deserializeGameState');
    if (reloaded) {
      const reloadedExp = getLivingExpansion(reloaded);
      const reloadedSnap = getLiveAlienAscensionSnapshot(reloaded);
      check(
        Boolean(reloadedExp?.alienAscension) &&
          reloadedSnap.initialized &&
          reloadedSnap.totalSalvageCount === 0 &&
          reloadedSnap.unlockedTechs.length === 14 &&
          reloadedExp?.alienTech?.decodedBlueprints.length === 14 &&
          hasAlienSalvageOrTechUnlocked(reloaded).unlockedCount === 14,
        'Reloaded Exoplanet save preserves all 14 hydrated blueprints in livingExpansion.alienAscension and alienTech with 0 salvage'
      );
    }

    // Deterministic seed parity (same seed === identical; distinct seed !==)
    const detRunA = createExoplanetNewWorldState(fiveAliasManifest, {
      difficulty: 'classic',
      colonyName: 'Parity Hold',
    });
    const detRunB = createExoplanetNewWorldState(fiveAliasManifest, {
      difficulty: 'classic',
      colonyName: 'Parity Hold',
    });
    const detRunDiff = createExoplanetNewWorldState(
      { ...fiveAliasManifest, seed: fiveAliasManifest.seed + 1337 },
      { difficulty: 'classic', colonyName: 'Parity Hold' }
    );
    check(
      deterministicSnapshot(detRunA) === deterministicSnapshot(detRunB) &&
        JSON.stringify(getLivingExpansion(detRunA)?.alienAscension) ===
          JSON.stringify(getLivingExpansion(detRunB)?.alienAscension),
      'Deterministic seed parity: identical manifest+seed reproduces byte-for-byte identical state and alienAscension'
    );
    check(
      (getLivingExpansion(detRunA)?.alienAscension?.p as Record<string, unknown>)?.s !==
        (getLivingExpansion(detRunDiff)?.alienAscension?.p as Record<string, unknown>)?.s,
      'Distinct manifest.seed produces a distinct deterministic alienAscension seed'
    );

    // 100% Plain-English Chronicle audit (0 snake_case leaks!)
    const decodedOffworld = deserializeOffworldMigration(JSON.stringify(fiveAliasExp?.offworld?.p ?? {}));
    const chronicleLines = [
      fiveAliasState.openingEventTitle ?? '',
      ...(fiveAliasState.eventLog ?? []),
      ...(fiveAliasState.worldNews ?? []),
      ...(fiveAliasState.eventHistory ?? []).flatMap((h) => [h.title, h.detail]),
      ...decodedOffworld.chronicle.map((c) => c.text),
      ...fiveAliasDecoded.chronicle.map((c) => c.text),
      formatAlienAscensionChronicleDigest(fiveAliasDecoded, 4),
      buildAlienAscensionAiMindDigest(fiveAliasDecoded),
    ];
    const leakedSnake = chronicleLines.find((line) => SNAKE_CASE_REGEX.test(line));
    check(
      !leakedSnake,
      `100% plain-English Chronicle/AI Mind digests with 0 raw snake_case leaks${leakedSnake ? ` (found: ${leakedSnake})` : ''}`
    );

    // Zero enemy nerfs on Crimson Frontier with carried blueprints
    const crimsonManifest: ExoplanetNewWorldManifestInput = {
      ...produceRealManifest('crimson_frontier', 56505, ['adaptive_phase_exo_armor']),
      carriedAlienBlueprints: ['plasma_lance', 'xeno_lab'],
    };
    const crimsonBase = makeSeededHomeworld(crimsonManifest.seed, 'tundra', 'merciless');
    const crimsonState = createExoplanetNewWorldState(crimsonManifest, {
      difficulty: 'merciless',
      colonyName: 'Crimson Ward',
    });
    const crimsonNotNerfed = (crimsonState.factions ?? []).every((fac, idx) => {
      const baseFac = crimsonBase.factions?.[idx];
      return !baseFac || fac.strength >= baseFac.strength;
    });
    check(
      crimsonNotNerfed &&
        crimsonState.nextEventAt < crimsonBase.nextEventAt &&
        getLiveAlienAscensionSnapshot(crimsonState).unlockedTechs.length === 3,
      'Crimson Frontier carries 3 hydrated blueprints with ZERO enemy faction strength nerfs and intact heightened threat readiness'
    );

    // =========================================================================
    // 6. Static Hygiene Audit (0 Math.random(), 0 liveRuntimeBridge in mapGen.ts)
    // =========================================================================
    const mapGenPath = path.resolve(process.cwd(), 'src/game/mapGen.ts');
    const mapGenSrc = fs.readFileSync(mapGenPath, 'utf8');
    const testPath = path.resolve(process.cwd(), 'tests/wave56ExoplanetBlueprintCarryFix.test.ts');
    const testSrc = fs.readFileSync(testPath, 'utf8');

    const forbiddenRng = ['Math', '.random'].join('');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenUrlHelper = ['fileURL', 'ToPath('].join('');

    check(!mapGenSrc.includes(forbiddenRng), 'src/game/mapGen.ts contains 0 non-seeded RNG mentions');
    check(!mapGenSrc.includes(forbiddenBridge), 'src/game/mapGen.ts contains 0 runtime-bridge imports or mentions');
    check(
      !testSrc.includes(forbiddenUrlHelper),
      'tests/wave56ExoplanetBlueprintCarryFix.test.ts contains 0 URL-to-path helper calls'
    );
  } finally {
    Math.random = originalMathRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `PASS: Wave 56 Track 4 Exoplanet Blueprint Carryover Hydration Fix (${assertions} assertions passed)`
    : `FAIL: Wave 56 Track 4 (${failures.length} failed out of ${assertions}):\n${failures.join('\n')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave56ExoplanetBlueprintCarryFix'));

if (isDirectRun) {
  runWave56ExoplanetBlueprintCarryFixTests().then((res) => {
    console.log(res.summary);
    if (!res.passed) {
      process.exit(1);
    }
  });
}
