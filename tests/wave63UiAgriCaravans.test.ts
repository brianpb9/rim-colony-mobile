import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  WorldModal,
  WAVE63_AGRI_MAX_PERSIST_BYTES,
  WAVE63_CARAVAN_SILVER_FEE,
  buildWave63CaravanQuestsViewModel,
  executeWave63DispatchCaravan,
  executeWave63ResolveQuest,
} from '../src/components/WorldModal';
import {
  CivicDynastyTab,
  WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES,
  buildWave63AgriAnimalsViewModel,
  executeWave63QuarantineBlight,
  executeWave63TameAnimal,
  executeWave63TrainAnimal,
} from '../src/components/CivicDynastyTab';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ANIMAL_SPECIES_CATALOG,
  ANIMAL_SPECIES_IDS,
  ANIMAL_TRAINING_CATALOG,
  ANIMAL_TRAINING_SKILLS,
  CLIMATE_HAZARD_CATALOG,
  CLIMATE_HAZARD_IDS,
  SOIL_TIER_CATALOG,
  WORLD_QUEST_CATALOG,
  WORLD_QUEST_TYPES,
  createAgriTamingCaravanState,
  deserializeAgriTamingFromSave,
  recordAnimalLoss,
  registerCropPlot,
  serializeAgriTamingForSave,
  spawnWorldQuest,
  stepAgriTamingCaravanDaily,
  triggerClimateHazard,
  triggerCropBlight,
  type AgriTamingCaravanState,
  type WorldQuestType,
} from '../src/game/systems/rimworldAgriTamingCaravans';
import type { GameState } from '../src/game/types';

export interface Wave63UiAgriCaravansTestReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

type Wave63TestState = GameState & {
  livingExpansion?: {
    rimworldAgri?: unknown;
    [key: string]: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|kapal|bintang|tutup|suasana|alasan|kelaparan|warga|bahaya|tidur|makan|muat|bantuan|perintah|kampung)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:toxic_fallout|volcanic_winter|cold_snap|heat_wave|stony_soil|normal_soil|rich_soil|hydroponics_basin|release_attack|item_stash|prisoner_rescue|peace_talks|bandit_camp|ancient_vault|trade_request|devilstrand_cloth|herbal_medicine|muffalo_wool|raw_food|at_site|in_progress|sun_lamp)\b/;

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

