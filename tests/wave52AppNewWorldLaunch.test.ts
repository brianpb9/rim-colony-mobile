import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import { executeAppExoplanetTouchdown } from '../src/App';
import { buildWave51InterstellarLegacySummary } from '../src/components/TitleDashboard';
import {
  WorldModal,
  deriveWave52PendingLaunchManifest,
  executeWave50LaunchPlanetMigration,
} from '../src/components/WorldModal';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  createInitialGameState,
  generateStartingCrew,
  getStartingResources,
  readActiveExoplanetProfile,
} from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  listColonyLibrary,
  loadGame,
  saveNewColony,
} from '../src/game/storage';
import {
  createAlienTechAscensionState,
  serializeAlienTechAscension,
  type AlienTechAscensionState,
} from '../src/game/systems/alienTechAscension';
import {
  EXOPLANET_CATALOG,
  EXOPLANET_IDS,
  type ExoplanetId,
  type NewWorldSeedManifest,
} from '../src/game/systems/offworldMigration';
import type { GameState, StructureType } from '../src/game/types';

export interface Wave52AppNewWorldLaunchReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

type StateWithLivingOffworld = GameState & {
  livingExpansion?: {
    offworld?: unknown;
    alienAscension?: unknown;
    norlandCourt?: unknown;
    activeExoplanet?: unknown;
    [key: string]: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|kapal|planet|bintang)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:mining_outpost|agrarian_breadbasket|xeno_research_citadel|verdant_gaia|verdant_gaia_iv|crystalline_forge|crystalline_forge_ix|archon_relic_world|archon_prime|crimson_frontier|modular_starship|xeno_drive_gravship|dual_fleet|under_raid|raw_food|colony_founded|colony_upgraded|tribute_delivered|frontier_raid|defense_reinforced|raid_breach|planet_migration|phase_lance_rifle|singularity_arc_cannon|plasma_edge_glaive|adaptive_phase_exo_armor|xeno_android_chassis|anti_grav_skimmer|phase_gate_teleporter|holographic_dream_dome|zero_g_arena|empathic_resonance_spire|zero_point_generator|bio_alloy_wall|molecular_synth_kitchen)\b/;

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

function createMemoryLocalStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(String(key), String(value));
    },
  };
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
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
  let cursor = 0;
  while (cursor < source.length) {
    const start = source.indexOf('<button', cursor);
    if (start === -1) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      cursor = start + 7;
      continue;
    }
    let i = start + 7;
    let braceDepth = 0;
    let quote: string | null = null;
    while (i < source.length) {
      const ch = source[i];
      if (quote) {
        if (ch === '\\') {
          i += 2;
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
        tags.push(source.slice(start, i + 1));
        cursor = i + 1;
        break;
      }
      i += 1;
    }
    if (i >= source.length) break;
  }
  return tags;
}

function buildConnectedModularStarshipOnMap(
  state: StateWithLivingOffworld,
  casketCount = 5
): void {
  const cx = Math.max(4, Math.min(state.width - 8, Math.floor(state.width / 2)));
  const cy = Math.max(4, Math.min(state.height - 6, Math.floor(state.height / 2)));

  const place = (x: number, y: number, type: StructureType) => {
    const tile = state.tiles[y]?.[x];
    if (!tile) return;
    tile.terrain = 'stone_floor';
    tile.natural = 'none';
    tile.fire = 0;
    tile.designation = 'none';
    tile.structure = {
      type,
      hp: 300,
      maxHp: 300,
      brokenDown: false,
    };
  };

  place(cx - 2, cy, 'ship_engine');
  place(cx - 1, cy, 'ship_beam');
  place(cx, cy, 'ship_reactor');
  place(cx + 1, cy, 'ship_beam');
  place(cx + 2, cy, 'ship_engine');
  place(cx, cy - 1, 'ship_ai_core');

  const casketOffsets: Array<[number, number]> = [
    [cx - 1, cy - 1],
    [cx + 1, cy - 1],
    [cx - 1, cy + 1],
    [cx, cy + 1],
    [cx + 1, cy + 1],
    [cx + 2, cy + 1],
  ];
  for (let i = 0; i < Math.min(casketCount, casketOffsets.length); i += 1) {
    place(casketOffsets[i][0], casketOffsets[i][1], 'ship_casket');
  }
  state.gridVersion = (state.gridVersion ?? 0) + 1;
}

