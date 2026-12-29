import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  SocietyModal,
  askGuestRoadIntelAction,
  buildFrontierInnViewModel,
  buildWave54SocietyOverviewBanner,
  recruitInnGuestAction,
  welcomeInnTravellerAction,
} from '../src/components/SocietyModal';
import {
  TileContextCard,
  WAVE54_POWER_AUTOLINK_GUIDANCE,
  WAVE54_POWER_AUTOLINK_RANGE_TILES,
  buildTileContextViewModel,
  buildWave54TilePowerAndRoleClarity,
} from '../src/components/TileContextCard';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { createInitialGovernmentCivilWarState } from '../src/game/systems/governmentCivilWar';
import { createIdeoligionFaithState } from '../src/game/systems/ideoligionFaith';
import {
  createLivingTownMemoirsState,
  createTownFestivalSupplyPool,
  hostTownFestival,
  recordColonistMemoirMilestone,
  serializeLivingTownMemoirs,
} from '../src/game/systems/livingTownMemoirs';
import type { GameState, Structure } from '../src/game/types';

export interface Wave54SocietyTileUxPolishTestReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

type Wave54TestState = GameState & {
  ideoligionFaith?: unknown;
  governmentCivilWar?: unknown;
  livingExpansion?: {
    townMemoirs?: unknown;
    dynastyInnov?: unknown;
    ideoligion?: { colonyCreed?: string };
    [key: string]: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:kampung|penduduk|makanan|kayu|batu|baja|serangan|tidur|bangun|perisai|pilih|batal|simpan|lanjutkan|kembali|sekolah|anak|pengaturan|keluar)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:solar_panel|wind_turbine|wood_generator|chemfuel_generator|geothermal_gen|geothermal_generator|zero_point_gen|power_conduit|power_switch|school_desk|wood_wall|stone_wall|bio_alloy_wall|spike_trap|machining_table|sewing_table|xeno_forge|xeno_lab|fabrication_bench|synth_kitchen|hydroponics_basin|herb_bench|research_bench|raw_food|frontier_republic|communal_collective|authoritarian_dictatorship|noble_monarchy|theocratic_synod|ai_technocracy|church_of_dawn|church_of_singularity|wilderness_pact|iron_vanguard|archon_logic_creed|civil_war|sectarian_clash|heated_debates|spring_blossom_fair|midsummer_harvest_revel|autumn_lantern_parade|winter_hearth_solstice|memorial_epitaph)\b/;

function makeTestState(colonyName: string, seed: number, day = 18): Wave54TestState {
  const s = runWithClock({ rng: seed, sequence: 54, remainder: 0 }, () =>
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
  ) as Wave54TestState;
  s.day = day;
  s.hour = 12;
  s.gameTime = 9600;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.nextEventAt = 1e7;
  s.crashPods = [];
  s.alerts = [];
  s.eventHistory = [];
  s.eventLog = [];
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 4);
  while (s.pawns.length < 4) {
    const used = new Set(s.pawns.map((p) => p.name));
    s.pawns.push(createColonist(14 + s.pawns.length, 14, s.pawns.length, 'pistol', used));
  }
  const names = ['Elena Ward', 'Marcus Vance', 'Talia Reed', 'Owen Frost'];
  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.id = `col-w54-${i + 1}`;
    p.name = names[i] ?? `Settler ${i + 1}`;
    p.dead = false;
    p.downed = false;
    p.isYouth = false;
    p.awayOnExpeditionId = undefined;
    p.x = 12.5 + i;
    p.y = 12.5;
    p.hp = p.maxHp;
    p.skills.intellectual = 11;
    p.skills.construction = 10;
    p.skills.shooting = 9;
  }
  return s;
}

function clearArea(state: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.structure = null;
      tile.blueprint = null;
      tile.zone = 'none';
      tile.designation = 'none';
      tile.fire = 0;
    }
  }
  markGridDirty(state);
}

function buildEnclosedRoom(
  state: GameState,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  wallType: 'wood_wall' | 'stone_wall' = 'stone_wall'
): void {
  const doorX = Math.floor((x0 + x1) / 2);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      const isEdge = x === x0 || x === x1 || y === y0 || y === y1;
      if (isEdge) {
        if (y === y1 && x === doorX) {
          tile.structure = { type: 'door', hp: 110, maxHp: 110 };
        } else {
          const maxHp = STRUCTURES[wallType].maxHp;
          tile.structure = { type: wallType, hp: maxHp, maxHp };
        }
      } else {
        tile.structure = null;
      }
    }
  }
  markGridDirty(state);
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

function renderTileCardMarkup(
  state: GameState,
  tx: number,
  ty: number,
  compactLandscape = false
): string {
  return renderToStaticMarkup(
    React.createElement(TileContextCard, {
      state,
      tx,
      ty,
      compactLandscape,
      onClose: () => {},
      onOpenDepotLedger: () => {},
      onDeconstruct: () => {},
      onLaunchStarship: () => {},
    })
  );
}