function makeWave63TestColony(seed = 630201, day = 16): Wave63TestState {
  const s = runWithClock({ rng: seed, sequence: 6302, remainder: 0 }, () =>
    createInitialGameState(
      'Verdant Outpost',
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
  ) as Wave63TestState;

  s.day = day;
  s.hour = 10;
  s.gameTime = day * SECONDS_PER_DAY;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: (day + 3) * SECONDS_PER_DAY };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');

  const names = ['Elena Vance', 'Marcus Hale', 'Sera Lin', 'Toby Reed'];
  while (s.pawns.length < 4 && s.pawns.length > 0) {
    const base = s.pawns[0];
    s.pawns.push({
      ...base,
      id: `w63-col-${s.pawns.length + 1}`,
      name: names[s.pawns.length] ?? `Settler ${s.pawns.length + 1}`,
      skills: { ...base.skills },
      roles: { ...base.roles },
      thoughts: [],
      memories: [],
    });
  }

  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.id = `w63-col-${i + 1}`;
    p.name = names[i] ?? p.name;
    p.dead = false;
    p.downed = false;
    p.isYouth = false;
    p.awayOnExpeditionId = undefined;
    p.hp = p.maxHp || 100;
    p.mood = 76;
    p.joy = 72;
    p.age = 27 + i * 3;
    p.skills.growing = i === 0 ? 12 : 7;
    p.skills.medical = i === 1 ? 11 : 6;
    p.skills.shooting = 11;
    p.skills.melee = 9;
    p.skills.intellectual = 10;
    p.skills.construction = 10;
    p.weapon = 'smg';
  }

  Object.assign(s.resources, {
    wood: 500,
    stone: 350,
    steel: 420,
    raw_food: 160,
    meal: 140,
    medicine: 28,
    silver: 1800,
    component: 20,
    chemfuel: 80,
  });

  return s;
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&ldquo;|&rdquo;/g, "'")
    .replace(/&middot;/g, '·')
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
        pos += 1;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
        pos += 1;
        continue;
      }
      if (ch === '{') {
        braceDepth += 1;
        pos += 1;
        continue;
      }
      if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        pos += 1;
        continue;
      }
      if (ch === '>' && braceDepth === 0) {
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

function seedRichAgriState(day = 16): AgriTamingCaravanState {
  let agri = createAgriTamingCaravanState({
    seed: 6302,
    day,
    baseOutdoorTempC: 21,
    stockpile: {
      food: 180,
      herbal_medicine: 26,
      devilstrand_cloth: 40,
      muffalo_wool: 55,
      milk: 30,
      thrumbofur: 12,
      silver: 1400,
      components: 16,
    },
    factionGoodwill: 14,
    colonistToxics: [
      { id: 'w63-col-1', name: 'Elena Vance', outdoorExposed: true, toxicBuildupPct: 48 },
      { id: 'w63-col-2', name: 'Marcus Hale', outdoorExposed: false, toxicBuildupPct: 12 },
    ],
    animals: [
      {
        id: 'an-husky',
        name: 'Nova',
        speciesId: 'husky',
        training: { obedience: 3, release_attack: 4, rescue: 5, haul: 6 },
        bondedColonistId: 'w63-col-1',
        bondedColonistName: 'Elena Vance',
      },
      {
        id: 'an-muff',
        name: 'Bluebell',
        speciesId: 'muffalo',
        training: { obedience: 3, release_attack: 1, rescue: 0, haul: 2 },
      },
      {
        id: 'an-horse',
        name: 'Comet',
        speciesId: 'horse',
        training: { obedience: 3, release_attack: 0, rescue: 0, haul: 0 },
      },
      {
        id: 'an-warg',
        name: 'Fang',
        speciesId: 'warg',
        training: { obedience: 3, release_attack: 4, rescue: 0, haul: 0 },
      },
      {
        id: 'an-thrumbo',
        name: 'Aurelia',
        speciesId: 'thrumbo',
        training: { obedience: 2, release_attack: 0, rescue: 0, haul: 0 },
      },
    ],
  });

  // Register all 4 soil fertility tiers
  agri = registerCropPlot(agri, {
    id: 'plot-stony',
    name: 'Ridge Patch',
    cropId: 'potato',
    soilType: 'stony_soil',
    totalTiles: 10,
    growthProgress: 0.62,
  }).state;
  agri = registerCropPlot(agri, {
    id: 'plot-normal',
    name: 'South Field',
    cropId: 'rice',
    soilType: 'normal_soil',
    totalTiles: 14,
    growthProgress: 0.54,
  }).state;
  agri = registerCropPlot(agri, {
    id: 'plot-rich',
    name: 'River Corn',
    cropId: 'corn',
    soilType: 'rich_soil',
    totalTiles: 18,
    growthProgress: 0.71,
  }).state;
  agri = registerCropPlot(agri, {
    id: 'plot-hydro',
    name: 'Vault Hydro',
    cropId: 'healroot',
    soilType: 'hydroponics_basin',
    totalTiles: 8,
    growthProgress: 0.8,
    roofed: true,
    powered: true,
    sunLampActive: true,
    indoorTempC: 21,
  }).state;

  // Trigger crop blight on River Corn
  agri = triggerCropBlight(agri, { plotId: 'plot-rich', initialBlightedPct: 32 }).state;

  // Set realistic wildness training decay on Warg & Thrumbo
  for (const a of agri.animals) {
    if (a.id === 'an-warg') a.trainingDecayProgress = 64;
    if (a.id === 'an-thrumbo') a.trainingDecayProgress = 72;
  }

  // Spawn all 6 RimWorld timed quest types
  const questSpecs: Array<{ id: string; type: WorldQuestType; title: string }> = [
    { id: 'q-stash', type: 'item_stash', title: 'Sunken Supply Cache' },
    { id: 'q-rescue', type: 'prisoner_rescue', title: 'Redrock Stockade' },
    { id: 'q-peace', type: 'peace_talks', title: 'Highpass Summit' },
    { id: 'q-bandit', type: 'bandit_camp', title: 'Ironjaw Outpost' },
    { id: 'q-vault', type: 'ancient_vault', title: 'Obsidian Vault' },
    { id: 'q-trade', type: 'trade_request', title: 'Riverbend Wool Order' },
  ];
  for (const q of questSpecs) {
    agri = spawnWorldQuest(agri, {
      id: q.id,
      questType: q.type,
      title: q.title,
      distanceTiles: 5,
      expiryDays: 12,
      requiredGoodId: q.type === 'trade_request' ? 'muffalo_wool' : undefined,
      requiredGoodQty: q.type === 'trade_request' ? 20 : undefined,
    }).state;
  }

  return agri;
}

export function runWave63UiAgriCaravansTests(): Wave63UiAgriCaravansTestReport {
  let assertions = 0;
  const check = (cond: boolean, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 63 UI Agri/Caravans assertion #${assertions} failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Sparse Legacy Save & Calm Baseline (Zero Mutation + SSR)
  // =========================================================================
  {
    const sparse = {
      colonyName: 'Legacy Camp',
      biome: 'temperate',
      season: 'spring',
      day: 3,
      hour: 9,
      gameTime: 3 * SECONDS_PER_DAY,
      pawns: [],
      tiles: [],
      resources: {
        wood: 50,
        stone: 20,
        steel: 20,
        raw_food: 10,
        meal: 8,
        medicine: 2,
        silver: 10,
      },
    } as unknown as Wave63TestState;

    const sparseBefore = JSON.stringify(sparse);
    const sparseWorldVm = buildWave63CaravanQuestsViewModel(sparse);
    const sparseCivicVm = buildWave63AgriAnimalsViewModel(sparse);
    const sparseAfter = JSON.stringify(sparse);

    check(sparseBefore === sparseAfter, 'Sparse legacy ViewModels perform ZERO mutation on GameState');
    check(
      !sparseWorldVm.persistedPresent &&
        !sparseWorldVm.hasActiveHazard &&
        sparseWorldVm.quests.length === 0 &&
        sparseWorldVm.caravans.length === 0,
      'Sparse legacy WorldModal ViewModel defaults cleanly to calm zero-quest / zero-caravan baseline'
    );
    check(
      !sparseCivicVm.persistedPresent &&
        sparseCivicVm.plots.length === 0 &&
        sparseCivicVm.animals.length === 0 &&
        sparseCivicVm.tameOptions.length === 5 &&
        sparseCivicVm.soilTiersLegend.length === 4,
      'Sparse legacy CivicDynastyTab ViewModel exposes all 4 soil tiers and all 5 species options safely'
    );

    // Calm Day 16 colony with live grow tiles & Hydroponics + Sun Lamp (no livingExpansion.rimworldAgri yet)
    const calm = makeWave63TestColony(630201, 16);
    for (let x = 10; x <= 13; x += 1) {
      const t = calm.tiles[10]?.[x];
      if (t) {
        t.terrain = 'rich_soil';
        t.zone = 'grow';
        t.structure = null;
      }
    }
    const hydroTile = calm.tiles[11]?.[10];
    if (hydroTile) {
      hydroTile.structure = {
        type: 'hydroponics_basin',
        hp: STRUCTURES.hydroponics_basin.maxHp,
        maxHp: STRUCTURES.hydroponics_basin.maxHp,
      };
    }
    const lampTile = calm.tiles[11]?.[11];
    if (lampTile) {
      lampTile.structure = {
        type: 'sun_lamp',
        hp: STRUCTURES.sun_lamp.maxHp,
        maxHp: STRUCTURES.sun_lamp.maxHp,
      };
    }
    markGridDirty(calm);

    const calmBefore = JSON.stringify(calm);
    const calmWorldVm = buildWave63CaravanQuestsViewModel(calm);
    const calmCivicVm = buildWave63AgriAnimalsViewModel(calm);
    const calmWorldHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: calm,
        initialTab: 'atlas',
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const calmCivicHtml = renderToStaticMarkup(React.createElement(CivicDynastyTab, { s: calm }));
    const calmAfter = JSON.stringify(calm);

    check(calmBefore === calmAfter, 'Calm ViewModel + SSR render of WorldModal & CivicDynastyTab perform ZERO mutation');
    check(
      calmCivicVm.plots.some((p) => p.soilType === 'rich_soil') &&
        calmCivicVm.plots.some((p) => p.soilType === 'hydroponics_basin' && p.indoorWeatherImmune),
      'Calm CivicDynastyTab derives read-only live Rich Soil and powered Hydroponics Basin plots from map tiles'
    );
    check(
      !calmWorldVm.hasActiveHazard && calmWorldVm.effectiveOutdoorLightPct === 100,
      'Calm WorldModal ViewModel reports clear skies and 100% outdoor sunlight'
    );

    const calmWorldText = stripTags(calmWorldHtml);
    const calmCivicText = stripTags(calmCivicHtml);

    check(
      calmWorldHtml.includes('data-testid="wave63-caravans-quests-panel"') &&
        calmWorldText.includes('Pack-Animal Caravans & Timed Frontier Quests') &&
        calmWorldText.includes('Clear Frontier Skies'),
      'Calm WorldModal SSR renders Wave 63 Caravan & Quests deck with clear skies strip'
    );
    check(
      calmCivicHtml.includes('data-testid="wave63-agri-animals-panel"') &&
        calmCivicText.includes('Soil Fertility, Crop Blight & Animal Training') &&
        calmCivicText.includes('Stony Soil 70%') &&
        calmCivicText.includes('Normal Soil 100%') &&
        calmCivicText.includes('Rich Soil 140%') &&
        calmCivicText.includes('Hydroponics Basin 280%'),
      'Calm CivicDynastyTab SSR renders Wave 63 Soil Fertility & Animal Training deck with all 4 soil tiers'
    );
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(calmWorldText) && !FORBIDDEN_RAW_SNAKE_IDS.test(calmWorldText),
      'Calm WorldModal SSR text is 100% plain English with ZERO raw snake_case IDs'
    );
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(calmCivicText) && !FORBIDDEN_RAW_SNAKE_IDS.test(calmCivicText),
      'Calm CivicDynastyTab SSR text is 100% plain English with ZERO raw snake_case IDs'
    );
  }

  // =========================================================================
  // 2. Defensive Shared Wire Format Decoding (Parsed Object, JSON String,
  //    { p } Wrapper, Direct Full Object, ld/hd Metadata)
  // =========================================================================
  {
    const baseAgri = seedRichAgriState(16);
    const serialized = serializeAgriTamingForSave(baseAgri);
    const parsedObj = { ...(JSON.parse(serialized) as Record<string, unknown>), ld: 16, hd: 14 };

    const formats: Array<{ label: string; payload: unknown }> = [
      { label: 'parsed compact object with ld/hd', payload: parsedObj },
      { label: 'raw JSON string', payload: serialized },
      { label: '{ p: string } wrapper', payload: { v: 1, d: 16, ld: 16, hd: 14, p: serialized } },
      { label: '{ p: object } wrapper', payload: { v: 1, d: 16, p: parsedObj } },
      { label: 'direct full AgriTamingCaravanState', payload: baseAgri },
    ];

    for (const fmt of formats) {
      const st = makeWave63TestColony(630202, 16);
      st.livingExpansion = { rimworldAgri: fmt.payload };
      const before = JSON.stringify(st);
      const wVm = buildWave63CaravanQuestsViewModel(st);
      const cVm = buildWave63AgriAnimalsViewModel(st);
      const after = JSON.stringify(st);

      check(before === after, `Format [${fmt.label}] read causes ZERO mutation`);
      check(
        wVm.persistedPresent && wVm.quests.length === 6 && wVm.availablePackAnimals.length === 5,
        `WorldModal decodes format [${fmt.label}] with all 6 quests and 5 animals`
      );
      check(
        cVm.persistedPresent && cVm.plots.length === 4 && cVm.blightedPlotCount === 1 && cVm.animals.length === 5,
        `CivicDynastyTab decodes format [${fmt.label}] with 4 plots, 1 blighted plot, and 5 animals`
      );
    }
  }

  // =========================================================================
  // 3. Prolonged Climate Hazards Banner (All 4 Hazards + Toxic Fallout Shelter)
  // =========================================================================
  {
    // Verify all 4 prolonged climate hazards individually & Toxic Fallout + Volcanic Winter combo
    for (const hzId of CLIMATE_HAZARD_IDS) {
      const st = makeWave63TestColony(630203, 18);
      let agri = seedRichAgriState(18);
      agri = triggerClimateHazard(agri, { hazardId: hzId, durationDays: 6 }).state;
      st.livingExpansion = { rimworldAgri: JSON.parse(serializeAgriTamingForSave(agri)) };

      const wVm = buildWave63CaravanQuestsViewModel(st);
      const spec = CLIMATE_HAZARD_CATALOG[hzId];
      check(
        wVm.hasActiveHazard &&
          wVm.activeHazards.length === 1 &&
          wVm.activeHazards[0].label === spec.label &&
          wVm.activeHazards[0].hydroponicsGuidance.includes('Hydroponics Basin'),
        `WorldModal ViewModel exposes prolonged climate hazard ${spec.label} with Hydroponics shelter guidance`
      );
    }

    // Toxic Fallout + Volcanic Winter combined SSR check
    const falloutState = makeWave63TestColony(630204, 18);
    let falloutAgri = seedRichAgriState(18);
    falloutAgri = triggerClimateHazard(falloutAgri, { hazardId: 'toxic_fallout', durationDays: 7 }).state;
    falloutAgri = triggerClimateHazard(falloutAgri, { hazardId: 'volcanic_winter', durationDays: 11 }).state;
    falloutState.livingExpansion = {
      rimworldAgri: JSON.parse(serializeAgriTamingForSave(falloutAgri)),
    };

    const falloutBefore = JSON.stringify(falloutState);
    const falloutWorldVm = buildWave63CaravanQuestsViewModel(falloutState);
    const falloutCivicVm = buildWave63AgriAnimalsViewModel(falloutState);
    const falloutWorldHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: falloutState,
        initialTab: 'atlas',
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const falloutCivicHtml = renderToStaticMarkup(
      React.createElement(CivicDynastyTab, { s: falloutState })
    );
    const falloutAfter = JSON.stringify(falloutState);

    check(falloutBefore === falloutAfter, 'Toxic Fallout + Volcanic Winter SSR causes ZERO mutation');
    check(
      falloutWorldVm.toxicFalloutActive &&
        falloutWorldVm.highestColonistToxicPct === 48 &&
        falloutWorldVm.effectiveOutdoorLightPct === 55 &&
        falloutWorldVm.effectiveOutdoorTempC === 9 &&
        falloutWorldVm.hydroponicsProtectedCount === 1,
      'Toxic Fallout + Volcanic Winter ViewModel computes exact temp (9 C), light (55%), toxic buildup (48%) & indoor Hydroponics count'
    );
    check(
      falloutCivicVm.plots.some((p) => p.soilType === 'rich_soil' && Boolean(p.climateThreatLabel?.includes('Toxic Fallout'))) &&
        falloutCivicVm.plots.some((p) => p.soilType === 'hydroponics_basin' && p.indoorWeatherImmune && !p.climateThreatLabel),
      'CivicDynastyTab distinguishes exposed Toxic Fallout outdoor crops from weather-immune Hydroponics Basin'
    );

    const falloutWorldText = stripTags(falloutWorldHtml);
    const falloutCivicText = stripTags(falloutCivicHtml);
    check(
      falloutWorldHtml.includes('data-testid="wave63-climate-hazard-banner"') &&
        falloutWorldHtml.includes('data-testid="wave63-hazard-toxic_fallout"') &&
        falloutWorldHtml.includes('data-testid="wave63-hazard-volcanic_winter"') &&
        falloutWorldText.includes('Toxic Fallout') &&
        falloutWorldText.includes('Volcanic Winter') &&
        falloutWorldText.includes('Hydroponics Basins') &&
        falloutWorldText.includes('+18%/day outdoor toxic buildup') &&
        falloutWorldText.includes('55% Sun'),
      'WorldModal SSR renders Toxic Fallout & Volcanic Winter banners with toxic buildup, light penalty & Hydroponics guidance'
    );
    check(
      falloutCivicHtml.includes('data-testid="wave63-crops-hazard-notice"') &&
        falloutCivicText.includes('Toxic Fallout') &&
        falloutCivicText.includes('Indoor Powered Sun Lamp Active'),
      'CivicDynastyTab SSR renders active Toxic Fallout warning and indoor Sun Lamp immunity'
    );
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(falloutWorldText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(falloutWorldText) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(falloutCivicText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(falloutCivicText),
      'Toxic Fallout SSR outputs are 100% plain English with ZERO raw snake_case IDs'
    );
  }

  // =========================================================================
  // 4. Soil Fertility, Crop Blight & Atomic executeWave63QuarantineBlight
  //    (Strictly ZERO Free Harvest + <= 900 B Compact Wire)
  // =========================================================================
  {
    const st = makeWave63TestColony(630205, 17);
    const agri = seedRichAgriState(17);
    st.livingExpansion = {
      rimworldAgri: { ...(JSON.parse(serializeAgriTamingForSave(agri)) as Record<string, unknown>), ld: 17, hd: 12 },
    };

    const vmBefore = buildWave63AgriAnimalsViewModel(st);
    check(vmBefore.blightedPlotCount === 1, 'Blighted River Corn plot detected cleanly');
    const richPlot = vmBefore.plots.find((p) => p.id === 'plot-rich')!;
    const stonyPlot = vmBefore.plots.find((p) => p.id === 'plot-stony')!;
    const normalPlot = vmBefore.plots.find((p) => p.id === 'plot-normal')!;
    const hydroPlot = vmBefore.plots.find((p) => p.id === 'plot-hydro')!;
    check(
      stonyPlot.soilBadgeLabel === 'Stony Soil 70%' &&
        normalPlot.soilBadgeLabel === 'Normal Soil 100%' &&
        richPlot.soilBadgeLabel === 'Rich Soil 140%' &&
        hydroPlot.soilBadgeLabel === 'Hydroponics Basin 280%',
      'All 4 soil fertility tiers display exact authentic percentages (70%, 100%, 140%, 280%)'
    );
    check(
      richPlot.isBlighted &&
        richPlot.canQuarantine &&
        Boolean(richPlot.blightSpreadWarning?.includes('+18%/day')),
      'Blighted plot exposes +18%/day spread warning and enabled Quarantine Blight CTA'
    );

    const blightHtml = renderToStaticMarkup(React.createElement(CivicDynastyTab, { s: st }));
    const blightText = stripTags(blightHtml);
    check(
      blightHtml.includes('data-testid="wave63-blight-urgent-pill"') &&
        blightHtml.includes('data-testid="wave63-quarantine-blight-plot-rich"') &&
        blightText.includes('Quarantine Blight') &&
        blightText.includes('+18%/day'),
      'CivicDynastyTab SSR renders urgent red Quarantine Blight button and +18%/day spread warning'
    );
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(blightText) && !FORBIDDEN_RAW_SNAKE_IDS.test(blightText),
      'Blighted CivicDynastyTab SSR is 100% plain English with ZERO raw snake_case IDs'
    );

    // Reject quarantine on healthy plot -> zero mutation
    const healthySnap = JSON.stringify(st);
    const badQ = executeWave63QuarantineBlight(st, 'plot-normal');
    check(!badQ.ok && badQ.tilesDestroyed === 0 && JSON.stringify(st) === healthySnap, 'Quarantine on healthy plot rejects cleanly with ZERO mutation');

    // Execute real quarantine on blighted plot -> ZERO free harvest!
    const resSnap = { ...st.resources };
    const qRes = executeWave63QuarantineBlight(st, 'plot-rich');
    check(
      qRes.ok &&
        qRes.blightedPctCleared === 32 &&
        qRes.tilesDestroyed > 0 &&
        qRes.remainingIntactRatio < 1 &&
        qRes.freeHarvestYield === 0,
      'executeWave63QuarantineBlight clears blight by destroying infected tiles with ZERO free harvest'
    );
    check(
      st.resources.raw_food === resSnap.raw_food &&
        st.resources.meal === resSnap.meal &&
        st.resources.medicine === resSnap.medicine &&
        st.resources.silver === resSnap.silver,
      'Quarantine Blight adds strictly ZERO free resources to colony stockpiles'
    );
    check(
      qRes.persistedBytes > 0 &&
        qRes.persistedBytes <= WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES &&
        utf8Bytes(JSON.stringify(st.livingExpansion.rimworldAgri)) <= WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES,
      `Quarantine persists compact rimworldAgri strictly <= 900 B (got ${qRes.persistedBytes} B)`
    );
    const persistedAfterQ = st.livingExpansion.rimworldAgri as Record<string, unknown>;
    check(
      persistedAfterQ.ld === 17 && persistedAfterQ.hd === 12,
      'Quarantine compact persistence preserves ld/hd cadence metadata'
    );
    const vmAfterQ = buildWave63AgriAnimalsViewModel(st);
    check(vmAfterQ.blightedPlotCount === 0, 'After Quarantine Blight, blightedPlotCount drops to 0');
  }

  // =========================================================================
  // 5. Frontier Animal Taming, 4-Tier Training, Wildness Decay, Bonding (+5)
  //    & Bonded Grief (-8) + Atomic Paid Rollbacks
  // =========================================================================
  {
    const st = makeWave63TestColony(630206, 18);
    // Start with empty agri state
    st.livingExpansion = {
      rimworldAgri: {
        ...(JSON.parse(serializeAgriTamingForSave(createAgriTamingCaravanState({ seed: 6306, day: 18 }))) as Record<string, unknown>),
        ld: 18,
        hd: 15,
      },
    };

    // 5a. Shortfall rollback on Tame
    st.resources.raw_food = 2;
    const beforeTameShortfall = JSON.stringify(st);
    const shortTame = executeWave63TameAnimal(st, 'husky');
    check(
      !shortTame.ok &&
        shortTame.rawFoodSpent === 0 &&
        st.resources.raw_food === 2 &&
        JSON.stringify(st) === beforeTameShortfall,
      'executeWave63TameAnimal atomically rolls back on raw_food shortfall with ZERO mutation'
    );

    // 5b. Low Handling skill rollback on Thrumbo (requires Handling 10)
    st.resources.raw_food = 120;
    for (const p of st.pawns) {
      p.skills.growing = 2;
      p.skills.medical = 2;
    }
    const beforeSkillReject = JSON.stringify(st);
    const lowSkillTame = executeWave63TameAnimal(st, 'thrumbo');
    check(
      !lowSkillTame.ok &&
        lowSkillTame.rawFoodSpent === 0 &&
        st.resources.raw_food === 120 &&
        JSON.stringify(st) === beforeSkillReject,
      'executeWave63TameAnimal atomically rolls back when handler skill is below species requirement'
    );

    // 5c. Paid Tame success across species (deducts exact real raw_food!)
    st.pawns[0].skills.growing = 14;
    const foodBeforeMuffalo = st.resources.raw_food;
    const muffRes = executeWave63TameAnimal(st, 'muffalo', {
      name: 'Cloudhorn',
      inspiredTaming: true,
    });
    check(
      muffRes.ok &&
        muffRes.tamed &&
        Boolean(muffRes.animalId) &&
        muffRes.rawFoodSpent === ANIMAL_SPECIES_CATALOG.muffalo.tameFoodCost &&
        st.resources.raw_food === foodBeforeMuffalo - ANIMAL_SPECIES_CATALOG.muffalo.tameFoodCost &&
        muffRes.persistedBytes <= WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES,
      `executeWave63TameAnimal deducts exact ${ANIMAL_SPECIES_CATALOG.muffalo.tameFoodCost} raw_food and persists <= 900 B`
    );

    const muffId = muffRes.animalId!;
    const persistedAfterTame = st.livingExpansion.rimworldAgri as Record<string, unknown>;
    check(
      persistedAfterTame.ld === 18 && persistedAfterTame.hd === 15,
      'Tame compact persistence preserves ld/hd cadence metadata'
    );

    // 5d. Training prerequisite rollback (cannot train Release Attack / Rescue / Haul before mastering Obedience!)
    for (const lockedSkill of ['release_attack', 'rescue', 'haul'] as const) {
      const snapLocked = JSON.stringify(st);
      const lockedRes = executeWave63TrainAnimal(st, muffId, lockedSkill, { inspiredTaming: true });
      check(
        !lockedRes.ok &&
          lockedRes.rawFoodSpent === 0 &&
          JSON.stringify(st) === snapLocked,
        `executeWave63TrainAnimal rejects ${lockedSkill} before Obedience mastery with ZERO mutation`
      );
    }

    // 5e. Training raw_food shortfall rollback
    const savedFood = st.resources.raw_food;
    st.resources.raw_food = 1;
    const snapFoodShort = JSON.stringify(st);
    const shortTrain = executeWave63TrainAnimal(st, muffId, 'obedience', { inspiredTaming: true });
    check(
      !shortTrain.ok &&
        shortTrain.rawFoodSpent === 0 &&
        st.resources.raw_food === 1 &&
        JSON.stringify(st) === snapFoodShort,
      'executeWave63TrainAnimal atomically rolls back on raw_food shortfall'
    );
    st.resources.raw_food = savedFood;

    // 5f. Paid 4-tier training progression: master Obedience (3 steps) then train Haul
    for (let step = 1; step <= 3; step += 1) {
      const preFood = st.resources.raw_food;
      const tr = executeWave63TrainAnimal(st, muffId, 'obedience', { inspiredTaming: true });
      check(
        tr.ok &&
          tr.trained &&
          tr.levelAfter === step &&
          tr.rawFoodSpent === ANIMAL_SPECIES_CATALOG.muffalo.trainFoodCost &&
          st.resources.raw_food === preFood - ANIMAL_SPECIES_CATALOG.muffalo.trainFoodCost &&
          tr.persistedBytes <= WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES,
        `Obedience step ${step}/3 deducts real raw_food and persists <= 900 B`
      );
    }
    const haulPreFood = st.resources.raw_food;
    const haulTr = executeWave63TrainAnimal(st, muffId, 'haul', { inspiredTaming: true });
    check(
      haulTr.ok &&
        haulTr.trained &&
        haulTr.levelAfter === 1 &&
        haulTr.rawFoodSpent === ANIMAL_SPECIES_CATALOG.muffalo.trainFoodCost &&
        st.resources.raw_food === haulPreFood - ANIMAL_SPECIES_CATALOG.muffalo.trainFoodCost,
      'After Obedience mastery, paid Haul training advances cleanly and deducts real raw_food'
    );

    // 5g. Full 5-species + 4-tier badges + Bonded (+5 Mood) + Grief (-8 Mood) SSR render
    const herdState = makeWave63TestColony(630207, 19);
    let herdAgri = seedRichAgriState(19);
    // Add an extra bonded dog and lose it so we test BOTH Bonded (+5 Mood) and Grief (-8 Mood) together!
    herdAgri.animals.push({
      id: 'an-lost',
      name: 'Shadow',
      speciesId: 'husky',
      training: { obedience: 3, release_attack: 0, rescue: 0, haul: 0 },
      trainingDecayProgress: 0,
      lastTrainedDay: 19,
      bondAffinity: 100,
      bondedColonistId: 'w63-col-2',
      bondedColonistName: 'Marcus Hale',
      toxicBuildupPct: 0,
      outdoorExposed: true,
      healthPct: 100,
      onCaravanId: null,
    });
    herdAgri = recordAnimalLoss(herdAgri, { animalId: 'an-lost', cause: 'raider crossfire' }).state;
    herdState.livingExpansion = { rimworldAgri: JSON.parse(serializeAgriTamingForSave(herdAgri)) };

    const herdBefore = JSON.stringify(herdState);
    const herdVm = buildWave63AgriAnimalsViewModel(herdState);
    const herdHtml = renderToStaticMarkup(React.createElement(CivicDynastyTab, { s: herdState }));
    const herdAfter = JSON.stringify(herdState);
    const herdText = stripTags(herdHtml);

    check(herdBefore === herdAfter, 'Full 5-species / bonded / grief CivicDynastyTab SSR performs ZERO mutation');
    check(
      herdVm.animalCount === 5 && herdVm.bondedCount === 1 && herdVm.griefs.length === 1,
      'ViewModel exposes all 5 species, 1 bonded companion, and 1 active bonded grief'
    );
    for (const spId of ANIMAL_SPECIES_IDS) {
      check(
        herdText.includes(ANIMAL_SPECIES_CATALOG[spId].label),
        `CivicDynastyTab SSR displays frontier species ${ANIMAL_SPECIES_CATALOG[spId].label}`
      );
    }
    for (const sk of ANIMAL_TRAINING_SKILLS) {
      check(
        herdText.includes(ANIMAL_TRAINING_CATALOG[sk].label),
        `CivicDynastyTab SSR displays 4-tier training badge ${ANIMAL_TRAINING_CATALOG[sk].label}`
      );
    }
    check(
      herdHtml.includes('data-testid="wave63-bond-tag-an-husky"') &&
        herdHtml.includes('data-testid="wave63-bonded-grief-section"') &&
        herdText.includes('Bonded to Elena Vance (+5 Mood)') &&
        herdText.includes('Grief (-8 Mood') &&
        herdText.includes('Training Decay 64/100') &&
        herdText.includes('Wildness 80%'),
      'CivicDynastyTab SSR renders Bonded (+5 Mood), Grief (-8 Mood), and Wildness Decay indicators cleanly'
    );
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(herdText) && !FORBIDDEN_RAW_SNAKE_IDS.test(herdText),
      'Trained/Bonded/Grief CivicDynastyTab SSR is 100% plain English with ZERO raw snake_case IDs'
    );
  }

  // =========================================================================
  // 6. All 6 Timed World Quests, Active Pack-Animal Caravans, Atomic Paid
  //    Dispatch & Quest Resolution (SSR + Real Carry Weight kg + <= 900 B)
  // =========================================================================
  {
    const worldState = makeWave63TestColony(630208, 18);
    const richAgri = seedRichAgriState(18);
    worldState.livingExpansion = {
      rimworldAgri: {
        ...(JSON.parse(serializeAgriTamingForSave(richAgri)) as Record<string, unknown>),
        ld: 18,
        hd: 13,
      },
    };

    const wBefore = JSON.stringify(worldState);
    const wVm = buildWave63CaravanQuestsViewModel(worldState);
    const wHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: worldState,
        initialTab: 'atlas',
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const wAfter = JSON.stringify(worldState);
    const wText = stripTags(wHtml);

    check(wBefore === wAfter, 'All-6-quests WorldModal ViewModel + SSR perform ZERO mutation');
    check(wVm.openQuestCount === 6 && wVm.quests.length === 6, 'WorldModal ViewModel exposes all 6 open timed quests');
    for (const qType of WORLD_QUEST_TYPES) {
      const lbl = WORLD_QUEST_CATALOG[qType].label;
      check(
        wVm.quests.some((q) => q.questType === qType && q.typeLabel === lbl) && wText.includes(lbl),
        `WorldModal SSR renders timed world quest type ${lbl}`
      );
    }
    check(
      wText.includes('Dispatch Pack Caravan') &&
        wText.includes('Sunken Supply Cache') &&
        wText.includes('Redrock Stockade') &&
        wText.includes('Highpass Summit') &&
        wText.includes('Ironjaw Outpost') &&
        wText.includes('Obsidian Vault') &&
        wText.includes('Riverbend Wool Order'),
      'WorldModal SSR renders all 6 timed quest cards and Dispatch Pack Caravan CTAs'
    );
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(wText) && !FORBIDDEN_RAW_SNAKE_IDS.test(wText),
      'All-6-quests WorldModal SSR is 100% plain English with ZERO raw snake_case IDs'
    );

    // 6a. Atomic rollback on Meal shortfall
    const savedMeals = worldState.resources.meal;
    const savedSilver = worldState.resources.silver;
    worldState.resources.meal = 2;
    const snapMealShort = JSON.stringify(worldState);
    const mealShortRes = executeWave63DispatchCaravan(worldState, { questId: 'q-stash' });
    check(
      !mealShortRes.ok &&
        mealShortRes.code === 'insufficient_resources' &&
        mealShortRes.mealsSpent === 0 &&
        mealShortRes.silverSpent === 0 &&
        JSON.stringify(worldState) === snapMealShort,
      'executeWave63DispatchCaravan atomically rolls back on Meal shortfall with ZERO mutation'
    );
    worldState.resources.meal = savedMeals;

    // 6b. Atomic rollback on Silver shortfall
    worldState.resources.silver = 5;
    const snapSilverShort = JSON.stringify(worldState);
    const silverShortRes = executeWave63DispatchCaravan(worldState, { questId: 'q-stash' });
    check(
      !silverShortRes.ok &&
        silverShortRes.code === 'insufficient_resources' &&
        silverShortRes.mealsSpent === 0 &&
        silverShortRes.silverSpent === 0 &&
        JSON.stringify(worldState) === snapSilverShort,
      'executeWave63DispatchCaravan atomically rolls back on Silver shortfall with ZERO mutation'
    );
    worldState.resources.silver = savedSilver;

    // 6c. Atomic rollback on real Carry Weight kg overflow
    const snapOverweight = JSON.stringify(worldState);
    const overRes = executeWave63DispatchCaravan(worldState, {
      questId: 'q-stash',
      colonistCount: 1,
      animalIds: [],
      mealsPacked: 8,
      extraCargoKg: 500,
    });
    check(
      !overRes.ok &&
        overRes.code === 'over_capacity' &&
        overRes.totalCargoKg > overRes.maxCarryCapacityKg &&
        overRes.mealsSpent === 0 &&
        overRes.silverSpent === 0 &&
        JSON.stringify(worldState) === snapOverweight,
      'executeWave63DispatchCaravan enforces real carry weight kg and atomically rolls back on overload'
    );

    // 6d. Successful paid Pack-Animal Caravan dispatch (Muffalo + Horse)
    const preMeal = worldState.resources.meal;
    const preSilver = worldState.resources.silver;
    const dispatchRes = executeWave63DispatchCaravan(worldState, {
      questId: 'q-stash',
      colonistCount: 2,
      animalIds: ['an-muff', 'an-horse'],
    });
    check(
      dispatchRes.ok &&
        dispatchRes.code === 'ok' &&
        dispatchRes.mealsSpent > 0 &&
        dispatchRes.silverSpent === WAVE63_CARAVAN_SILVER_FEE &&
        worldState.resources.meal === preMeal - dispatchRes.mealsSpent &&
        worldState.resources.silver === preSilver - dispatchRes.silverSpent &&
        dispatchRes.totalCargoKg > 0 &&
        dispatchRes.totalCargoKg <= dispatchRes.maxCarryCapacityKg &&
        dispatchRes.persistedBytes > 0 &&
        dispatchRes.persistedBytes <= WAVE63_AGRI_MAX_PERSIST_BYTES,
      `executeWave63DispatchCaravan deducts real Meals (${dispatchRes.mealsSpent}) & Silver (${dispatchRes.silverSpent}), enforces kg cap (${dispatchRes.totalCargoKg}/${dispatchRes.maxCarryCapacityKg} kg), and persists <= 900 B (${dispatchRes.persistedBytes} B)`
    );

    const persistedAfterDispatch = worldState.livingExpansion.rimworldAgri as Record<string, unknown>;
    check(
      persistedAfterDispatch.ld === 18 &&
        persistedAfterDispatch.hd === 13 &&
        utf8Bytes(JSON.stringify(persistedAfterDispatch)) <= WAVE63_AGRI_MAX_PERSIST_BYTES,
      'Dispatched caravan compact persistence preserves ld/hd and stays <= 900 B UTF-8'
    );

    // Verify Active Pack-Animal Caravans strip in SSR
    const activeCvVm = buildWave63CaravanQuestsViewModel(worldState);
    check(
      activeCvVm.activeCaravanCount === 1 &&
        activeCvVm.caravans[0].packAnimalSummary.includes('Muffalo') &&
        activeCvVm.caravans[0].packAnimalSummary.includes('Horse') &&
        activeCvVm.caravans[0].carryCapacityKg === 229 &&
        activeCvVm.caravans[0].returnEtaDays >= 2,
      'Active caravan ViewModel computes real Muffalo+Horse capacity (229 kg), trail meals & return ETA'
    );

    const activeCvHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: worldState,
        initialTab: 'atlas',
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const activeCvText = stripTags(activeCvHtml);
    check(
      activeCvHtml.includes('data-testid="wave63-active-caravans-section"') &&
        activeCvText.includes('1 Muffalo, 1 Horse') &&
        activeCvText.includes('/ 229 kg') &&
        activeCvText.includes('Return ETA'),
      'WorldModal SSR renders Active Pack-Animal Caravans strip with Muffalo/Horse, kg load vs cap, meals & Return ETA'
    );
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(activeCvText) && !FORBIDDEN_RAW_SNAKE_IDS.test(activeCvText),
      'Active caravan WorldModal SSR is 100% plain English with ZERO raw snake_case IDs'
    );

    // 6e. Resolve quest BEFORE arrival -> fails cleanly with ZERO mutation
    const snapBeforeArrival = JSON.stringify(worldState);
    const earlyResolve = executeWave63ResolveQuest(worldState, 'q-stash');
    check(
      !earlyResolve.ok && JSON.stringify(worldState) === snapBeforeArrival,
      'executeWave63ResolveQuest rejects quest resolution while caravan is still en route (ZERO mutation)'
    );

    // Advance caravan to at_site via pure daily step, then resolve!
    let steppedAgri = deserializeAgriTamingFromSave(worldState.livingExpansion.rimworldAgri);
    for (let d = 0; d < 4; d += 1) {
      steppedAgri = stepAgriTamingCaravanDaily(steppedAgri, {
        days: 1,
        allowSpontaneousBlight: false,
        allowSpontaneousHazards: false,
      }).state;
      const cv = steppedAgri.caravans.find((c) => c.questId === 'q-stash');
      if (cv?.status === 'at_site') break;
    }
    const arrivedCv = steppedAgri.caravans.find((c) => c.questId === 'q-stash');
    check(arrivedCv?.status === 'at_site', 'Dispatched pack caravan marches to at_site deterministically');

    worldState.livingExpansion.rimworldAgri = {
      ...(JSON.parse(serializeAgriTamingForSave(steppedAgri)) as Record<string, unknown>),
      ld: 20,
      hd: 13,
    };

    const atSiteHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: worldState,
        initialTab: 'atlas',
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const atSiteText = stripTags(atSiteHtml);
    check(
      atSiteHtml.includes('data-testid="wave63-caravan-resolve-q-stash"') &&
        atSiteHtml.includes('data-testid="wave63-resolve-quest-q-stash"') &&
        atSiteText.includes('Resolve Quest'),
      'At-site caravan exposes 1-tap Resolve Quest button in WorldModal SSR'
    );

    const silverBeforeResolve = worldState.resources.silver;
    const resolveRes = executeWave63ResolveQuest(worldState, 'q-stash');
    check(
      resolveRes.ok &&
        resolveRes.questId === 'q-stash' &&
        resolveRes.persistedBytes > 0 &&
        resolveRes.persistedBytes <= WAVE63_AGRI_MAX_PERSIST_BYTES,
      `executeWave63ResolveQuest settles at-site quest and persists <= 900 B (${resolveRes.persistedBytes} B)`
    );
    check(
      worldState.resources.silver === silverBeforeResolve,
      'Quest resolution loads loot onto returning caravan (zero free teleportation directly into colony treasury)'
    );
    const postResolveVm = buildWave63CaravanQuestsViewModel(worldState);
    check(
      postResolveVm.caravans.some((c) => c.questId === 'q-stash' && c.status === 'returning'),
      'After resolving quest, pack caravan transitions to Returning Home status'
    );
  }

  // =========================================================================
  // 7. Static Architecture, Mobile Polish (>= 44px, flex-col sm:flex-row,
  //    disabled:text-slate-400), Zero RNG & Zero Runtime Bridge Audit
  // =========================================================================
  {
    const worldModalPath = path.resolve(process.cwd(), 'src/components/WorldModal.tsx');
    const civicTabPath = path.resolve(process.cwd(), 'src/components/CivicDynastyTab.tsx');
    const selfTestPath = path.resolve(process.cwd(), 'tests/wave63UiAgriCaravans.test.ts');

    const worldSrc = fs.readFileSync(worldModalPath, 'utf8');
    const civicSrc = fs.readFileSync(civicTabPath, 'utf8');
    const selfSrc = fs.readFileSync(selfTestPath, 'utf8');

    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenRng = ['Math', '.random('].join('');
    const forbiddenFileUrl = ['fileURL', 'ToPath'].join('');

    // Zero runtime bridge references & pure rimworldAgriTamingCaravans imports
    check(
      worldSrc.includes("from '../game/systems/rimworldAgriTamingCaravans'") &&
        !worldSrc.includes(forbiddenBridge),
      'WorldModal.tsx imports pure helpers from rimworldAgriTamingCaravans.ts with 0 runtime bridge references'
    );
    check(
      civicSrc.includes("from '../game/systems/rimworldAgriTamingCaravans'") &&
        !civicSrc.includes(forbiddenBridge),
      'CivicDynastyTab.tsx imports pure helpers from rimworldAgriTamingCaravans.ts with 0 runtime bridge references'
    );
    check(
      !selfSrc.includes(forbiddenFileUrl),
      'tests/wave63UiAgriCaravans.test.ts uses path.resolve(process.cwd()) with 0 legacy URL helpers'
    );

    // WorldModal Wave 63 logic & JSX audit
    const wLogicStart = worldSrc.indexOf('Wave 63 Track 2: Mobile Pack-Animal Caravans');
    const wLogicEnd = worldSrc.indexOf('export const WorldModal', wLogicStart);
    const wPanelStart = worldSrc.indexOf('data-testid="wave63-caravans-quests-panel"');
    const wPanelEnd = worldSrc.indexOf('TAB 1: SECTOR MAP', wPanelStart);
    check(
      wLogicStart > 0 && wLogicEnd > wLogicStart && wPanelStart > 0 && wPanelEnd > wPanelStart,
      'Located Wave 63 logic and JSX sections cleanly in WorldModal.tsx'
    );
    const wLogic = worldSrc.slice(wLogicStart, wLogicEnd);
    const wPanel = worldSrc.slice(wPanelStart, wPanelEnd);
    check(
      !wLogic.includes(forbiddenRng) && !wPanel.includes(forbiddenRng),
      'WorldModal.tsx Wave 63 logic and JSX contain ZERO non-seeded RNG calls'
    );
    check(
      wPanel.includes('flex-col sm:flex-row') &&
        wPanel.includes('min-w-0') &&
        wPanel.includes('break-words') &&
        wPanel.includes('grid-cols-1'),
      'wave63-caravans-quests-panel enforces flex-col sm:flex-row, min-w-0, break-words & grid-cols-1'
    );
    const wButtons = extractJsxButtonOpenTags(wPanel);
    check(wButtons.length >= 5, `Audited all ${wButtons.length} interactive buttons in wave63-caravans-quests-panel`);
    for (let i = 0; i < wButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(wButtons[i]),
        `wave63-caravans-quests-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        wButtons[i].includes('disabled:text-slate-400') &&
          wButtons[i].includes('disabled:bg-slate-800/80') &&
          wButtons[i].includes('disabled:border-slate-700/80'),
        `wave63-caravans-quests-panel button #${i + 1} enforces accessible disabled contrast`
      );
    }

    // CivicDynastyTab Wave 63 logic & JSX audit
    const cLogicStart = civicSrc.indexOf('Wave 63 Track 2: Soil Fertility, Crop Blight');
    const cLogicEnd = civicSrc.indexOf('type DynastySubFilter =', cLogicStart);
    const cPanelStart = civicSrc.indexOf('data-testid="wave63-agri-animals-panel"');
    const cPanelEnd = civicSrc.indexOf('data-testid="wave43-dynasty-innov-panel"', cPanelStart);
    check(
      cLogicStart > 0 && cLogicEnd > cLogicStart && cPanelStart > 0 && cPanelEnd > cPanelStart,
      'Located Wave 63 logic and JSX sections cleanly in CivicDynastyTab.tsx'
    );
    const cLogic = civicSrc.slice(cLogicStart, cLogicEnd);
    const cPanel = civicSrc.slice(cPanelStart, cPanelEnd);
    check(
      !cLogic.includes(forbiddenRng) && !cPanel.includes(forbiddenRng),
      'CivicDynastyTab.tsx Wave 63 logic and JSX contain ZERO non-seeded RNG calls'
    );
    check(
      cPanel.includes('flex-col sm:flex-row') &&
        cPanel.includes('min-w-0') &&
        cPanel.includes('break-words') &&
        cPanel.includes('grid-cols-1'),
      'wave63-agri-animals-panel enforces flex-col sm:flex-row, min-w-0, break-words & grid-cols-1'
    );
    const cButtons = extractJsxButtonOpenTags(cPanel);
    check(cButtons.length >= 5, `Audited all ${cButtons.length} interactive buttons in wave63-agri-animals-panel`);
    for (let i = 0; i < cButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(cButtons[i]),
        `wave63-agri-animals-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        cButtons[i].includes('disabled:text-slate-400'),
        `wave63-agri-animals-panel button #${i + 1} enforces accessible disabled:text-slate-400`
      );
    }

    // 100% English audit on both files (comments stripped)
    const cleanWorld = worldSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const cleanCivic = civicSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(cleanWorld), 'WorldModal.tsx remains 100% English');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(cleanCivic), 'CivicDynastyTab.tsx remains 100% English');
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 63 Track 2 Mobile Pack-Animal Caravans / 6 Timed World Quests UI (WorldModal.tsx) & Soil Fertility / Crop Blight / 4-Tier Animal Training UI (CivicDynastyTab.tsx) verified (${assertions} assertions): pure zero-mutation ViewModels across sparse legacy, calm, blighted, Toxic Fallout / Volcanic Winter / Cold Snap / Heat Wave, all 4 soil tiers (70%/100%/140%/280%), all 5 frontier species (Husky/Muffalo/Horse/Warg/Thrumbo), 4-tier training badges, wildness decay, Bonded (+5) & Grief (-8), all 6 quest types & active pack caravans; atomic paid actions with real carry-weight kg, meal/silver/raw_food deductions, zero free harvest on Quarantine Blight & <= 900 B compact wire persistence; react-dom/server.browser SSR, >= 44px tap targets, flex-col sm:flex-row, disabled:text-slate-400, 100% English, 0 raw snake_case, 0 non-seeded RNG & 0 runtime bridge imports.`,
  };
}

export const runAllTests = runWave63UiAgriCaravansTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /wave63UiAgriCaravans(?:\.test)?\.(?:ts|mjs|js)$/.test(path.resolve(process.argv[1]))
) {
  const res = runWave63UiAgriCaravansTests();
  console.log(`PASS wave63UiAgriCaravans (${res.assertions} assertions): ${res.summary}`);
}
