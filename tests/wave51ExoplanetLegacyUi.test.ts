import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  EraForgeRoadmapModal,
  buildWave49CivMasterplanViewModel,
  buildWave51ExoplanetHudViewModel,
} from '../src/components/EraForgeRoadmapModal';
import {
  TitleDashboard,
  buildWave51InterstellarLegacySummary,
} from '../src/components/TitleDashboard';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { LibrarySlot } from '../src/game/storage';
import {
  EXOPLANET_CATALOG,
  EXOPLANET_IDS,
  createColonySupplyPool,
  createOffworldMigrationState,
  executeOffworldPlanetMigration,
  foundDaughterColony,
  serializeOffworldMigration,
  type ExoplanetId,
  type LaunchVesselMode,
} from '../src/game/systems/offworldMigration';
import type { GameState } from '../src/game/types';

export interface Wave51ExoplanetLegacyUiTestReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|sekolah|anak|kampung|planet_baru)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:verdant_gaia|verdant_gaia_iv|crystalline_forge|crystalline_forge_ix|archon_relic_world|archon_prime|crimson_frontier|modular_starship|xeno_drive_gravship|dual_fleet|mining_outpost|agrarian_breadbasket|xeno_research_citadel|crop_fertility|ore_geothermal|xeno_decoding|frontier_threat|rich_soil|raw_food|xeno_lab|xeno_forge|android_cradle|synth_kitchen|zero_point_gen|bio_alloy_wall|school_desk|ship_reactor|ship_beam|ship_engine|ship_ai_core|ship_casket)\b/;