function renderSocietyModalMarkup(state: GameState): string {
  return renderToStaticMarkup(
    React.createElement(SocietyModal, {
      s: state,
      save: () => {},
      close: () => {},
      focus: () => {},
    })
  );
}

export function runWave54SocietyTileUxPolishTests(): Wave54SocietyTileUxPolishTestReport {
  let assertions = 0;
  const check = (cond: boolean, label: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 54 Society/Tile UX Polish assertion failed: ${label}`);
    }
  };

  // =========================================================================
  // 1. TileContextCard Power Clarity: Solar/Battery <= 6 tiles vs > 6 tiles
  //    vs Conduit Bridge + Zero-Point Generator +5,000W + All Power Types
  // =========================================================================
  {
    const state = makeTestState('Solstice Bastion', 5401, 18);
    clearArea(state, 2, 2, 34, 24);

    // 1a. Solar Panel (10,10) <-> Battery (14,10) = 4 tiles (<= 6 tiles -> Connected)
    state.tiles[10][10].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    state.tiles[10][14].structure = { type: 'battery', hp: 100, maxHp: 100 };
    markGridDirty(state);

    const snapConnected = JSON.stringify(state);
    const nearSolarVm = buildWave54TilePowerAndRoleClarity(state, 10, 10);
    const nearBattVm = buildWave54TilePowerAndRoleClarity(state, 14, 10);
    check(
      JSON.stringify(state) === snapConnected,
      'buildWave54TilePowerAndRoleClarity performs strictly ZERO mutation on Solar/Battery <= 6 tiles'
    );
    check(
      WAVE54_POWER_AUTOLINK_RANGE_TILES === 6 &&
        WAVE54_POWER_AUTOLINK_GUIDANCE.includes('Auto-links within 6 tiles of batteries/conduits'),
      'Canonical Wave 54 power auto-link range is 6 tiles with plain-English guidance'
    );
    check(
      nearSolarVm !== null &&
        nearSolarVm.category === 'power' &&
        nearSolarVm.power !== null &&
        nearSolarVm.power.nearestDistanceTiles === 4 &&
        nearSolarVm.power.connected === true &&
        nearSolarVm.power.bridgedByConduit === false &&
        nearSolarVm.power.linkState === 'connected' &&
        nearSolarVm.power.statusBadge === 'Connected' &&
        nearSolarVm.power.distanceLabel.includes('4 tiles') &&
        nearSolarVm.guidance.includes('Auto-links within 6 tiles of batteries/conduits'),
      'Solar Panel 4 tiles from Battery reports Connected (<= 6 tiles), exact 4 tiles distance, and auto-link guidance'
    );
    check(
      nearBattVm !== null &&
        nearBattVm.power !== null &&
        nearBattVm.power.nearestDistanceTiles === 4 &&
        nearBattVm.power.connected === true &&
        nearBattVm.power.partnerKind === 'generator' &&
        nearBattVm.power.distanceLabel.includes('Nearest Generator: 4 tiles'),
      'Battery 4 tiles from Solar Panel reports Nearest Generator: 4 tiles and Connected'
    );

    const nearSolarHtml = renderTileCardMarkup(state, 10, 10);
    const nearSolarText = stripHtmlTags(nearSolarHtml);
    check(
      JSON.stringify(state) === snapConnected,
      'TileContextCard SSR on Solar Panel <= 6 tiles performs strictly ZERO mutation'
    );
    check(
      nearSolarHtml.includes('data-testid="wave54-tile-clarity-pill"') &&
        nearSolarHtml.includes('data-testid="wave54-tile-power-distance"') &&
        nearSolarText.includes('Nearest Battery: 4 tiles') &&
        nearSolarText.includes('Connected') &&
        nearSolarText.includes('Auto-links within 6 tiles of batteries/conduits') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(nearSolarText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(nearSolarText),
      'Solar Panel <= 6 tiles SSR renders wave54-tile-clarity-pill with Connected, 4 tiles & clean English copy'
    );

    // 1b. Move Battery to (20,10) -> 10 tiles away (> 6 tiles, no conduit -> Needs Conduit)
    state.tiles[10][14].structure = null;
    state.tiles[10][20].structure = { type: 'battery', hp: 100, maxHp: 100 };
    markGridDirty(state);

    const farSolarVm = buildWave54TilePowerAndRoleClarity(state, 10, 10);
    const farBattVm = buildWave54TilePowerAndRoleClarity(state, 20, 10);
    check(
      farSolarVm !== null &&
        farSolarVm.power !== null &&
        farSolarVm.power.nearestDistanceTiles === 10 &&
        farSolarVm.power.connected === false &&
        farSolarVm.power.bridgedByConduit === false &&
        farSolarVm.power.linkState === 'needs_conduit' &&
        farSolarVm.power.statusBadge === 'Needs Conduit (> 6 tiles)' &&
        farSolarVm.power.distanceLabel.includes('10 tiles') &&
        farSolarVm.tone === 'warn',
      'Solar Panel 10 tiles from Battery without conduit reports Needs Conduit (> 6 tiles) and exact 10 tiles distance'
    );
    check(
      farBattVm !== null &&
        farBattVm.power !== null &&
        farBattVm.power.nearestDistanceTiles === 10 &&
        farBattVm.power.connected === false &&
        farBattVm.power.statusBadge === 'Needs Conduit (> 6 tiles)',
      'Battery 10 tiles from Solar Panel without conduit reports Needs Conduit (> 6 tiles)'
    );

    const farSolarHtml = renderTileCardMarkup(state, 10, 10);
    const farSolarText = stripHtmlTags(farSolarHtml);
    check(
      farSolarHtml.includes('data-testid="wave54-tile-clarity-pill"') &&
        farSolarText.includes('Needs Conduit (> 6 tiles)') &&
        farSolarText.includes('Nearest Battery: 10 tiles') &&
        farSolarText.includes('Auto-links within 6 tiles of batteries/conduits') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(farSolarText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(farSolarText),
      'Solar Panel > 6 tiles SSR renders Needs Conduit (> 6 tiles) warning cleanly with 0 raw snake_case'
    );

    // 1c. Place Power Conduit at (15,10) -> 5 tiles from Solar and 5 tiles from Battery -> Bridged Connected!
    state.tiles[10][15].structure = {
      type: 'power_conduit' as unknown as Structure['type'],
      hp: 80,
      maxHp: 80,
    };
    markGridDirty(state);

    const bridgedSolarVm = buildWave54TilePowerAndRoleClarity(state, 10, 10);
    const conduitVm = buildWave54TilePowerAndRoleClarity(state, 15, 10);
    check(
      bridgedSolarVm !== null &&
        bridgedSolarVm.power !== null &&
        bridgedSolarVm.power.nearestDistanceTiles === 10 &&
        bridgedSolarVm.power.connected === true &&
        bridgedSolarVm.power.bridgedByConduit === true &&
        bridgedSolarVm.power.linkState === 'bridged' &&
        bridgedSolarVm.power.statusBadge === 'Connected (Conduit Bridge)',
      'Power Conduit at midpoint bridges 10-tile Solar-Battery span to Connected (Conduit Bridge)'
    );
    check(
      conduitVm !== null &&
        conduitVm.power !== null &&
        conduitVm.power.structureKind === 'conduit' &&
        conduitVm.power.connected === true &&
        conduitVm.power.bridgedByConduit === true &&
        conduitVm.power.nearestDistanceTiles === 5,
      'Inspecting power_conduit tile itself reports Connected (Bridging Grid) at 5 tiles distance'
    );

    const conduitHtml = renderTileCardMarkup(state, 15, 10);
    const conduitText = stripHtmlTags(conduitHtml);
    check(
      conduitHtml.includes('data-testid="wave54-tile-clarity-pill"') &&
        conduitText.includes('Power Conduit') &&
        conduitText.includes('Auto-links within 6 tiles of batteries/conduits') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(conduitText),
      'power_conduit SSR renders TileContextCard clarity pill with zero raw snake_case'
    );

    // 1d. Zero-Point Reactor (+5,000W) & all other generator types (including aliases solar / geothermal_gen)
    clearArea(state, 2, 2, 34, 24);
    state.tiles[10][10].structure = { type: 'zero_point_gen', hp: 260, maxHp: 260 };
    state.tiles[10][14].structure = { type: 'battery', hp: 100, maxHp: 100 };
    state.tiles[14][10].structure = { type: 'wind_turbine', hp: 165, maxHp: 165 };
    state.tiles[14][12].structure = { type: 'wood_generator', hp: 180, maxHp: 180 };
    state.tiles[14][14].structure = { type: 'chemfuel_generator', hp: 190, maxHp: 190 };
    state.tiles[14][16].structure = {
      type: 'geothermal_gen' as unknown as Structure['type'],
      hp: 320,
      maxHp: 320,
    };
    state.tiles[14][18].structure = {
      type: 'solar' as unknown as Structure['type'],
      hp: 130,
      maxHp: 130,
    };
    markGridDirty(state);

    const zeroPointVm = buildWave54TilePowerAndRoleClarity(state, 10, 10);
    check(
      zeroPointVm !== null &&
        zeroPointVm.power !== null &&
        zeroPointVm.power.outputLabel.includes('+5,000W') &&
        zeroPointVm.power.connected === true &&
        zeroPointVm.power.nearestDistanceTiles === 4,
      'Zero-Point Reactor reports +5,000W clean power output and Connected at 4 tiles from Battery'
    );

    const zeroPointHtml = renderTileCardMarkup(state, 10, 10);
    const zeroPointText = stripHtmlTags(zeroPointHtml);
    check(
      zeroPointHtml.includes('data-testid="wave54-tile-clarity-pill"') &&
        zeroPointText.includes('+5,000W') &&
        zeroPointText.includes('Nearest Battery: 4 tiles') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(zeroPointText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(zeroPointText),
      'Zero-Point Reactor SSR renders +5,000W clarity pill and distance with zero snake_case leaks'
    );

    for (const [gx, gy, label] of [
      [10, 14, 'wind_turbine'],
      [12, 14, 'wood_generator'],
      [14, 14, 'chemfuel_generator'],
      [16, 14, 'geothermal_gen'],
      [18, 14, 'solar'],
    ] as const) {
      const gVm = buildWave54TilePowerAndRoleClarity(state, gx, gy);
      check(
        gVm !== null &&
          gVm.category === 'power' &&
          gVm.power !== null &&
          gVm.power.nearestDistanceTiles !== null &&
          gVm.guidance.includes('Auto-links within 6 tiles of batteries/conduits'),
        `${label} resolves power clarity ViewModel with exact battery distance and auto-link guidance`
      );
      const gHtml = renderTileCardMarkup(state, gx, gy);
      const gText = stripHtmlTags(gHtml);
      check(
        gHtml.includes('data-testid="wave54-tile-clarity-pill"') &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(gText) &&
          !FORBIDDEN_NON_ENGLISH_UI.test(gText),
        `${label} SSR renders clean English wave54-tile-clarity-pill with 0 raw snake_case`
      );
    }
  }

  // =========================================================================
  // 2. Role & Output Clarity: Schoolhouse Desk, Defense Sandbags/Turret/Walls,
  //    Armor & Weapon Stations, Production Benches & Legacy Regression Guards
  // =========================================================================
  {
    const state = makeTestState('Ironwood School & Bastion', 5402, 18);
    clearArea(state, 2, 2, 30, 22);

    // Enclosed Indoor Schoolhouse room (8..12, 8..11) with school_desk at (10,9)
    buildEnclosedRoom(state, 8, 8, 12, 11, 'stone_wall');
    state.tiles[9][10].structure = { type: 'school_desk', hp: 110, maxHp: 110 };
    // Outdoor school desk at (18,9)
    state.tiles[9][18].structure = { type: 'school_desk', hp: 110, maxHp: 110 };
    // Defense Sandbags, Auto-Turret, Bio-Alloy Wall & Armor/Weapon Stations
    state.tiles[14][10].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
    state.tiles[14][12].structure = { type: 'turret', hp: 160, maxHp: 160 };
    state.tiles[14][14].structure = { type: 'bio_alloy_wall', hp: 560, maxHp: 560 };
    state.tiles[16][10].structure = { type: 'forge', hp: 120, maxHp: 120 };
    state.tiles[16][12].structure = { type: 'machining_table', hp: 150, maxHp: 150 };
    state.tiles[16][14].structure = { type: 'xeno_forge', hp: 210, maxHp: 210 };
    state.tiles[16][16].structure = { type: 'fabrication_bench', hp: 180, maxHp: 180 };
    markGridDirty(state);

    const beforeRoles = JSON.stringify(state);
    const indoorSchoolVm = buildWave54TilePowerAndRoleClarity(state, 10, 9);
    const outdoorSchoolVm = buildWave54TilePowerAndRoleClarity(state, 18, 9);
    const sandbagVm = buildWave54TilePowerAndRoleClarity(state, 10, 14);
    const turretVm = buildWave54TilePowerAndRoleClarity(state, 12, 14);
    const wallVm = buildWave54TilePowerAndRoleClarity(state, 8, 8);
    const bioWallVm = buildWave54TilePowerAndRoleClarity(state, 14, 14);
    const forgeVm = buildWave54TilePowerAndRoleClarity(state, 10, 16);
    const machiningVm = buildWave54TilePowerAndRoleClarity(state, 12, 16);
    const xenoForgeVm = buildWave54TilePowerAndRoleClarity(state, 14, 16);
    const fabVm = buildWave54TilePowerAndRoleClarity(state, 16, 16);

    check(
      JSON.stringify(state) === beforeRoles,
      'Role & cover clarity builders perform strictly ZERO state mutation'
    );
    check(
      indoorSchoolVm !== null &&
        indoorSchoolVm.category === 'schoolhouse' &&
        indoorSchoolVm.roleBadge === 'Indoor Schoolhouse +8%/day' &&
        indoorSchoolVm.statLabel.includes('Indoor Schoolhouse +8%/day') &&
        indoorSchoolVm.tone === 'good',
      'Indoor school_desk reports Indoor Schoolhouse +8%/day with good tone'
    );
    check(
      outdoorSchoolVm !== null &&
        outdoorSchoolVm.category === 'schoolhouse' &&
        outdoorSchoolVm.tone === 'warn' &&
        outdoorSchoolVm.statLabel.includes('Indoor Schoolhouse +8%/day'),
      'Outdoor school_desk warns to enclose walls + door to activate Indoor Schoolhouse +8%/day'
    );
    check(
      sandbagVm !== null &&
        sandbagVm.category === 'defense' &&
        sandbagVm.statLabel.includes('55% cover') &&
        sandbagVm.statLabel.includes('75% wall peek'),
      'Sandbags report 55% cover and 75% wall peek corner synergy'
    );
    check(
      wallVm !== null &&
        wallVm.category === 'defense' &&
        wallVm.statLabel.includes('75% wall peek') &&
        bioWallVm !== null &&
        bioWallVm.statLabel.includes('75% wall peek'),
      'Stone Wall and Bio-Alloy Wall report 75% wall peek cover stats'
    );
    check(
      turretVm !== null &&
        turretVm.category === 'defense' &&
        turretVm.statLabel.includes('150W') &&
        turretVm.guidance.includes('55% cover'),
      'Auto-Turret reports 150W automated fire and cover/blast-wall guidance'
    );
    check(
      forgeVm !== null &&
        forgeVm.category === 'armory' &&
        forgeVm.statLabel.includes('Crafts Armor & Helmets') &&
        machiningVm !== null &&
        machiningVm.statLabel.includes('Crafts Armor & Helmets') &&
        xenoForgeVm !== null &&
        xenoForgeVm.statLabel.includes('Crafts Armor & Helmets') &&
        fabVm !== null &&
        fabVm.category === 'production',
      'Charcoal Forge, Machining Table & Xeno-Forge report Crafts Armor & Helmets and Fabrication Bench reports production clarity'
    );

    // SSR checks across Schoolhouse Desk, Sandbags, Auto-Turret, Stone Wall & Charcoal Forge
    for (const [tx, ty, expectedPhrase, label] of [
      [10, 9, 'Indoor Schoolhouse +8%/day', 'Indoor Schoolhouse Desk'],
      [10, 14, '55% cover', 'Defense Sandbags'],
      [12, 14, '150W', 'Auto-Turret'],
      [8, 8, '75% wall peek', 'Stone Wall'],
      [10, 16, 'Crafts Armor & Helmets', 'Charcoal Forge'],
    ] as const) {
      const html = renderTileCardMarkup(state, tx, ty, tx === 10 && ty === 9);
      const visible = stripHtmlTags(html);
      check(
        html.includes('data-testid="wave54-tile-clarity-pill"') &&
          visible.includes(expectedPhrase) &&
          !FORBIDDEN_NON_ENGLISH_UI.test(visible) &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(visible),
        `${label} SSR renders wave54-tile-clarity-pill with "${expectedPhrase}", 100% English & 0 snake_case leaks`
      );
    }

    // Legacy & out-of-bounds regression guards
    const day1 = makeTestState('Day One Guard', 5403, 1);
    clearArea(day1, 4, 4, 14, 14);
    day1.tiles[6][6].structure = { type: 'bed', hp: 100, maxHp: 100 };
    day1.tiles[6][7].structure = { type: 'wood_wall', hp: 100, maxHp: 100 };
    day1.tiles[6][8].structure = { type: 'table', hp: 100, maxHp: 100 };
    day1.tiles[6][9].structure = { type: 'stove', hp: 120, maxHp: 120 };

    check(buildTileContextViewModel(day1, 6, 6) === null, 'Regression guard: Day-1 plain bed still returns null');
    check(buildTileContextViewModel(day1, 6, 7) === null, 'Regression guard: Day-1 wood_wall still returns null');
    check(buildTileContextViewModel(day1, 6, 8) === null, 'Regression guard: Day-1 table still returns null');
    check(buildTileContextViewModel(day1, 6, 9) === null, 'Regression guard: Day-1 healthy stove still returns null');
    check(
      buildWave54TilePowerAndRoleClarity(day1, 5, 5) === null &&
        buildWave54TilePowerAndRoleClarity(day1, -1, 0) === null &&
        buildWave54TilePowerAndRoleClarity(day1, 999, 999) === null &&
        buildWave54TilePowerAndRoleClarity({} as unknown as GameState, 0, 0) === null,
      'buildWave54TilePowerAndRoleClarity safely returns null on empty grass, OOB coordinates & sparse states'
    );
  }

  // =========================================================================
  // 3. SocietyModal Living Society Overview Banner (Fresh, Rich Living Society,
  //    Religious Civil War Crisis & Sparse Legacy States) + SSR Verification
  // =========================================================================
  {
    // 3a. Fresh colony state
    const fresh = makeTestState('Dawnspire Reach', 5404, 4);
    const snapFresh = JSON.stringify(fresh);
    const freshBanner = buildWave54SocietyOverviewBanner(fresh);
    check(
      JSON.stringify(fresh) === snapFresh,
      'buildWave54SocietyOverviewBanner performs strictly ZERO mutation on fresh colony state'
    );
    check(
      freshBanner.regimeName === 'Communal Collective' &&
        freshBanner.creedName === 'Church of Dawn' &&
        freshBanner.toleranceLabel === 'Tolerant Harmony' &&
        freshBanner.marriedCoupleCount === 0 &&
        freshBanner.enrolledChildrenCount === 0 &&
        freshBanner.festivalActive === false &&
        freshBanner.memorialHallCount === 0,
      'Fresh colony banner reports Communal Collective, Church of Dawn, Tolerant Harmony, 0 marriages/children & 0 memorials'
    );

    // 3b. Sparse legacy state resilience
    const sparse = { colonyName: 'Old Outpost', day: 2 } as unknown as GameState;
    const snapSparse = JSON.stringify(sparse);
    const sparseBanner = buildWave54SocietyOverviewBanner(sparse);
    check(
      JSON.stringify(sparse) === snapSparse &&
        sparseBanner.regimeName === 'Communal Collective' &&
        sparseBanner.memorialHallCount === 0,
      'buildWave54SocietyOverviewBanner safely handles sparse legacy state with zero mutation'
    );

    // 3c. Rich Living Society state: Frontier Republic + Mayor Elena Ward + Church of the Singularity
    //     + Charter of Tolerance + 2 Marriages + 2 Enrolled Schoolchildren + Active Spring Blossom Fair
    //     + 2 Memorial Hall Honorees
    const rich = makeTestState('Starlight Republic', 5405, 22);
    rich.season = 'spring';
    rich.mayorId = rich.pawns[0].id; // Elena Ward
    const gov = createInitialGovernmentCivilWarState({
      regime: 'frontier_republic',
      rulerPawnId: rich.pawns[0].id,
      rulerName: rich.pawns[0].name,
      officialCreedId: 'church_of_singularity',
      day: 22,
    });
    rich.governmentCivilWar = gov;
    rich.ideoligionFaith = createIdeoligionFaithState('church_of_singularity', {
      foundedDay: 5,
      colonistIds: rich.pawns.map((p) => p.id),
    });

    const town = createLivingTownMemoirsState(5405, 22, 'spring');
    const festRes = hostTownFestival(
      town,
      'spring_blossom_fair',
      createTownFestivalSupplyPool({ meal: 30, wood: 30, silver: 60 }),
      {
        day: 22,
        season: 'spring',
        awakeColonistCount: 4,
        colonyPopulation: 4,
        featuredColonistNames: ['Elena Ward', 'Marcus Vance'],
      }
    );
    check(festRes.ok && town.activeFestival !== null, 'Seeded live Spring Blossom Fair seasonal festival');
    recordColonistMemoirMilestone(
      town,
      'fallen-1',
      'Bram Holt',
      'memorial_epitaph',
      'Held the eastern gate during the autumn siege.',
      16
    );
    recordColonistMemoirMilestone(
      town,
      'fallen-2',
      'Nora Hale',
      'memorial_epitaph',
      'Built the first schoolhouse and infirmary.',
      19
    );

    rich.livingExpansion = {
      townMemoirs: {
        v: 1,
        d: 22,
        p: JSON.parse(serializeLivingTownMemoirs(town)),
      },
      dynastyInnov: {
        v: 1,
        d: 22,
        m: [
          { id: 'm1', a: rich.pawns[0].id, b: rich.pawns[1].id, d: 10 },
          { id: 'm2', a: rich.pawns[2].id, b: rich.pawns[3].id, d: 14 },
        ],
        c: [
          { id: 'kid-1', n: 'Sora', pa: 'Elena Ward', pb: 'Marcus Vance', bd: 15, st: 1, sc: 44, tr: 'Curious' },
          { id: 'kid-2', n: 'Mina', pa: 'Talia Reed', pb: 'Owen Frost', bd: 13, st: 2, sc: 66, tr: 'Nimble' },
        ],
        i: [],
      },
    };
    // Duplicate Bram Holt in legacy memorials to verify deduplication (stays 2, not 3!)
    rich.memorials = [
      { id: 'mem-1', name: 'Bram Holt', day: 16, epitaph: 'Held the eastern gate.' },
    ];

    const snapRich = JSON.stringify(rich);
    const richBanner = buildWave54SocietyOverviewBanner(rich);
    check(
      JSON.stringify(rich) === snapRich,
      'buildWave54SocietyOverviewBanner performs strictly ZERO mutation on rich Living Society state'
    );
    check(
      richBanner.regimeName === 'Frontier Republic' &&
        richBanner.mayorName === 'Elena Ward' &&
        richBanner.regimeAndMayorLabel.includes('Frontier Republic') &&
        richBanner.regimeAndMayorLabel.includes('Elena Ward') &&
        richBanner.creedName === 'Church of the Singularity' &&
        richBanner.toleranceLabel === 'Charter of Tolerance' &&
        richBanner.toleranceTone === 'good' &&
        richBanner.marriedCoupleCount === 2 &&
        richBanner.enrolledChildrenCount === 2 &&
        richBanner.avgSchoolingPct === 55 &&
        richBanner.festivalActive === true &&
        richBanner.festivalName === 'Spring Blossom Fair' &&
        richBanner.festivalAuraLabel.includes('Spring Blossom Fair') &&
        richBanner.festivalAuraLabel.includes('Mood') &&
        richBanner.memorialHallCount === 2 &&
        richBanner.memorialHallLabel === 'Memorial Hall: 2 Honored',
      'Rich Living Society banner accurately surfaces Regime/Mayor, Faith/Tolerance, 2 Marriages & 2 Schoolchildren, Spring Blossom Fair Aura & deduplicated 2 Memorial Hall honorees'
    );

    const richHtml = renderSocietyModalMarkup(rich);
    const richVisible = stripHtmlTags(richHtml);
    check(
      JSON.stringify(rich) === snapRich,
      'SocietyModal SSR performs strictly ZERO state mutation'
    );
    check(
      richHtml.includes('data-testid="wave54-society-clarity-banner"') &&
        richHtml.includes('data-testid="wave54-society-regime-mayor"') &&
        richHtml.includes('data-testid="wave54-society-tolerance-badge"') &&
        richHtml.includes('data-testid="wave54-society-faith-pill"') &&
        richHtml.includes('data-testid="wave54-society-dynasty-pill"') &&
        richHtml.includes('data-testid="wave54-society-festival-pill"') &&
        richHtml.includes('data-testid="wave54-society-memorial-pill"') &&
        richVisible.includes('Frontier Republic') &&
        richVisible.includes('Mayor Elena Ward') &&
        richVisible.includes('Church of the Singularity') &&
        richVisible.includes('Charter of Tolerance') &&
        richVisible.includes('2 Marriages · 2 Schoolchildren (55% avg)') &&
        richVisible.includes('Spring Blossom Fair') &&
        richVisible.includes('Memorial Hall: 2 Honored'),
      'SocietyModal SSR renders wave54-society-clarity-banner with all 5 living society pillars cleanly'
    );
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(richVisible) && !FORBIDDEN_RAW_SNAKE_IDS.test(richVisible),
      'SocietyModal SSR visible text is 100% English with 0 raw snake_case leaks'
    );

    // 3d. Religious Civil War crisis state
    const crisis = makeTestState('Iron Bastion', 5406, 25);
    const crisisGov = createInitialGovernmentCivilWarState({
      regime: 'authoritarian_dictatorship',
      rulerPawnId: crisis.pawns[0].id,
      rulerName: crisis.pawns[0].name,
      officialCreedId: 'church_of_dawn',
      day: 25,
    });
    crisisGov.government.civilWar = {
      id: 'cw-54',
      cause: 'religious_schism',
      stageNumber: 3,
      stage: 'civil_war',
      tension: 94,
      incumbentFactionId: 'incumbent',
      rebelFactionId: 'cult-1',
      rebelLeaderPawnId: crisis.pawns[2].id,
      rebelLeaderName: crisis.pawns[2].name,
      rebelPawnIds: [crisis.pawns[2].id],
      loyalistPawnIds: [crisis.pawns[0].id, crisis.pawns[1].id],
      barricadeCoords: [{ x: 10, y: 10 }],
      activeDemands: ['Legalize Singularity Data Shrine'],
      startedDay: 22,
      escalatedToCivilWarDay: 25,
      resolved: false,
      resolution: null,
      resolvedDay: null,
      summary: 'Open sectarian clash.',
    };
    crisis.governmentCivilWar = crisisGov;

    const crisisBanner = buildWave54SocietyOverviewBanner(crisis);
    const crisisHtml = renderSocietyModalMarkup(crisis);
    const crisisVisible = stripHtmlTags(crisisHtml);
    check(
      crisisBanner.regimeName === 'Authoritarian Dictatorship' &&
        crisisBanner.toleranceLabel === 'Religious Civil War' &&
        crisisBanner.toleranceTone === 'danger' &&
        crisisVisible.includes('Authoritarian Dictatorship') &&
        crisisVisible.includes('Religious Civil War') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(crisisVisible),
      'Crisis state surfaces Authoritarian Dictatorship & Religious Civil War badge with 0 snake_case leaks'
    );

    // 3e. Preserved SocietyModal re-exports intact
    check(
      typeof buildFrontierInnViewModel === 'function' &&
        typeof welcomeInnTravellerAction === 'function' &&
        typeof askGuestRoadIntelAction === 'function' &&
        typeof recruitInnGuestAction === 'function',
      'SocietyModal preserves all Wave 10/30/32 Frontier Inn re-exports intact'
    );
  }

  // =========================================================================
  // 4. Static Source Audits: >= 44px, flex-col sm:flex-row, min-w-0, break-words,
  //    disabled:text-slate-400, 100% English, 0 Math.random, 0 liveRuntimeBridge
  // =========================================================================
  {
    const root = process.cwd();
    const societyPath = path.resolve(root, 'src', 'components', 'SocietyModal.tsx');
    const tilePath = path.resolve(root, 'src', 'components', 'TileContextCard.tsx');
    const thisTestPath = path.resolve(root, 'tests', 'wave54SocietyTileUxPolish.test.ts');

    const societySrc = fs.readFileSync(societyPath, 'utf8');
    const tileSrc = fs.readFileSync(tilePath, 'utf8');
    const thisTestSrc = fs.readFileSync(thisTestPath, 'utf8');

    const bridgeToken = 'liveRuntime' + 'Bridge';
    const rngToken = 'Math' + '.random';
    const fileUrlToken = 'fileURLTo' + 'Path';

    check(
      !societySrc.includes(bridgeToken) && !tileSrc.includes(bridgeToken),
      'SocietyModal.tsx and TileContextCard.tsx contain ZERO liveRuntimeBridge imports or references'
    );
    check(
      !societySrc.includes(rngToken) && !tileSrc.includes(rngToken),
      'SocietyModal.tsx and TileContextCard.tsx contain ZERO Math.random() calls'
    );
    check(
      !thisTestSrc.includes(fileUrlToken),
      'tests/wave54SocietyTileUxPolish.test.ts uses path.resolve(process.cwd(), ...) with ZERO node:url file-path helpers'
    );

    // Audit Wave 54 Tile Clarity Pill block
    const tilePillStart = tileSrc.indexOf('data-testid="wave54-tile-clarity-pill"');
    const tilePillEnd = tileSrc.indexOf('if (!vm)', tilePillStart);
    check(tilePillStart > 0 && tilePillEnd > tilePillStart, 'Located wave54-tile-clarity-pill block');
    const tilePillBlock = tileSrc.slice(tilePillStart, tilePillEnd);
    check(
      tilePillBlock.includes('flex-col sm:flex-row') &&
        tilePillBlock.includes('min-w-0') &&
        tilePillBlock.includes('break-words') &&
        tilePillBlock.includes('min-h-[44px]') &&
        tilePillBlock.includes('disabled:text-slate-400'),
      'wave54-tile-clarity-pill enforces flex-col sm:flex-row, min-w-0, break-words, min-h-[44px] & disabled:text-slate-400'
    );

    // Audit Wave 54 Society Clarity Banner block
    const socBannerStart = societySrc.indexOf('data-testid="wave54-society-clarity-banner"');
    const socBannerEnd = societySrc.indexOf("section!=='stories'", socBannerStart);
    check(socBannerStart > 0 && socBannerEnd > socBannerStart, 'Located wave54-society-clarity-banner block');
    const socBannerBlock = societySrc.slice(socBannerStart, socBannerEnd);
    check(
      socBannerBlock.includes('flex-col sm:flex-row') &&
        socBannerBlock.includes('min-w-0') &&
        socBannerBlock.includes('break-words') &&
        socBannerBlock.includes('disabled:text-slate-400'),
      'wave54-society-clarity-banner enforces flex-col sm:flex-row, min-w-0, break-words & disabled:text-slate-400'
    );

    // Audit EVERY button in SocietyModal.tsx
    const societyButtons = extractJsxButtonOpenTags(societySrc);
    check(societyButtons.length >= 5, `Audited all SocietyModal buttons (${societyButtons.length})`);
    for (let i = 0; i < societyButtons.length; i += 1) {
      check(
        societyButtons[i].includes('min-h-[44px]') && societyButtons[i].includes('disabled:text-slate-400'),
        `SocietyModal button #${i + 1} enforces min-h-[44px] and disabled:text-slate-400`
      );
    }

    // Audit EVERY button in TileContextCard.tsx
    const tileButtons = extractJsxButtonOpenTags(tileSrc);
    check(tileButtons.length >= 19, `Audited all TileContextCard buttons (${tileButtons.length})`);
    for (let i = 0; i < tileButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(tileButtons[i]),
        `TileContextCard button #${i + 1} enforces >= 44px touch target`
      );
      if (tileButtons[i].includes('disabled=')) {
        check(
          tileButtons[i].includes('disabled:text-slate-400'),
          `TileContextCard disabled button #${i + 1} enforces disabled:text-slate-400`
        );
      }
    }

    const strippedSoc = societySrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const strippedTile = tileSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(strippedSoc) && !FORBIDDEN_NON_ENGLISH_UI.test(strippedTile),
      'SocietyModal.tsx and TileContextCard.tsx remain 100% English'
    );
  }

  const summary =
    `Wave 54 Track 4 Mobile Society Modal & Tile Inspector UX Polish verified (${assertions} assertions): ` +
    'pure zero-mutation buildWave54TilePowerAndRoleClarity (Solar/Battery <=6 tiles Connected vs >6 tiles Needs Conduit vs Conduit Bridge, Zero-Point +5,000W, Schoolhouse +8%/day, Defense 55% cover / 75% wall peek / 150W Turret, Armor/Weapon Crafts Armor & Helmets & Production benches) + wave54-tile-clarity-pill, ' +
    'pure zero-mutation buildWave54SocietyOverviewBanner (Active Regime & Mayor, Ideoligion Faith & Tolerance, Dynasty Marriages & Enrolled Schoolchildren, Seasonal Festival Aura, deduplicated Memorial Hall count) + wave54-society-clarity-banner, ' +
    'react-dom/server.browser SSR, >=44px tap targets, flex-col sm:flex-row, min-w-0, break-words, disabled:text-slate-400, 100% English, 0 raw snake_case, 0 Math.random & 0 liveRuntimeBridge imports.';

  return {
    passed: true,
    assertions,
    summary,
  };
}

export const runAllTests = runWave54SocietyTileUxPolishTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave54SocietyTileUxPolish.test.ts')
) {
  const res = runWave54SocietyTileUxPolishTests();
  console.log(`PASS wave54SocietyTileUxPolish (${res.assertions} assertions): ${res.summary}`);
  process.exit(0);
}