function attachAlienAscension(
  state: StateWithLivingOffworld,
  opts: {
    gravships?: number;
    blueprints?: AlienTechAscensionState['unlockedTechs'];
    androids?: Array<{ id: string; name: string }>;
  }
): void {
  const alien = createAlienTechAscensionState(520399, state.day);
  alien.builtTransports.xeno_drive_gravship = opts.gravships ?? 0;
  alien.unlockedTechs = [...(opts.blueprints ?? [])];
  alien.androids = (opts.androids ?? []).map((a) => ({
    colonistId: a.id,
    colonistName: a.name,
    ascendedDay: Math.max(10, state.day - 2),
    bleedingImmunity: true,
    minSafeTempC: -70,
    maxSafeTempC: 80,
    workEfficiencyBonusPct: 28,
    combatEfficiencyBonusPct: 28,
    immuneToInfection: true,
    ideoligionStance: 'celebrated',
    moraleImpact: 4,
  }));

  if (!state.livingExpansion) state.livingExpansion = {};
  state.livingExpansion.alienAscension = {
    v: 1,
    d: state.day,
    p: JSON.parse(serializeAlienTechAscension(alien)),
  };
}

function attachKnowledgeBooks(
  state: StateWithLivingOffworld,
  books: Array<{ id: string; doctrineId: string; title: string }>
): void {
  if (!state.livingExpansion) state.livingExpansion = {};
  state.livingExpansion.norlandCourt = {
    v: 1,
    d: state.day,
    b: books.map((b) => ({
      i: b.id,
      d: b.doctrineId,
      t: b.title,
      c: 2,
      m: [],
      s: 'transcribed',
    })),
  };
}

function makeLaunchReadyHomeworld(
  seed: number,
  colonyName = 'Solstice Prime',
  day = 42
): StateWithLivingOffworld {
  const s = runWithClock({ rng: seed, sequence: 5203, remainder: 0 }, () =>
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
  ) as StateWithLivingOffworld;

  s.colonyId = `col_origin_${seed}`;
  s.day = day;
  s.hour = 11;
  s.gameTime = day * SECONDS_PER_DAY;
  s.weather = { type: 'clear', endsAt: (day + 2) * SECONDS_PER_DAY };
  s.hudPrefs = {
    reducedMotion: true,
    noShake: false,
    noHaptics: true,
    lowPerf: false,
  };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  while (s.pawns.length < 5 && s.pawns.length > 0) {
    const base = s.pawns[0];
    s.pawns.push({
      ...base,
      id: `pioneer-${s.pawns.length + 1}`,
      name: `Pioneer ${s.pawns.length + 1}`,
      age: 25 + s.pawns.length,
      isYouth: false,
      skills: { ...base.skills },
      needs: { ...base.needs },
      roles: { ...base.roles },
    });
  }
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.isYouth = false;
    p.hp = p.maxHp || 100;
    p.age = Math.max(22, p.age ?? 26);
  }
  Object.assign(s.resources, {
    wood: 900,
    stone: 450,
    steel: 750,
    raw_food: 180,
    meal: 260,
    medicine: 45,
    silver: 2400,
    component: 40,
    chemfuel: 520,
  });

  buildConnectedModularStarshipOnMap(s, 5);
  attachAlienAscension(s, {
    gravships: 1,
    blueprints: ['xeno_drive_gravship', 'phase_lance_rifle', 'bio_alloy_wall'],
    androids: [{ id: s.pawns[0].id, name: s.pawns[0].name }],
  });
  attachKnowledgeBooks(s, [
    { id: 'book_astro', doctrineId: 'orbital_navigation', title: 'Starborn Astrogation' },
    { id: 'book_agronomy', doctrineId: 'agrarian_mastery', title: 'Frontier Soil Almanac' },
  ]);

  return s;
}