function resolveProjectRoot(): string {
  const candidates = [process.cwd(), path.resolve(process.cwd(), '..')];
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) &&
      fs.existsSync(path.join(dir, 'src', 'App.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function deepFreeze<T>(value: T): T {
  if (!value || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const prop of Object.values(value as Record<string, unknown>)) {
    if (prop && typeof prop === 'object' && !Object.isFrozen(prop)) {
      deepFreeze(prop);
    }
  }
  return value;
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < source.length) {
    const start = source.indexOf('<button', idx);
    if (start < 0) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let pos = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (pos < source.length) {
      const ch = source[pos];
      if (quote) {
        if (ch === '\\') {
          pos += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth += 1;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos += 1;
        break;
      }
      pos += 1;
    }
    idx = pos;
  }
  return tags;
}

function makeBaseColony(seed: number, colonyName = 'Solstice Reach', day = 1): GameState {
  const s = runWithClock({ rng: seed, sequence: 51, remainder: 0 }, () =>
    createInitialGameState(
      colonyName,
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  );
  s.colonyId = `col_w51_${seed}`;
  s.day = day;
  s.hour = 10.5;
  s.gameTime = day * 240;
  s.lastSavedAt = 1_760_000_000_000 + seed;
  s.alerts = [];
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  markGridDirty(s);
  return s;
}

function makeLibrarySlot(state: GameState, status: LibrarySlot['status'] = 'active', savedAt?: number): LibrarySlot {
  const living = (state as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion;
  const slot: LibrarySlot & { livingExpansion?: Record<string, unknown> } = {
    colonyId: state.colonyId ?? 'col_w51_slot',
    colonyName: state.colonyName,
    day: state.day,
    hour: state.hour,
    season: state.season,
    biome: state.biome,
    scenario: state.scenario,
    directorId: state.directorId ?? 'vera',
    survivorsCount: state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length,
    injuredCount: 0,
    lastEvent: 'Frontier dawn',
    nextChallenge: 'Build shelter and expand the frontier.',
    savedAt: savedAt ?? state.lastSavedAt ?? 1_760_000_000_000,
    saveRevision: 1,
    bytes: 18400,
    hasBackup: true,
    previewPawns: [],
    status,
    fromBackup: false,
    ...(living ? { livingExpansion: living } : {}),
  };
  return slot;
}

function attachActiveExoplanet(
  state: GameState,
  opts: {
    id: ExoplanetId | string;
    worldNumber: number;
    dynastyName: string;
    vesselMode: Exclude<LaunchVesselMode, 'none'>;
    originColonyName: string;
    foundersCarried: number;
    androidsCarried: number;
    booksCarried: number;
    blueprintsCarried: number;
  }
): GameState {
  const canonicalId: ExoplanetId =
    opts.id === 'verdant_gaia_iv'
      ? 'verdant_gaia'
      : opts.id === 'crystalline_forge_ix'
        ? 'crystalline_forge'
        : opts.id === 'archon_prime'
          ? 'archon_relic_world'
          : (opts.id as ExoplanetId);
  const spec = EXOPLANET_CATALOG[canonicalId];
  const host = state as unknown as { livingExpansion?: Record<string, unknown> };
  host.livingExpansion = {
    ...(host.livingExpansion ?? {}),
    activeExoplanet: {
      id: opts.id,
      name: spec.name,
      worldNumber: opts.worldNumber,
      dynastyName: opts.dynastyName,
      vesselMode: opts.vesselMode,
      originColonyName: opts.originColonyName,
      modifiers: { ...spec.worldModifiers },
      foundersCarried: opts.foundersCarried,
      androidsCarried: opts.androidsCarried,
      booksCarried: opts.booksCarried,
      blueprintsCarried: opts.blueprintsCarried,
    },
  };
  return state;
}

export function runWave51ExoplanetLegacyUiTests(): Wave51ExoplanetLegacyUiTestReport {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`wave51ExoplanetLegacyUi failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Day-1 Homeworld & World #1 Daughter-Colony-Only Clean State
  // =========================================================================
  {
    const day1 = makeBaseColony(510101, 'Solstice Reach', 1);
    const day1Slot = makeLibrarySlot(day1);
    const beforeDay1 = JSON.stringify(day1);
    const beforeSlot = JSON.stringify(day1Slot);

    const frozenDay1 = deepFreeze(structuredClone(day1));
    const frozenSlots = deepFreeze([structuredClone(day1Slot)]);

    const emptyLegacy = buildWave51InterstellarLegacySummary([]);
    const day1LegacyA = buildWave51InterstellarLegacySummary([day1Slot], day1);
    const day1LegacyB = buildWave51InterstellarLegacySummary(frozenSlots, frozenDay1);
    const hudA = buildWave51ExoplanetHudViewModel(day1);
    const hudB = buildWave51ExoplanetHudViewModel(frozenDay1);

    check(JSON.stringify(day1) === beforeDay1, 'Day-1 ViewModels cause ZERO state mutation');
    check(JSON.stringify(day1Slot) === beforeSlot, 'Day-1 LibrarySlot stays completely unmutated');
    check(
      JSON.stringify(day1LegacyA) === JSON.stringify(day1LegacyB) &&
        JSON.stringify(hudA) === JSON.stringify(hudB),
      'Day-1 ViewModels are 100% deterministic across mutable and deep-frozen reads'
    );

    check(
      emptyLegacy.hasLegacy === false &&
        emptyLegacy.worldsAscended === 0 &&
        emptyLegacy.highestWorldNumber === 1 &&
        emptyLegacy.latestExoplanetId === null &&
        emptyLegacy.latestExoplanetName === null &&
        emptyLegacy.targetSlotId === null,
      'Empty save library returns clean hasLegacy: false summary'
    );
    check(
      day1LegacyA.hasLegacy === false &&
        day1LegacyA.worldsAscended === 0 &&
        day1LegacyA.foundersCarried === 0 &&
        day1LegacyA.androidsCarried === 0 &&
        day1LegacyA.booksCarried === 0 &&
        day1LegacyA.blueprintsCarried === 0,
      'Brand-new Day-1 World #1 save returns hasLegacy: false cleanly'
    );

    // World #1 colony with Daughter Colony ONLY (no off-world planet migration yet)
    const world1Daughter = makeBaseColony(510102, 'Ironvale Hold', 18);
    const offworldW1 = createOffworldMigrationState(510102, 18);
    const suppliesW1 = createColonySupplyPool({ wood: 300, steel: 200, meal: 80, silver: 400 });
    const founded = foundDaughterColony(offworldW1, {
      day: 18,
      specialization: 'mining_outpost',
      founders: [{ id: 'p1', name: 'Elena Vance', isAdult: true }],
      supplies: suppliesW1,
    });
    check(founded.ok, 'World #1 Daughter Colony fixture founded cleanly');
    (world1Daughter as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      offworld: { v: 1, d: 18, p: JSON.parse(serializeOffworldMigration(offworldW1)) },
    };
    const w1DaughterLegacy = buildWave51InterstellarLegacySummary(
      [makeLibrarySlot(world1Daughter)],
      world1Daughter
    );
    const w1DaughterHud = buildWave51ExoplanetHudViewModel(world1Daughter);
    check(
      w1DaughterLegacy.hasLegacy === false && w1DaughterLegacy.highestWorldNumber === 1,
      'World #1 colony with Daughter Colony only (no migration) keeps hasLegacy: false'
    );
    check(
      w1DaughterHud.isExoplanet === false && w1DaughterHud.worldNumber === 1 && w1DaughterHud.planetName === 'RimFront Prime',
      'World #1 Daughter-Colony-only HUD remains Frontier Homeworld'
    );

    // Day-1 Homeworld HUD assertions
    check(
      hudA.worldNumber === 1 &&
        hudA.worldBadge === 'World #1' &&
        hudA.exoplanetId === null &&
        hudA.planetName === 'RimFront Prime' &&
        hudA.isExoplanet === false &&
        hudA.vesselLabel === 'Frontier Homeworld' &&
        hudA.totalWorldsAscended === 0 &&
        hudA.foundersCarried === 0 &&
        hudA.androidsCarried === 0 &&
        hudA.booksCarried === 0 &&
        hudA.blueprintsCarried === 0,
      'Day-1 Homeworld Exoplanet HUD reports clean World #1 Frontier Homeworld baseline'
    );
    check(
      hudA.modifierBadges.map((b) => b.label).join('|') ===
        'Crop Fertility|Ore & Geothermal|Xeno-Decoding|Frontier Threat',
      'Day-1 Homeworld HUD exposes all 4 planetary modifier badge labels cleanly'
    );
    check(!JSON.stringify(hudA).includes('NaN') && !JSON.stringify(day1LegacyA).includes('NaN'), 'Day-1 ViewModels contain 0 NaN');
  }

  // =========================================================================
  // 2. All 4 Exoplanets (World #2–#4), Alias Normalization & Offworld Decoding
  // =========================================================================
  const exoFixtures: ReadonlyArray<{
    id: ExoplanetId;
    aliasId: string;
    worldNumber: number;
    colonyName: string;
    dynastyName: string;
    vesselMode: Exclude<LaunchVesselMode, 'none'>;
    expectedVesselLabel: string;
    originColonyName: string;
    founders: number;
    androids: number;
    books: number;
    blueprints: number;
    expectedCrop: string;
    expectedOre: string;
    expectedXeno: string;
    expectedThreat: string;
  }> = [
    {
      id: 'verdant_gaia',
      aliasId: 'verdant_gaia_iv',
      worldNumber: 2,
      colonyName: 'Emerald Landing',
      dynastyName: 'House Vance',
      vesselMode: 'modular_starship',
      expectedVesselLabel: 'Modular Starship',
      originColonyName: 'Solstice Reach',
      founders: 4,
      androids: 1,
      books: 5,
      blueprints: 2,
      expectedCrop: '+35% Rich Soil',
      expectedOre: '1.00× Baseline',
      expectedXeno: 'Trace Signals (0.25×)',
      expectedThreat: '+5% Elevated',
    },
    {
      id: 'crystalline_forge',
      aliasId: 'crystalline_forge_ix',
      worldNumber: 2,
      colonyName: 'Basalt Foundry',
      dynastyName: 'Ironcrest Dynasty',
      vesselMode: 'modular_starship',
      expectedVesselLabel: 'Modular Starship',
      originColonyName: 'Cinder Keep',
      founders: 5,
      androids: 2,
      books: 4,
      blueprints: 3,
      expectedCrop: '-15% Harsh Soil',
      expectedOre: '+45% Ore · +3 Geo',
      expectedXeno: 'Trace Signals (0.35×)',
      expectedThreat: '+15% Elevated',
    },
    {
      id: 'archon_relic_world',
      aliasId: 'archon_prime',
      worldNumber: 3,
      colonyName: 'Monolith Spire',
      dynastyName: 'Starweaver Lineage',
      vesselMode: 'xeno_drive_gravship',
      expectedVesselLabel: 'Xeno-Drive Gravship',
      originColonyName: 'Emerald Landing',
      founders: 6,
      androids: 3,
      books: 7,
      blueprints: 9,
      expectedCrop: '+5% Rich Soil',
      expectedOre: '+20% Ore · +2 Geo',
      expectedXeno: '+25% Vault Boost',
      expectedThreat: '1.35× High',
    },
    {
      id: 'crimson_frontier',
      aliasId: 'crimson_frontier',
      worldNumber: 4,
      colonyName: 'Ochre Bastion',
      dynastyName: 'Vanguard Sovereign',
      vesselMode: 'dual_fleet',
      expectedVesselLabel: 'Dual Starship & Gravship Fleet',
      originColonyName: 'Monolith Spire',
      founders: 6,
      androids: 4,
      books: 8,
      blueprints: 12,
      expectedCrop: '-30% Harsh Soil',
      expectedOre: '+30% Ore · +1 Geo',
      expectedXeno: 'Elevated Ruins (0.6×)',
      expectedThreat: '1.65× Extreme',
    },
  ];

  const builtExoStates: GameState[] = [];
  const builtExoSlots: LibrarySlot[] = [];

  for (let idx = 0; idx < exoFixtures.length; idx += 1) {
    const fx = exoFixtures[idx];
    const spec = EXOPLANET_CATALOG[fx.id];
    const state = attachActiveExoplanet(makeBaseColony(510200 + idx, fx.colonyName, 4 + idx), {
      id: fx.id,
      worldNumber: fx.worldNumber,
      dynastyName: fx.dynastyName,
      vesselMode: fx.vesselMode,
      originColonyName: fx.originColonyName,
      foundersCarried: fx.founders,
      androidsCarried: fx.androids,
      booksCarried: fx.books,
      blueprintsCarried: fx.blueprints,
    });
    const slot = makeLibrarySlot(state, 'active', 1_760_000_100_000 + idx * 1000);
    builtExoStates.push(state);
    builtExoSlots.push(slot);

    const beforeStateJson = JSON.stringify(state);
    const frozenState = deepFreeze(structuredClone(state));
    const frozenSlot = deepFreeze(structuredClone(slot));

    const legacy = buildWave51InterstellarLegacySummary([frozenSlot], frozenState);
    const hud = buildWave51ExoplanetHudViewModel(frozenState);

    check(JSON.stringify(state) === beforeStateJson, `${spec.name}: ZERO state mutation across ViewModels`);
    check(
      legacy.hasLegacy === true &&
        legacy.highestWorldNumber === fx.worldNumber &&
        legacy.worldsAscended === fx.worldNumber - 1 &&
        legacy.latestExoplanetId === fx.id &&
        legacy.latestExoplanetName === spec.name &&
        legacy.dynastyName === fx.dynastyName &&
        legacy.foundersCarried === fx.founders &&
        legacy.androidsCarried === fx.androids &&
        legacy.booksCarried === fx.books &&
        legacy.blueprintsCarried === fx.blueprints &&
        legacy.targetSlotId === slot.colonyId,
      `${spec.name}: TitleDashboard legacy summary matches exact World #${fx.worldNumber} & heirloom counts`
    );

    const modById = Object.fromEntries(hud.modifierBadges.map((b) => [b.id, b]));
    check(
      hud.isExoplanet === true &&
        hud.worldNumber === fx.worldNumber &&
        hud.exoplanetId === fx.id &&
        hud.planetName === spec.name &&
        hud.dynastyName === fx.dynastyName &&
        hud.vesselLabel === fx.expectedVesselLabel &&
        hud.foundersCarried === fx.founders &&
        hud.androidsCarried === fx.androids &&
        hud.booksCarried === fx.books &&
        hud.blueprintsCarried === fx.blueprints &&
        hud.totalWorldsAscended === fx.worldNumber - 1,
      `${spec.name}: Exoplanet HUD matches identity, vessel, dynasty, and heirloom counts`
    );
    check(
      modById.crop_fertility.valueLabel === fx.expectedCrop &&
        modById.ore_geothermal.valueLabel === fx.expectedOre &&
        modById.xeno_decoding.valueLabel === fx.expectedXeno &&
        modById.frontier_threat.valueLabel === fx.expectedThreat,
      `${spec.name}: planetary modifier badges match catalog (${modById.crop_fertility.valueLabel} | ${modById.ore_geothermal.valueLabel} | ${modById.xeno_decoding.valueLabel} | ${modById.frontier_threat.valueLabel})`
    );
    check(
      !FORBIDDEN_RAW_SNAKE_IDS.test(hud.summaryLine) && !FORBIDDEN_RAW_SNAKE_IDS.test(legacy.headline),
      `${spec.name}: summary & headline have 0 raw snake_case leaks`
    );

    // Alias ID normalization check (verdant_gaia_iv / crystalline_forge_ix / archon_prime)
    const aliasState = attachActiveExoplanet(makeBaseColony(510250 + idx, fx.colonyName, 2), {
      id: fx.aliasId,
      worldNumber: fx.worldNumber,
      dynastyName: fx.dynastyName,
      vesselMode: fx.vesselMode,
      originColonyName: fx.originColonyName,
      foundersCarried: fx.founders,
      androidsCarried: fx.androids,
      booksCarried: fx.books,
      blueprintsCarried: fx.blueprints,
    });
    const aliasHud = buildWave51ExoplanetHudViewModel(deepFreeze(aliasState));
    const aliasLegacy = buildWave51InterstellarLegacySummary([], deepFreeze(aliasState));
    check(
      aliasHud.exoplanetId === fx.id &&
        aliasHud.planetName === spec.name &&
        aliasLegacy.latestExoplanetId === fx.id &&
        aliasLegacy.latestExoplanetName === spec.name,
      `Alias exoplanet ID "${fx.aliasId}" normalizes cleanly to canonical "${fx.id}" (${spec.name})`
    );
  }

  check(
    EXOPLANET_IDS.every((id) => exoFixtures.some((fx) => fx.id === id)),
    'Test fixtures cover 100% of all 4 Exoplanets in EXOPLANET_CATALOG'
  );

  // Multi-save library aggregation: World #1 + World #2 + World #3 + World #4 selects World #4 Crimson Frontier
  {
    const day1Slot = makeLibrarySlot(makeBaseColony(510301, 'Old Homeworld', 12), 'active', 1_760_000_000_100);
    const library = deepFreeze([day1Slot, ...builtExoSlots]);
    const multiLegacy = buildWave51InterstellarLegacySummary(library);
    check(
      multiLegacy.hasLegacy === true &&
        multiLegacy.highestWorldNumber === 4 &&
        multiLegacy.worldsAscended >= 3 &&
        multiLegacy.latestExoplanetId === 'crimson_frontier' &&
        multiLegacy.latestExoplanetName === 'Crimson Frontier' &&
        multiLegacy.targetSlotId === builtExoSlots[3].colonyId,
      `Multi-save library selects highest World #4 Crimson Frontier (${multiLegacy.headline}, ${multiLegacy.worldsAscended} ascended)`
    );
  }

  // Wave 50 compact livingExpansion.offworld-only (WITHOUT activeExoplanet) decoding check
  {
    const offworldState = createOffworldMigrationState(510401, 45);
    const supplies = createColonySupplyPool({ chemfuel: 400, meal: 120 });
    const migration = executeOffworldPlanetMigration(offworldState, {
      day: 45,
      colonyName: 'Dawnspire Prime',
      dynastyName: 'Solaris House',
      eraReached: 'alien',
      exoplanetId: 'archon_relic_world',
      starship: {
        hasReactor: true,
        connectedBeams: 2,
        connectedEngines: 2,
        connectedAiCores: 1,
        connectedCaskets: 4,
        hullComplete: true,
      },
      alienTech: {
        xenoDriveGravshipBuilt: 1,
        decodedAlienBlueprints: ['phase_lance_rifle', 'zero_point_generator', 'xeno_drive_gravship'],
      },
      supplies,
      manifest: {
        founders: [
          { id: 'f1', name: 'Elena Vance' },
          { id: 'f2', name: 'Marcus Cole' },
          { id: 'f3', name: 'Talia Reid' },
        ],
        androids: [{ id: 'a1', name: 'Aegis-01' }, { id: 'a2', name: 'Nova-02' }],
        knowledgeBooks: [
          { id: 'b1', title: 'Metallurgy Codex', doctrineId: 'metallurgy' },
          { id: 'b2', title: 'Xeno Grimoire', doctrineId: 'xeno' },
          { id: 'b3', title: 'Civic Charter', doctrineId: 'civic' },
          { id: 'b4', title: 'Agrarian Almanac', doctrineId: 'farming' },
        ],
        decodedAlienBlueprints: ['phase_lance_rifle', 'zero_point_generator', 'xeno_drive_gravship'],
      },
    });
    check(migration.ok, 'Wave 50 offworld migration fixture launched cleanly to Archon Prime');

    const offworldOnlySave = makeBaseColony(510401, 'Dawnspire Archon', 1);
    (offworldOnlySave as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      offworld: { v: 1, d: 45, p: JSON.parse(serializeOffworldMigration(offworldState)) },
    };
    const frozenOffworldOnly = deepFreeze(structuredClone(offworldOnlySave));

    const offworldLegacy = buildWave51InterstellarLegacySummary([], frozenOffworldOnly);
    const offworldHud = buildWave51ExoplanetHudViewModel(frozenOffworldOnly);
    check(
      offworldLegacy.hasLegacy === true &&
        offworldLegacy.highestWorldNumber === 2 &&
        offworldLegacy.latestExoplanetId === 'archon_relic_world' &&
        offworldLegacy.latestExoplanetName === 'Archon Prime' &&
        offworldLegacy.dynastyName === 'Solaris House' &&
        offworldLegacy.foundersCarried === 3 &&
        offworldLegacy.androidsCarried === 2 &&
        offworldLegacy.booksCarried === 4 &&
        offworldLegacy.blueprintsCarried === 3,
      'TitleDashboard decodes compact livingExpansion.offworld without activeExoplanet cleanly'
    );
    check(
      offworldHud.isExoplanet === true &&
        offworldHud.worldNumber === 2 &&
        offworldHud.planetName === 'Archon Prime' &&
        offworldHud.vesselLabel === 'Dual Starship & Gravship Fleet' &&
        offworldHud.foundersCarried === 3 &&
        offworldHud.androidsCarried === 2 &&
        offworldHud.booksCarried === 4 &&
        offworldHud.blueprintsCarried === 3 &&
        offworldHud.totalWorldsAscended === 1,
      'EraForgeRoadmapModal HUD decodes compact livingExpansion.offworld without activeExoplanet cleanly'
    );
  }

  // Sparse / corrupt save resilience
  {
    const corrupt = {
      day: 1,
      pawns: [],
      tiles: [],
      resources: {},
      livingExpansion: {
        activeExoplanet: null,
        offworld: '{broken_json',
      },
    } as unknown as GameState;
    const corruptLegacy = buildWave51InterstellarLegacySummary([], corrupt);
    const corruptHud = buildWave51ExoplanetHudViewModel(corrupt);
    check(
      corruptLegacy.hasLegacy === false &&
        corruptHud.isExoplanet === false &&
        corruptHud.worldNumber === 1 &&
        !JSON.stringify(corruptLegacy).includes('NaN') &&
        !JSON.stringify(corruptHud).includes('NaN'),
      'Malformed/corrupt livingExpansion degrades cleanly to World #1 with 0 throws & 0 NaN'
    );
  }

  // =========================================================================
  // 3. SSR Verification via react-dom/server.browser (TitleDashboard & EraForgeRoadmapModal)
  // =========================================================================
  {
    const day1 = makeBaseColony(510501, 'Solstice Reach', 1);
    const noopTitleProps = {
      onContinueSlot: () => {},
      onStartNewColony: async () => {},
      muted: false,
      musicMuted: false,
      onToggleMute: () => {},
      onToggleMusic: () => {},
    };

    // 3a. TitleDashboard Day-1 clean SSR (NO Interstellar Legacy banner!)
    const day1TitleHtml = renderToStaticMarkup(
      React.createElement(TitleDashboard, {
        ...noopTitleProps,
        initialSlots: [],
        initialActiveSave: day1,
        initialReady: true,
      })
    );
    check(day1TitleHtml.includes('RIMFRONT'), 'TitleDashboard Day-1 SSR renders brand title');
    check(day1TitleHtml.includes('Play now'), 'TitleDashboard Day-1 SSR preserves Play now CTA');
    check(day1TitleHtml.includes('Customize colony'), 'TitleDashboard Day-1 SSR preserves Customize colony CTA');
    check(day1TitleHtml.includes('data-testid="open-challenge-code"'), 'TitleDashboard Day-1 SSR preserves Challenge code CTA');
    check(
      !day1TitleHtml.includes('data-testid="wave51-interstellar-legacy-banner"'),
      'TitleDashboard Day-1 SSR cleanly OMITS wave51-interstellar-legacy-banner when hasLegacy === false'
    );
    const day1TitleText = stripHtmlTags(day1TitleHtml);
    check(!FORBIDDEN_NON_ENGLISH_UI.test(day1TitleText), 'TitleDashboard Day-1 SSR is 100% English');
    check(!FORBIDDEN_RAW_SNAKE_IDS.test(day1TitleText), 'TitleDashboard Day-1 SSR has 0 raw snake_case leaks');

    // 3b. TitleDashboard World #2-#4 SSR across ALL 4 Exoplanets
    for (let i = 0; i < exoFixtures.length; i += 1) {
      const fx = exoFixtures[i];
      const spec = EXOPLANET_CATALOG[fx.id];
      const html = renderToStaticMarkup(
        React.createElement(TitleDashboard, {
          ...noopTitleProps,
          initialSlots: [builtExoSlots[i]],
          initialActiveSave: builtExoStates[i],
          initialReady: true,
        })
      );
      check(
        html.includes('data-testid="wave51-interstellar-legacy-banner"'),
        `TitleDashboard SSR (${spec.name}) renders wave51-interstellar-legacy-banner`
      );
      check(
        html.includes('data-testid="wave51-legacy-star-crest"') &&
          html.includes('data-testid="wave51-legacy-world-heading"') &&
          html.includes('data-testid="wave51-legacy-heirloom-chips"') &&
          html.includes('data-testid="wave51-continue-exoplanet-btn"'),
        `TitleDashboard SSR (${spec.name}) renders crest, world heading, heirloom chips, and continue CTA`
      );
      const text = stripHtmlTags(html);
      for (const expected of [
        'Interstellar Legacy',
        `World #${fx.worldNumber} · ${spec.name}`,
        fx.dynastyName,
        `Founders ${fx.founders}`,
        `Androids ${fx.androids}`,
        `Books ${fx.books}`,
        `Alien Tech ${fx.blueprints}`,
        `Continue ${spec.name}`,
      ]) {
        check(
          text.includes(expected),
          `TitleDashboard SSR (${spec.name}) displays "${expected}"`
        );
      }
      check(!FORBIDDEN_NON_ENGLISH_UI.test(text), `TitleDashboard SSR (${spec.name}) is 100% English`);
      check(!FORBIDDEN_RAW_SNAKE_IDS.test(text), `TitleDashboard SSR (${spec.name}) has 0 raw snake_case leaks`);
    }

    // 3c. EraForgeRoadmapModal closed & Day-1 Homeworld SSR
    const closedEraHtml = renderToStaticMarkup(
      React.createElement(EraForgeRoadmapModal, {
        state: day1,
        open: false,
        onClose: () => {},
        onChange: () => {},
      })
    );
    check(closedEraHtml === '', 'EraForgeRoadmapModal renders empty markup when open=false');

    const day1EraHtml = renderToStaticMarkup(
      React.createElement(EraForgeRoadmapModal, {
        state: day1,
        open: true,
        onClose: () => {},
        onChange: () => {},
      })
    );
    check(
      day1EraHtml.includes('data-testid="wave51-exoplanet-hud-card"') &&
        day1EraHtml.includes('data-testid="wave49-civ-mission-city-panel"'),
      'EraForgeRoadmapModal Day-1 SSR renders Wave 51 HUD card while preserving Wave 49 panel'
    );
    const day1EraText = stripHtmlTags(day1EraHtml);
    for (const expected of [
      'World #1',
      'RimFront Prime',
      'Frontier Homeworld',
      'Crop Fertility',
      'Ore & Geothermal',
      'Xeno-Decoding',
      'Frontier Threat',
    ]) {
      check(day1EraText.includes(expected), `EraForgeRoadmapModal Day-1 SSR displays "${expected}"`);
    }
    check(!FORBIDDEN_NON_ENGLISH_UI.test(day1EraText), 'EraForgeRoadmapModal Day-1 SSR is 100% English');
    check(!FORBIDDEN_RAW_SNAKE_IDS.test(day1EraText), 'EraForgeRoadmapModal Day-1 SSR has 0 raw snake_case leaks');

    // 3d. EraForgeRoadmapModal World #2-#4 SSR across ALL 4 Exoplanets with optional callbacks
    for (let i = 0; i < exoFixtures.length; i += 1) {
      const fx = exoFixtures[i];
      const spec = EXOPLANET_CATALOG[fx.id];
      const eraHtml = renderToStaticMarkup(
        React.createElement(EraForgeRoadmapModal, {
          state: builtExoStates[i],
          open: true,
          onClose: () => {},
          onChange: () => {},
          onSelectExoplanetFocus: () => {},
          onOpenOffworldAtlas: () => {},
        })
      );
      check(
        eraHtml.includes('data-testid="wave51-exoplanet-hud-card"') &&
          eraHtml.includes('data-testid="wave51-hud-world-badge"') &&
          eraHtml.includes('data-testid="wave51-planetary-modifiers-grid"') &&
          eraHtml.includes('data-testid="wave51-modifier-crop-fertility"') &&
          eraHtml.includes('data-testid="wave51-modifier-ore-geothermal"') &&
          eraHtml.includes('data-testid="wave51-modifier-xeno-decoding"') &&
          eraHtml.includes('data-testid="wave51-modifier-frontier-threat"') &&
          eraHtml.includes('data-testid="wave51-carried-heirlooms-strip"') &&
          eraHtml.includes('data-testid="wave51-select-exoplanet-focus-btn"') &&
          eraHtml.includes('data-testid="wave51-open-offworld-atlas-btn"') &&
          eraHtml.includes('data-testid="wave51-exoplanet-brief-toggle"') &&
          eraHtml.includes('data-testid="wave49-civ-mission-city-panel"'),
        `EraForgeRoadmapModal SSR (${spec.name}) renders all Wave 51 HUD testids + Wave 49 panel`
      );
      const eraText = stripHtmlTags(eraHtml);
      for (const expected of [
        `World #${fx.worldNumber}`,
        spec.name,
        fx.dynastyName,
        fx.expectedVesselLabel,
        'Crop Fertility',
        fx.expectedCrop,
        'Ore & Geothermal',
        fx.expectedOre,
        'Xeno-Decoding',
        fx.expectedXeno,
        'Frontier Threat',
        fx.expectedThreat,
        `Founders ${fx.founders}`,
        `Androids ${fx.androids}`,
        `Books ${fx.books}`,
        `Alien Tech ${fx.blueprints}`,
        'Focus Exoplanet',
        'Off-World Atlas',
      ]) {
        check(eraText.includes(expected), `EraForgeRoadmapModal SSR (${spec.name}) displays "${expected}"`);
      }
      check(!FORBIDDEN_NON_ENGLISH_UI.test(eraText), `EraForgeRoadmapModal SSR (${spec.name}) is 100% English`);
      check(!FORBIDDEN_RAW_SNAKE_IDS.test(eraText), `EraForgeRoadmapModal SSR (${spec.name}) has 0 raw snake_case leaks`);

      // Verify Wave 49 ViewModel still works cleanly on Exoplanet colonies
      const w49Vm = buildWave49CivMasterplanViewModel(deepFreeze(structuredClone(builtExoStates[i])));
      check(w49Vm.totalStages === 7 && w49Vm.stage >= 1, `${spec.name}: Wave 49 Civ Masterplan ViewModel stays 100% intact`);
    }
  }

  // =========================================================================
  // 4. Static Hygiene, Mobile UX (>=44px, flex-col sm:flex-row), & Architecture Guardrails
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const titleSrc = fs.readFileSync(path.join(root, 'src', 'components', 'TitleDashboard.tsx'), 'utf8');
    const eraSrc = fs.readFileSync(path.join(root, 'src', 'components', 'EraForgeRoadmapModal.tsx'), 'utf8');
    const selfTestSrc = fs.readFileSync(path.join(root, 'tests', 'wave51ExoplanetLegacyUi.test.ts'), 'utf8');

    // ZERO liveRuntimeBridge imports in BOTH owned components
    const bridgeImportRe = /^\s*import\b.*liveRuntimeBridge|import\s*\([^)]*liveRuntimeBridge/m;
    check(!bridgeImportRe.test(titleSrc), 'TitleDashboard.tsx has ZERO liveRuntimeBridge imports');
    check(!bridgeImportRe.test(eraSrc), 'EraForgeRoadmapModal.tsx has ZERO liveRuntimeBridge imports');

    // ZERO non-deterministic RNG calls across all owned files
    const forbiddenRandomRe = new RegExp('\\bMath\\.' + 'random\\s*\\(');
    check(!forbiddenRandomRe.test(titleSrc), 'TitleDashboard.tsx contains 0 non-deterministic RNG calls');
    check(!forbiddenRandomRe.test(eraSrc), 'EraForgeRoadmapModal.tsx contains 0 non-deterministic RNG calls');
    check(!forbiddenRandomRe.test(selfTestSrc), 'wave51ExoplanetLegacyUi.test.ts contains 0 non-deterministic RNG calls');

    // Strictly resolve paths via path.resolve(process.cwd(), ...) cleanly
    const forbiddenUrlHelperRe = new RegExp('fileURL' + 'ToPath');
    check(!forbiddenUrlHelperRe.test(selfTestSrc), 'wave51ExoplanetLegacyUi.test.ts uses path.resolve(process.cwd(), ...) cleanly');

    // 100% English source audit
    for (const [label, src] of [
      ['src/components/TitleDashboard.tsx', titleSrc],
      ['src/components/EraForgeRoadmapModal.tsx', eraSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} remains 100% English-only`);
    }

    // TitleDashboard Wave 51 banner responsive mobile checks
    const legacyBannerMatch = titleSrc.match(
      /data-testid="wave51-interstellar-legacy-banner"[\s\S]*?<\/section>/
    );
    check(Boolean(legacyBannerMatch), 'TitleDashboard.tsx renders wave51-interstellar-legacy-banner section');
    const legacyBanner = legacyBannerMatch![0];
    check(
      legacyBanner.includes('flex-col sm:flex-row') &&
        legacyBanner.includes('min-w-0') &&
        legacyBanner.includes('break-words') &&
        legacyBanner.includes('overflow-hidden'),
      'wave51-interstellar-legacy-banner enforces flex-col sm:flex-row, min-w-0, break-words, and overflow-hidden'
    );
    const bannerButtons = extractJsxButtonOpenTags(legacyBanner);
    check(bannerButtons.length >= 1, `TitleDashboard legacy banner has interactive CTA button (${bannerButtons.length})`);
    for (let i = 0; i < bannerButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]/.test(bannerButtons[i]),
        `TitleDashboard legacy banner button #${i + 1} enforces >=44px tap target`
      );
      if (bannerButtons[i].includes('disabled=')) {
        check(
          bannerButtons[i].includes('disabled:text-slate-400'),
          `TitleDashboard legacy banner button #${i + 1} enforces disabled:text-slate-400`
        );
      }
    }

    // EraForgeRoadmapModal Wave 51 HUD card responsive mobile checks
    const hudCardMatch = eraSrc.match(/data-testid="wave51-exoplanet-hud-card"[\s\S]*?<\/section>/);
    check(Boolean(hudCardMatch), 'EraForgeRoadmapModal.tsx renders wave51-exoplanet-hud-card section');
    const hudCard = hudCardMatch![0];
    check(
      hudCard.includes('flex-col sm:flex-row') &&
        hudCard.includes('min-w-0') &&
        hudCard.includes('break-words') &&
        hudCard.includes('overflow-hidden'),
      'wave51-exoplanet-hud-card enforces flex-col sm:flex-row, min-w-0, break-words, and overflow-hidden'
    );

    const eraButtons = extractJsxButtonOpenTags(eraSrc);
    check(eraButtons.length >= 9, `EraForgeRoadmapModal.tsx interactive buttons audited (${eraButtons.length})`);
    for (let i = 0; i < eraButtons.length; i += 1) {
      const btn = eraButtons[i];
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(btn),
        `EraForgeRoadmapModal button #${i + 1} enforces >=44px tap target`
      );
      if (btn.includes('disabled=')) {
        check(
          btn.includes('disabled:text-slate-400'),
          `EraForgeRoadmapModal disabled button #${i + 1} enforces disabled:text-slate-400`
        );
      }
    }

    // Preserve TitleDashboard entry flow & Wave 49 exports intact
    check(
      titleSrc.includes('buildColonyConfigFromChallenge') &&
        titleSrc.includes('buildShareableTitleChallengeCode') &&
        titleSrc.includes('Play now') &&
        titleSrc.includes('Continue') &&
        titleSrc.includes('Customize colony') &&
        titleSrc.includes('All colonies') &&
        titleSrc.includes('Challenge code'),
      'TitleDashboard preserves existing challenge exports & full entry flow intact'
    );
    check(
      eraSrc.includes('export function buildWave49CivMasterplanViewModel') &&
        eraSrc.includes('data-testid="wave49-civ-mission-city-panel"'),
      'EraForgeRoadmapModal preserves Wave 49 Suite 335 exports and testids intact'
    );
  }

  const summary =
    `Wave 51 Track 4 Interstellar Legacy Title Dashboard & Active Exoplanet Civilization HUD verified (${assertions} assertions): ` +
    'pure zero-mutation buildWave51InterstellarLegacySummary + buildWave51ExoplanetHudViewModel across Day-1 Homeworld, World #1 Daughter-Colony-only isolation, all 4 Exoplanets (World #2-#4 + alias normalization + compact livingExpansion.offworld decoding), SSR via react-dom/server.browser for BOTH TitleDashboard & EraForgeRoadmapModal, >=44px tap targets, flex-col sm:flex-row, min-w-0, break-words, 100% English, 0 raw snake_case, 0 liveRuntimeBridge imports & 0 non-deterministic RNG.';

  return {
    passed: true,
    assertions,
    summary,
  };
}

export const runAllTests = runWave51ExoplanetLegacyUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave51ExoplanetLegacyUi.test.ts')
) {
  const res = runWave51ExoplanetLegacyUiTests();
  console.log(`PASS wave51ExoplanetLegacyUi (${res.assertions} assertions): ${res.summary}`);
  process.exit(0);
}