export async function runWave52AppNewWorldLaunchTests(): Promise<Wave52AppNewWorldLaunchReport> {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`FAIL [wave52AppNewWorldLaunch]: ${msg}`);
    assertions += 1;
  };

  const prevStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const installFreshStorage = (): Storage => {
    const mem = createMemoryLocalStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: mem,
      configurable: true,
      writable: true,
    });
    return mem;
  };

  try {
    // =========================================================================
    // 1. End-to-End Pipeline Across ALL 4 Exoplanets with Real Storage Persistence
    // =========================================================================
    const world2ByExoplanet = new Map<ExoplanetId, GameState>();
    const launchManifestsByExo = new Map<ExoplanetId, NewWorldSeedManifest>();

    for (let idx = 0; idx < EXOPLANET_IDS.length; idx += 1) {
      const exoId = EXOPLANET_IDS[idx];
      const spec = EXOPLANET_CATALOG[exoId];
      installFreshStorage();

      const origin = makeLaunchReadyHomeworld(520310 + idx * 17, `Prime Reach ${idx + 1}`, 42);
      const initialOriginSave = saveNewColony(origin);
      check(
        initialOriginSave.ok && initialOriginSave.colonyId === origin.colonyId,
        `[${exoId}] Seeded origin homeworld save slot (${origin.colonyId})`
      );

      const preFuel = origin.resources.chemfuel ?? 0;
      const preMeals = origin.resources.meal;
      const launch = executeWave50LaunchPlanetMigration(origin, exoId);
      check(
        launch.ok && launch.seedManifest !== null && launch.legacyRecord !== null,
        `[${exoId}] executeWave50LaunchPlanetMigration succeeded with valid seedManifest`
      );
      check(
        (origin.resources.chemfuel ?? 0) === preFuel - spec.launchCost.chemfuel &&
          origin.resources.meal === preMeals - spec.launchCost.meal,
        `[${exoId}] Paid exact real launch fuel (${spec.launchCost.chemfuel} Chemfuel, ${spec.launchCost.meal} Meals) with zero freebies`
      );

      const manifest = launch.seedManifest!;
      launchManifestsByExo.set(exoId, manifest);

      let appliedState: GameState | null = null;
      let appliedToast = '';
      let modalClosed = false;

      const touchdown = await executeAppExoplanetTouchdown({
        currentState: origin,
        manifest,
        onApplyNewState: (nextWorld, meta) => {
          appliedState = nextWorld;
          appliedToast = meta.toastMessage;
          modalClosed = true;
        },
      });

      check(
        touchdown.ok &&
          touchdown.originSaved &&
          touchdown.newWorldSaved &&
          touchdown.applied &&
          touchdown.newWorldState !== null,
        `[${exoId}] executeAppExoplanetTouchdown completed all 4 orchestration steps cleanly`
      );
      check(
        touchdown.toastMessage === `Touched down on ${spec.name} · World #2` &&
          appliedToast === touchdown.toastMessage &&
          modalClosed === true,
        `[${exoId}] Emitted exact plain-English arrival toast and closed WorldModal`
      );
      check(
        !FORBIDDEN_NON_ENGLISH_UI.test(touchdown.toastMessage) &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(touchdown.toastMessage),
        `[${exoId}] Arrival toast is 100% English with zero raw snake_case leaks`
      );

      const world2 = touchdown.newWorldState!;
      check(appliedState === world2, `[${exoId}] onApplyNewState received the live World #2 GameState`);
      check(
        world2.day === 1 &&
          world2.gameOver === false &&
          world2.victory === false &&
          world2.biome === spec.recommendedBiome &&
          world2.colonyId !== origin.colonyId,
        `[${exoId}] World #2 is a fresh playable Day-1 colony on biome ${spec.recommendedBiome} with distinct colonyId`
      );
      check(
        world2.hudPrefs?.reducedMotion === true && world2.hudPrefs?.noHaptics === true,
        `[${exoId}] Preserved player UI accessibility hudPrefs across touchdown`
      );

      // Zero resource freebies check against standard Day-1 crashlanded starting pool
      const baselineStart = getStartingResources('crashlanded', spec.recommendedBiome, origin.difficulty);
      check(
        world2.resources.wood === baselineStart.wood &&
          world2.resources.steel === baselineStart.steel &&
          world2.resources.stone === baselineStart.stone &&
          world2.resources.meal === baselineStart.meal &&
          world2.resources.silver === baselineStart.silver &&
          (world2.resources.chemfuel ?? 0) === (baselineStart.chemfuel ?? 0),
        `[${exoId}] World #2 starts with exact Day-1 baseline resources (zero freebies)`
      );

      // Verify readActiveExoplanetProfile on live World #2 state
      const liveProfile = readActiveExoplanetProfile(world2);
      check(
        liveProfile !== null &&
          liveProfile.id === exoId &&
          liveProfile.name === spec.name &&
          liveProfile.worldNumber === 2 &&
          liveProfile.originColonyName === origin.colonyName &&
          liveProfile.blueprintsCarried === manifest.decodedAlienBlueprints.length &&
          liveProfile.booksCarried === manifest.knowledgeBooks.length &&
          liveProfile.foundersCarried === manifest.heirloomFounders.length &&
          liveProfile.androidsCarried === manifest.xenoAndroids.length,
        `[${exoId}] readActiveExoplanetProfile matches exoplanet metadata & heirloom carryover`
      );

      // Verify origin homeworld World #1 save is preserved intact in storage
      const reloadedOrigin = loadGame(origin.colonyId);
      check(
        reloadedOrigin !== null &&
          reloadedOrigin.colonyId === origin.colonyId &&
          reloadedOrigin.colonyName === origin.colonyName &&
          reloadedOrigin.day === 42 &&
          readActiveExoplanetProfile(reloadedOrigin) === null,
        `[${exoId}] Origin World #1 homeworld save remains preserved & intact in storage`
      );

      // Verify World #2 save is persisted & detected on reload + TitleDashboard Wave 51 scanner
      const reloadedWorld2 = loadGame(world2.colonyId);
      check(
        reloadedWorld2 !== null &&
          reloadedWorld2.colonyId === world2.colonyId &&
          reloadedWorld2.day === 1,
        `[${exoId}] New World #2 Exoplanet colony is persisted & loadable from storage`
      );
      const reloadedProfile = reloadedWorld2 ? readActiveExoplanetProfile(reloadedWorld2) : null;
      check(
        reloadedProfile !== null &&
          reloadedProfile.id === exoId &&
          reloadedProfile.worldNumber === 2 &&
          reloadedProfile.name === spec.name,
        `[${exoId}] Reloaded World #2 save is cleanly detected by readActiveExoplanetProfile`
      );

      const librarySlots = listColonyLibrary();
      check(
        librarySlots.length === 2 &&
          librarySlots.some((slot) => slot.colonyId === origin.colonyId) &&
          librarySlots.some((slot) => slot.colonyId === world2.colonyId),
        `[${exoId}] Colony library retains BOTH World #1 origin and World #2 exoplanet slots`
      );

      const legacySummary = buildWave51InterstellarLegacySummary(librarySlots, reloadedWorld2);
      check(
        legacySummary.hasLegacy === true &&
          legacySummary.highestWorldNumber === 2 &&
          legacySummary.latestExoplanetId === exoId &&
          legacySummary.latestExoplanetName === spec.name &&
          legacySummary.targetSlotId === world2.colonyId &&
          legacySummary.headline === `World #2 · ${spec.name}`,
        `[${exoId}] TitleDashboard Wave 51 Interstellar Legacy Banner immediately detects saved World #2`
      );

      // Live playability tick smoke test (no crash, no NaN)
      world2.speed = 1;
      stepSimulation(world2, 0.05);
      check(
        Number.isFinite(world2.gameTime) &&
          world2.gameTime > 0 &&
          world2.pawns.some((p) => p.faction === 'colony' && !p.dead),
        `[${exoId}] Live World #2 colony advances cleanly through stepSimulation`
      );

      world2ByExoplanet.set(exoId, world2);
    }

    // =========================================================================
    // 2. Orchestration Ordering, Rollback Safety, Duplicate Slot Disambiguation & World #3
    // =========================================================================
    {
      installFreshStorage();
      const origin = makeLaunchReadyHomeworld(520380, 'Order Bastion', 45);
      saveNewColony(origin);
      const launch = executeWave50LaunchPlanetMigration(origin, 'verdant_gaia');
      check(launch.ok && launch.seedManifest !== null, 'Prepared launch manifest for ordering tests');
      const manifest = launch.seedManifest!;

      // 2A: Strict execution sequence order
      const callOrder: string[] = [];
      let receivedDifficulty: string | undefined;
      let receivedOriginName: string | undefined;
      const orderedRes = await executeAppExoplanetTouchdown({
        currentState: origin,
        manifest,
        saveOrigin: async () => {
          callOrder.push('saveOrigin');
          return { ok: true, colonyId: origin.colonyId };
        },
        createWorld: async (m, opts) => {
          callOrder.push('createWorld');
          receivedDifficulty = opts?.difficulty;
          receivedOriginName = opts?.originColonyName;
          const stub = makeLaunchReadyHomeworld(520381, 'Verdant Haven', 1);
          stub.colonyId = `col_mock_${m.exoplanetId}`;
          return stub;
        },
        saveNewWorld: async (w) => {
          callOrder.push('saveNewWorld');
          return { ok: true, colonyId: w.colonyId };
        },
        onApplyNewState: async () => {
          callOrder.push('onApplyNewState');
        },
      });
      check(
        orderedRes.ok &&
          callOrder.join('->') === 'saveOrigin->createWorld->saveNewWorld->onApplyNewState' &&
          receivedDifficulty === origin.difficulty &&
          receivedOriginName === origin.colonyName,
        'executeAppExoplanetTouchdown enforces exact order saveOrigin -> createWorld -> saveNewWorld -> onApplyNewState'
      );

      // 2B: Rollback when origin homeworld save fails (World #1 must never be abandoned)
      let leakedCreate = false;
      let leakedNewSave = false;
      let leakedApply = false;
      const originFailRes = await executeAppExoplanetTouchdown({
        currentState: origin,
        manifest,
        saveOrigin: async () => ({ ok: false, error: 'Storage quota locked.' }),
        createWorld: async () => {
          leakedCreate = true;
          return origin;
        },
        saveNewWorld: async () => {
          leakedNewSave = true;
          return { ok: true };
        },
        onApplyNewState: () => {
          leakedApply = true;
        },
      });
      check(
        !originFailRes.ok &&
          !originFailRes.originSaved &&
          !originFailRes.newWorldSaved &&
          !originFailRes.applied &&
          !leakedCreate &&
          !leakedNewSave &&
          !leakedApply &&
          originFailRes.error === 'Storage quota locked.',
        'Failed origin save aborts touchdown cleanly before world creation or state switch'
      );

      // 2C: Rollback when new World #2 save fails (do not apply unsaved world)
      let leakedApplyOnNewFail = false;
      const newSaveFailRes = await executeAppExoplanetTouchdown({
        currentState: origin,
        manifest,
        saveOrigin: async () => ({ ok: true, colonyId: origin.colonyId }),
        saveNewWorld: async () => ({ ok: false, error: 'All save slots are full.' }),
        onApplyNewState: () => {
          leakedApplyOnNewFail = true;
        },
      });
      check(
        !newSaveFailRes.ok &&
          newSaveFailRes.originSaved &&
          !newSaveFailRes.newWorldSaved &&
          !newSaveFailRes.applied &&
          !leakedApplyOnNewFail &&
          newSaveFailRes.error === 'All save slots are full.',
        'Failed World #2 save aborts cleanly without switching active state'
      );

      // 2D: Ended colony guard
      const fallen = makeLaunchReadyHomeworld(520382, 'Fallen Spire', 45);
      fallen.gameOver = true;
      let fallenCalled = false;
      const fallenRes = await executeAppExoplanetTouchdown({
        currentState: fallen,
        manifest,
        saveOrigin: async () => {
          fallenCalled = true;
          return { ok: true };
        },
      });
      check(
        !fallenRes.ok && !fallenRes.originSaved && !fallenCalled,
        'Ended colony (gameOver) is blocked from exoplanet touchdown cleanly'
      );

      // 2E: Duplicate deterministic colonyId disambiguation on repeated touchdown
      installFreshStorage();
      const repeatOrigin = makeLaunchReadyHomeworld(520385, 'Echo Origin', 44);
      saveNewColony(repeatOrigin);
      const repeatLaunch = executeWave50LaunchPlanetMigration(repeatOrigin, 'crystalline_forge');
      check(repeatLaunch.ok && repeatLaunch.seedManifest !== null, 'Prepared repeat launch manifest');
      const firstTd = await executeAppExoplanetTouchdown({
        currentState: repeatOrigin,
        manifest: repeatLaunch.seedManifest!,
      });
      const secondTd = await executeAppExoplanetTouchdown({
        currentState: repeatOrigin,
        manifest: repeatLaunch.seedManifest!,
      });
      check(
        firstTd.ok &&
          secondTd.ok &&
          firstTd.newWorldState !== null &&
          secondTd.newWorldState !== null &&
          firstTd.newWorldState.colonyId !== secondTd.newWorldState.colonyId &&
          listColonyLibrary().length === 3,
        'Repeated touchdown from same origin disambiguates colonyId without overwriting prior saves'
      );

      // 2F: Multi-generation World #2 -> World #3 Ascension Chain
      const w2 = firstTd.newWorldState as StateWithLivingOffworld;
      w2.day = 48;
      w2.gameTime = 48 * SECONDS_PER_DAY;
      w2.resources.chemfuel = 450;
      w2.resources.meal = 200;
      buildConnectedModularStarshipOnMap(w2, 5);
      attachAlienAscension(w2, {
        gravships: 1,
        blueprints: ['xeno_drive_gravship', 'phase_lance_rifle'],
        androids: [{ id: w2.pawns[0].id, name: w2.pawns[0].name }],
      });
      const w3Launch = executeWave50LaunchPlanetMigration(w2, 'archon_relic_world');
      check(
        w3Launch.ok && w3Launch.worldNumberAfter === 3 && w3Launch.seedManifest?.worldNumber === 3,
        'World #2 colony launches cleanly to World #3 (Archon Prime)'
      );
      const w3Td = await executeAppExoplanetTouchdown({
        currentState: w2,
        manifest: w3Launch.seedManifest!,
      });
      const w3Profile = w3Td.newWorldState ? readActiveExoplanetProfile(w3Td.newWorldState) : null;
      check(
        w3Td.ok &&
          w3Td.worldNumber === 3 &&
          w3Td.toastMessage === 'Touched down on Archon Prime · World #3' &&
          w3Profile !== null &&
          w3Profile.id === 'archon_relic_world' &&
          w3Profile.worldNumber === 3,
        'World #2 -> World #3 touchdown produces playable World #3 Archon Prime colony and toast'
      );
    }

    // =========================================================================
    // 3. WorldModal SSR Verification (react-dom/server.browser, 0 Mutation, 100% English)
    // =========================================================================
    {
      // 3A: Pre-launch homeworld must NOT show wave52-enter-exoplanet-btn (backward compatible)
      const preLaunch = makeLaunchReadyHomeworld(520390, 'Prelaunch Bastion', 40);
      const preBefore = JSON.stringify(preLaunch);
      check(
        deriveWave52PendingLaunchManifest(preLaunch) === null,
        'deriveWave52PendingLaunchManifest returns null prior to exoplanet launch'
      );
      const preHtml = renderToStaticMarkup(
        React.createElement(WorldModal, {
          state: preLaunch,
          onClose: () => {},
          onMutate: () => {},
          onPlans: () => {},
          onMigrateEcho: () => {},
        })
      );
      check(
        JSON.stringify(preLaunch) === preBefore &&
          !preHtml.includes('data-testid="wave52-enter-exoplanet-btn"'),
        'Pre-launch WorldModal SSR keeps zero mutation and omits wave52-enter-exoplanet-btn'
      );

      // 3B: Post-launch homeworld auto-derives pending manifest & renders wave52-enter-exoplanet-btn
      const launched = makeLaunchReadyHomeworld(520391, 'Ascension Keep', 42);
      const launchRes = executeWave50LaunchPlanetMigration(launched, 'verdant_gaia');
      check(launchRes.ok && launchRes.seedManifest !== null, 'Seeded Verdant Gaia-IV launch on Ascension Keep');
      const derived = deriveWave52PendingLaunchManifest(launched);
      check(
        derived !== null &&
          derived.exoplanetId === 'verdant_gaia' &&
          derived.exoplanetName === 'Verdant Gaia-IV' &&
          derived.worldNumber === 2,
        'deriveWave52PendingLaunchManifest reconstructs World #2 Verdant Gaia-IV manifest cleanly'
      );

      const postBefore = JSON.stringify(launched);
      const postHtml = renderToStaticMarkup(
        React.createElement(WorldModal, {
          state: launched,
          onClose: () => {},
          onMutate: () => {},
          onPlans: () => {},
          onMigrateEcho: () => {},
          onEnterExoplanetWorld: () => {},
        })
      );
      const postText = stripTags(postHtml);
      check(
        JSON.stringify(launched) === postBefore,
        'Post-launch WorldModal SSR performs ZERO state mutations'
      );
      check(
        postHtml.includes('data-testid="wave52-exoplanet-touchdown-card"') &&
          postHtml.includes('data-testid="wave52-enter-exoplanet-btn"'),
        'Post-launch WorldModal SSR renders wave52-exoplanet-touchdown-card and wave52-enter-exoplanet-btn'
      );
      check(
        postText.includes('Touch Down on Verdant Gaia-IV (World #2)'),
        'Post-launch WorldModal SSR renders exact Touch Down button label for Verdant Gaia-IV (World #2)'
      );
      check(
        !postText.includes('NaN') &&
          !FORBIDDEN_NON_ENGLISH_UI.test(postText) &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(postText),
        'Post-launch WorldModal SSR has 0 NaN, 100% English copy, and 0 raw snake_case leaks'
      );

      // 3C: SSR verification for all 4 exoplanets via explicit initialPendingLaunchManifest prop
      for (const exoId of EXOPLANET_IDS) {
        const spec = EXOPLANET_CATALOG[exoId];
        const manifest = launchManifestsByExo.get(exoId)!;
        const html = renderToStaticMarkup(
          React.createElement(WorldModal, {
            state: preLaunch,
            onClose: () => {},
            onMutate: () => {},
            onPlans: () => {},
            onMigrateEcho: () => {},
            onEnterExoplanetWorld: () => {},
            initialPendingLaunchManifest: manifest,
          })
        );
        const text = stripTags(html);
        check(
          html.includes('data-testid="wave52-enter-exoplanet-btn"') &&
            text.includes(`Touch Down on ${spec.name} (World #2)`),
          `[${exoId}] WorldModal SSR renders wave52-enter-exoplanet-btn with "Touch Down on ${spec.name} (World #2)"`
        );
        check(
          !text.includes('NaN') &&
            !FORBIDDEN_NON_ENGLISH_UI.test(text) &&
            !FORBIDDEN_RAW_SNAKE_IDS.test(text),
          `[${exoId}] WorldModal SSR touchdown view is 100% English with 0 NaN & 0 raw snake_case leaks`
        );
      }

      // 3D: Already-landed World #2 colony must NOT show stale World #2 Touch Down button
      const activeWorld2 = world2ByExoplanet.get('verdant_gaia')!;
      check(
        deriveWave52PendingLaunchManifest(activeWorld2) === null,
        'deriveWave52PendingLaunchManifest returns null once already playing on World #2'
      );
      const world2Html = renderToStaticMarkup(
        React.createElement(WorldModal, {
          state: activeWorld2,
          onClose: () => {},
          onMutate: () => {},
          onPlans: () => {},
          onMigrateEcho: () => {},
        })
      );
      check(
        !world2Html.includes('data-testid="wave52-enter-exoplanet-btn"'),
        'Active World #2 colony WorldModal SSR hides stale World #2 Touch Down button'
      );
    }

    // =========================================================================
    // 4. Static Source & Architecture Audit (WorldModal.tsx & App.tsx)
    // =========================================================================
    {
      const root = resolveProjectRoot();
      const worldSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WorldModal.tsx'), 'utf8');
      const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');

      check(
        !worldSrc.includes('liveRuntimeBridge'),
        'WorldModal.tsx contains ZERO liveRuntimeBridge imports or references'
      );
      check(
        !appSrc.includes('liveRuntimeBridge'),
        'App.tsx contains ZERO liveRuntimeBridge imports or references'
      );
      check(
        worldSrc.includes('onEnterExoplanetWorld?: (manifest: NewWorldSeedManifest)'),
        'WorldModalProps exposes optional backward-compatible onEnterExoplanetWorld prop'
      );
      check(
        appSrc.includes('export async function executeAppExoplanetTouchdown') &&
          appSrc.includes('onEnterExoplanetWorld={handleEnterExoplanetWorld}'),
        'App.tsx exports executeAppExoplanetTouchdown and wires onEnterExoplanetWorld into WorldModal'
      );
      check(
        /const WorldModal = lazy\(\(\) => import\('\.\/components\/WorldModal'\)/.test(appSrc) &&
          !/^import\s+(?!type\b)[^\n]*from\s+['"]\.\/components\/WorldModal['"]/m.test(appSrc) &&
          !/^import\s+(?!type\b)[^\n]*from\s+['"]\.\/game\/systems\/offworldMigration['"]/m.test(appSrc),
        'App.tsx keeps WorldModal lazy-loaded and uses zero runtime value import of offworldMigration'
      );

      const touchdownCardStart = worldSrc.indexOf('data-testid="wave52-exoplanet-touchdown-card"');
      const touchdownCardEnd = worldSrc.indexOf('data-testid="wave50-vessel-fuel-strip"', touchdownCardStart);
      check(
        touchdownCardStart > 0 && touchdownCardEnd > touchdownCardStart,
        'Located Wave 52 touchdown card JSX block inside WorldModal.tsx'
      );
      const touchdownBlock = worldSrc.slice(touchdownCardStart, touchdownCardEnd);
      check(
        touchdownBlock.includes('flex-col sm:flex-row') &&
          touchdownBlock.includes('min-w-0') &&
          touchdownBlock.includes('break-words') &&
          !touchdownBlock.includes('Math.random('),
        'Wave 52 touchdown card enforces mobile-responsive wrapping and 0 Math.random()'
      );

      const touchdownButtons = extractJsxButtonOpenTags(touchdownBlock);
      check(
        touchdownButtons.length === 1 &&
          touchdownButtons[0].includes('data-testid="wave52-enter-exoplanet-btn"') &&
          /min-h-\[(?:4[4-9]|[5-9]\d)px\]/.test(touchdownButtons[0]) &&
          touchdownButtons[0].includes('disabled:text-slate-400') &&
          touchdownButtons[0].includes('disabled:bg-slate-800/80') &&
          touchdownButtons[0].includes('disabled:border-slate-700/80'),
        'wave52-enter-exoplanet-btn enforces >= 44px tap target and accessible disabled contrast'
      );

      const deriveStart = worldSrc.indexOf('export function deriveWave52PendingLaunchManifest');
      const deriveEnd = worldSrc.indexOf('export const WorldModal', deriveStart);
      check(
        deriveStart > 0 &&
          deriveEnd > deriveStart &&
          !worldSrc.slice(deriveStart, deriveEnd).includes('Math.random('),
        'deriveWave52PendingLaunchManifest contains 0 Math.random() calls'
      );

      const helperStart = appSrc.indexOf('export async function executeAppExoplanetTouchdown');
      const helperEnd = appSrc.indexOf('export function App()', helperStart);
      check(
        helperStart > 0 &&
          helperEnd > helperStart &&
          !appSrc.slice(helperStart, helperEnd).includes('Math.random('),
        'executeAppExoplanetTouchdown contains 0 Math.random() calls'
      );
    }
  } finally {
    if (prevStorageDesc) {
      Object.defineProperty(globalThis, 'localStorage', prevStorageDesc);
    } else {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 52 Track 3 Live Playable New-World Exoplanet Migration Execution Wiring verified (${assertions} assertions): end-to-end Wave 50 launch -> seedManifest -> executeAppExoplanetTouchdown across all 4 Exoplanets (Verdant Gaia-IV, Crystalline Forge-IX, Archon Prime, Crimson Frontier), World #1 origin save preserved, World #2+ persisted & detected by readActiveExoplanetProfile + TitleDashboard Wave 51 Interstellar Legacy Banner, strict ordering & rollback safety, World #2 -> World #3 chaining, WorldModal SSR wave52-enter-exoplanet-btn (>=44px, 100% English, 0 raw snake_case leaks, 0 mutations), and 0 liveRuntimeBridge imports.`,
  };
}

export const runAllTests = runWave52AppNewWorldLaunchTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /wave52AppNewWorldLaunch(?:\.test)?\.(?:ts|mjs|js)$/.test(path.resolve(process.argv[1]))
) {
  runWave52AppNewWorldLaunchTests()
    .then((res) => {
      console.log(`PASS wave52AppNewWorldLaunch (${res.assertions} assertions): ${res.summary}`);
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
