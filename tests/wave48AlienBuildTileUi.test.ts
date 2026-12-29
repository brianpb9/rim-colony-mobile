import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import { BuildIcon } from '../src/components/BuildIcon';
import {
  TileContextCard,
  WAVE48_ALIEN_TILE_STRUCTURE_TYPES,
  WAVE48_BIO_ALLOY_COVER_PCT,
  WAVE48_BIO_ALLOY_REGEN_HP_PER_SEC,
  WAVE48_STUDY_SLATES_SCHOOLING_GAIN,
  WAVE48_STUDY_SLATES_SILVER_COST,
  WAVE48_SYNTH_KITCHEN_MEAL_OUTPUT,
  WAVE48_SYNTH_KITCHEN_RAW_FOOD_COST,
  WAVE48_ZERO_POINT_WATTS,
  buildTileContextViewModel,
  buildWave48AlienTileViewModel,
  executeWave48AlienTileAction,
  type Wave48AlienTileStructureType,
} from '../src/components/TileContextCard';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  ALIEN_EQUIPMENT_IDS,
  createAlienTechAscensionState,
  serializeAlienTechAscension,
  type AlienTechAscensionState,
} from '../src/game/systems/alienTechAscension';
import type { GameState } from '../src/game/types';

export interface Wave48AlienBuildTileUiTestReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

type Wave48TestState = GameState & {
  livingExpansion?: {
    alienAscension?: unknown;
    dynastyInnov?: unknown;
    ideoligion?: {
      colonyCreed?: string;
    };
    [key: string]: unknown;
  };
  wave46AlienAscension?: unknown;
  wave43DynastyInnov?: unknown;
};

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:kampung|penduduk|makanan|kayu|batu|baja|serangan|tidur|bangun|perisai|pilih|batal|simpan|lanjutkan|kembali|sekolah|anak)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:xeno_lab|xeno_forge|android_cradle|synth_kitchen|zero_point_gen|bio_alloy_wall|dream_dome|grav_pad|phase_gate|school_desk|xeno_core|phase_alloy|bio_circuit|zero_point_cell|phase_lance_rifle|plasma_edge_glaive|singularity_arc_cannon|adaptive_phase_exo_armor|xeno_android_chassis|raw_food|tool_cabinet|multi_analyzer|playing_courtyard|schooling_desk|young_adult|supply_study_slates|synth_kitchen_batch|craft_alien_equipment|ascend_android)\b/;

function makeTestState(seed: number, day = 18): Wave48TestState {
  const s = runWithClock({ rng: seed, sequence: 48, remainder: 0 }, () =>
    createInitialGameState(
      'Starlight Citadel',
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
  ) as Wave48TestState;
  s.day = day;
  s.hour = 12;
  s.gameTime = 9000;
  s.season = 'summer';
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.nextEventAt = 1e7;
  s.crashPods = [];
  s.alerts = [];
  s.eventHistory = [];
  s.eventLog = [];
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  const names = ['Elena', 'Marcus', 'Talia'];
  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.name = names[i] ?? `Colonist ${i + 1}`;
    p.dead = false;
    p.downed = false;
    p.isYouth = false;
    p.awayOnExpeditionId = undefined;
    p.x = 12.5 + i;
    p.y = 12.5;
    p.hp = p.maxHp;
    p.skills.intellectual = 11;
    p.skills.construction = 10;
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
  wallType: 'wood_wall' | 'stone_wall' = 'wood_wall'
): void {
  const doorX = Math.floor((x0 + x1) / 2);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      const isEdge = x === x0 || x === x1 || y === y0 || y === y1;
      if (isEdge) {
        if (y === y1 && x === doorX) {
          tile.structure = { type: 'door', hp: 100, maxHp: 100 };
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

function wrapAlienCompact(alien: AlienTechAscensionState): {
  v: number;
  d: number;
  p: Record<string, unknown>;
} {
  return {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    d: alien.day,
    p: JSON.parse(serializeAlienTechAscension(alien)) as Record<string, unknown>,
  };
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

function renderCardMarkup(state: GameState, tx: number, ty: number, compactLandscape = false): string {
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

export function runWave48AlienBuildTileUiTests(): Wave48AlienBuildTileUiTestReport {
  let assertions = 0;
  const check = (cond: boolean, label: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 48 Alien Build/Tile UI assertion failed: ${label}`);
    }
  };

  // =========================================================================
  // 1. BuildIcon SSR for ALL 10 Wave 48 Structures (Crisp, Distinct SVGs)
  // =========================================================================
  {
    const fallbackMarkup = renderToStaticMarkup(
      React.createElement(BuildIcon, { type: 'unknown_fallback' as unknown as Wave48AlienTileStructureType })
    );
    const seenSvgs = new Set<string>();
    check(
      WAVE48_ALIEN_TILE_STRUCTURE_TYPES.length === 10,
      'WAVE48_ALIEN_TILE_STRUCTURE_TYPES enumerates all 10 new physical structures'
    );

    for (const stType of WAVE48_ALIEN_TILE_STRUCTURE_TYPES) {
      const svg = renderToStaticMarkup(
        React.createElement(BuildIcon, { type: stType, className: 'w-5 h-5 custom-w48' })
      );
      check(
        svg.startsWith('<svg') && svg.includes('viewBox="0 0 20 20"') && svg.includes('custom-w48'),
        `BuildIcon(${stType}) SSR renders crisp 20x20 SVG with custom className`
      );
      check(
        svg !== fallbackMarkup && !svg.includes('fill="#94a3b8"/>'),
        `BuildIcon(${stType}) uses bespoke icon art (never generic gray fallback)`
      );
      seenSvgs.add(svg);
    }
    check(
      seenSvgs.size === 10,
      `All 10 Wave 48 BuildIcon SVGs are uniquely distinct (${seenSvgs.size}/10)`
    );
  }

  // =========================================================================
  // 2. Xeno-Decoding Lab (`xeno_lab`): Vault, Active Decoding, 300W & Links
  // =========================================================================
  {
    const state = makeTestState(48401, 18);
    clearArea(state, 4, 4, 24, 22);

    state.tiles[8][8].structure = { type: 'zero_point_gen', hp: 260, maxHp: 260 };
    state.tiles[10][10].structure = { type: 'xeno_lab', hp: 190, maxHp: 190 };
    state.tiles[10][12].structure = { type: 'tool_cabinet', hp: 100, maxHp: 100 };
    state.tiles[10][13].structure = { type: 'multi_analyzer', hp: 150, maxHp: 150 };
    markGridDirty(state);

    const alien = createAlienTechAscensionState(48401, 18);
    alien.salvage.xeno_core = 3;
    alien.salvage.phase_alloy = 2;
    alien.salvage.bio_circuit = 1;
    alien.salvage.zero_point_cell = 2;
    alien.unlockedTechs.push('plasma_edge_glaive');
    alien.activeDecoding = {
      blueprintId: 'phase_lance_rifle',
      startedDay: 17,
      durationDays: 2,
      progressDays: 1.5,
      scientistName: 'Elena',
      eurekaCount: 1,
      glitchCount: 0,
    };
    state.livingExpansion = { alienAscension: wrapAlienCompact(alien) };

    const snapBefore = JSON.stringify(state);
    const tileVm = buildTileContextViewModel(state, 10, 10);
    const w48Vm = buildWave48AlienTileViewModel(state, state.tiles[10][10]);
    check(
      JSON.stringify(state) === snapBefore,
      'xeno_lab buildWave48AlienTileViewModel performs strictly ZERO mutation'
    );
    check(
      tileVm !== null &&
        tileVm.kind === 'machine' &&
        tileVm.powerDrawW === 300 &&
        tileVm.multiAnalyzerLinked === true &&
        tileVm.toolCabinetCount === 1,
      'xeno_lab registers in TileContextCard machine view model with 300W + Multi-Analyzer & Tool Cabinet links'
    );
    check(
      w48Vm !== null &&
        w48Vm.xenoLab !== null &&
        w48Vm.xenoLab.powerDrawW === 300 &&
        w48Vm.xenoLab.totalSalvageCount === 8 &&
        w48Vm.xenoLab.activeDecoding !== null &&
        w48Vm.xenoLab.activeDecoding.blueprintName === 'Phase-Lance Rifle' &&
        w48Vm.xenoLab.activeDecoding.progressPct === 75 &&
        w48Vm.xenoLab.multiAnalyzerLinked === true &&
        w48Vm.xenoLab.toolCabinetCount === 1,
      'xeno_lab ViewModel reports 8 salvage vault items, active decoding 75%, 300W draw & both link bonuses'
    );

    const html = renderCardMarkup(state, 10, 10);
    const visible = stripHtmlTags(html);
    check(
      html.includes('data-testid="wave48-xeno-lab-card"') &&
        visible.includes('Alien Salvage Vault') &&
        visible.includes('Phase-Lance Rifle') &&
        visible.includes('300W') &&
        visible.includes('Multi-Analyzer Linked (+20% Research)') &&
        visible.includes('Tool Cabinets: 1/2 (+12% Work)'),
      'xeno_lab SSR renders Salvage Vault, active decoding, 300W power & Tool Cabinet / Multi-Analyzer links'
    );
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(visible) && !FORBIDDEN_RAW_SNAKE_IDS.test(visible),
      'xeno_lab SSR visible text is 100% English with zero raw snake_case leaks'
    );
  }

  // =========================================================================
  // 3. Xeno-Forge Foundry (`xeno_forge`): 4 Alien Arsenal Paid Craft Actions
  // =========================================================================
  {
    const state = makeTestState(48402, 18);
    clearArea(state, 4, 4, 24, 22);

    state.tiles[8][8].structure = { type: 'zero_point_gen', hp: 260, maxHp: 260 };
    state.tiles[10][10].structure = { type: 'xeno_forge', hp: 210, maxHp: 210 };
    markGridDirty(state);

    // 3a. Unlocked but broke -> shortfall rejected with strictly ZERO mutation
    const alien = createAlienTechAscensionState(48402, 18);
    alien.unlockedTechs.push(...ALIEN_EQUIPMENT_IDS);
    alien.salvage.xeno_core = 4;
    alien.salvage.phase_alloy = 4;
    alien.salvage.zero_point_cell = 2;
    state.livingExpansion = { alienAscension: wrapAlienCompact(alien) };
    state.resources.steel = 20;
    state.resources.silver = 10;
    state.resources.component = 1;

    const beforeShortfall = JSON.stringify(state);
    const shortVm = buildWave48AlienTileViewModel(state, state.tiles[10][10]);
    check(
      shortVm !== null &&
        shortVm.xenoForge !== null &&
        shortVm.xenoForge.items.length === 4 &&
        shortVm.xenoForge.items.every((it) => it.canCraft === false && Boolean(it.disabledReason)),
      'xeno_forge disables all 4 Alien Arsenal items with shortfall reasons when broke'
    );
    const shortRes = executeWave48AlienTileAction(state, state.tiles[10][10], {
      kind: 'craft_alien_equipment',
      itemId: 'phase_lance_rifle',
    });
    check(
      shortRes.ok === false && JSON.stringify(state) === beforeShortfall,
      'xeno_forge craft action rejects shortfall with strictly ZERO state mutation'
    );

    const brokeHtml = renderCardMarkup(state, 10, 10);
    const brokeVisible = stripHtmlTags(brokeHtml);
    check(
      brokeHtml.includes('data-testid="wave48-xeno-forge-card"') &&
        brokeHtml.includes('data-testid="wave48-forge-btn-phase_lance_rifle"') &&
        brokeHtml.includes('data-testid="wave48-forge-btn-plasma_edge_glaive"') &&
        brokeHtml.includes('data-testid="wave48-forge-btn-singularity_arc_cannon"') &&
        brokeHtml.includes('data-testid="wave48-forge-btn-adaptive_phase_exo_armor"') &&
        brokeHtml.includes('disabled=""') &&
        brokeHtml.includes('disabled:text-slate-400'),
      'xeno_forge SSR renders all 4 Alien Arsenal buttons disabled with disabled:text-slate-400 on shortfall'
    );
    check(
      brokeVisible.includes('Phase-Lance Rifle') &&
        brokeVisible.includes('Plasma-Edge Glaive') &&
        brokeVisible.includes('Singularity Arc Cannon') &&
        brokeVisible.includes('Adaptive Phase Exo-Armor') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(brokeVisible) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(brokeVisible),
      'xeno_forge SSR displays all 4 plain-English Alien Weapon & Exo-Armor names with zero snake_case leaks'
    );

    // 3b. Funded crafting -> exact atomic deductions across Phase-Lance Rifle & Adaptive Phase Exo-Armor
    state.resources.steel = 400;
    state.resources.silver = 600;
    state.resources.component = 30;

    const fundedVm = buildWave48AlienTileViewModel(state, state.tiles[10][10]);
    check(
      fundedVm !== null &&
        fundedVm.xenoForge !== null &&
        fundedVm.xenoForge.items.every((it) => it.canCraft === true),
      'xeno_forge enables all 4 Alien Arsenal buttons when decoded, powered & funded'
    );

    const craftRifle = executeWave48AlienTileAction(state, state.tiles[10][10], {
      kind: 'craft_alien_equipment',
      itemId: 'phase_lance_rifle',
    });
    check(
      craftRifle.ok === true &&
        craftRifle.craftedCount === 1 &&
        state.resources.steel === 310 &&
        state.resources.silver === 450 &&
        state.resources.component === 22,
      'Forging Phase-Lance Rifle deducts exact 90 Steel, 150 Silver, 8 Components & records craftedCount=1'
    );

    const craftArmor = executeWave48AlienTileAction(state, state.tiles[10][10], {
      kind: 'craft_alien_equipment',
      itemId: 'adaptive_phase_exo_armor',
    });
    check(
      craftArmor.ok === true &&
        craftArmor.craftedCount === 1 &&
        state.resources.steel === 130 &&
        state.resources.silver === 170 &&
        state.resources.component === 8,
      'Forging Adaptive Phase Exo-Armor deducts exact 180 Steel, 280 Silver, 14 Components & records craftedCount=1'
    );

    // 3c. Broken-down xeno_forge refuses crafting with zero mutation
    state.tiles[10][10].structure!.brokenDown = true;
    const beforeBroken = JSON.stringify(state);
    const brokenCraft = executeWave48AlienTileAction(state, state.tiles[10][10], {
      kind: 'craft_alien_equipment',
      itemId: 'plasma_edge_glaive',
    });
    check(
      brokenCraft.ok === false && JSON.stringify(state) === beforeBroken,
      'Broken-down xeno_forge refuses crafting with strictly ZERO mutation'
    );
  }

  // =========================================================================
  // 4. Android Ascension Cradle (`android_cradle`): 480W, Adults & Paid Ascension
  // =========================================================================
  {
    const state = makeTestState(48403, 18);
    clearArea(state, 4, 4, 24, 22);

    state.tiles[8][8].structure = { type: 'zero_point_gen', hp: 260, maxHp: 260 };
    state.tiles[10][10].structure = { type: 'android_cradle', hp: 220, maxHp: 220 };
    markGridDirty(state);

    // Mark third colonist as youth to verify only adults appear in candidates
    state.pawns[2].isYouth = true;
    const targetAdult = state.pawns[0];

    const alien = createAlienTechAscensionState(48403, 18);
    alien.unlockedTechs.push('xeno_android_chassis');
    alien.salvage.bio_circuit = 1;
    alien.salvage.xeno_core = 1;
    state.livingExpansion = {
      alienAscension: wrapAlienCompact(alien),
      ideoligion: { colonyCreed: 'church_of_singularity' },
    };

    // 4a. Shortfall guard (0 steel/silver/component)
    state.resources.steel = 0;
    state.resources.silver = 0;
    state.resources.component = 0;
    const beforeShort = JSON.stringify(state);
    const shortVm = buildWave48AlienTileViewModel(state, state.tiles[10][10]);
    check(
      shortVm !== null &&
        shortVm.androidCradle !== null &&
        shortVm.androidCradle.powerDrawW === 480 &&
        shortVm.androidCradle.candidates.length === 2 &&
        shortVm.androidCradle.candidates.every((c) => !c.canAscend),
      'android_cradle lists only 2 eligible adult colonists (excludes youth) and disables ascension on shortfall'
    );
    const shortAsc = executeWave48AlienTileAction(state, state.tiles[10][10], {
      kind: 'ascend_android',
      colonistId: targetAdult.id,
    });
    check(
      shortAsc.ok === false && JSON.stringify(state) === beforeShort,
      'android_cradle rejects ascension on shortfall with strictly ZERO state mutation'
    );

    // 4b. Funded adult ascension -> exact deductions (140 Steel, 180 Silver, 10 Components + 1 Bio-Circuit, 1 Xeno-Core)
    state.resources.steel = 200;
    state.resources.silver = 250;
    state.resources.component = 15;

    const beforeHtmlSnap = JSON.stringify(state);
    const htmlBefore = renderCardMarkup(state, 10, 10);
    const visibleBefore = stripHtmlTags(htmlBefore);
    check(
      JSON.stringify(state) === beforeHtmlSnap,
      'android_cradle SSR render performs strictly ZERO mutation'
    );
    check(
      htmlBefore.includes('data-testid="wave48-android-cradle-card"') &&
        visibleBefore.includes('480W') &&
        visibleBefore.includes('Elena') &&
        visibleBefore.includes('Machine & Singularity Cult') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(visibleBefore) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(visibleBefore),
      'android_cradle SSR renders 480W bay, adult colonist Elena, Singularity Cult reaction & zero snake_case leaks'
    );

    const ascRes = executeWave48AlienTileAction(state, state.tiles[10][10], {
      kind: 'ascend_android',
      colonistId: targetAdult.id,
    });
    check(
      ascRes.ok === true &&
        ascRes.colonistId === targetAdult.id &&
        state.resources.steel === 60 &&
        state.resources.silver === 70 &&
        state.resources.component === 5 &&
        targetAdult.hasBionic === true,
      'android_cradle paid ascension deducts exact 140 Steel, 180 Silver, 10 Components & activates bionic/android body'
    );

    const afterVm = buildWave48AlienTileViewModel(state, state.tiles[10][10]);
    check(
      afterVm !== null &&
        afterVm.androidCradle !== null &&
        afterVm.androidCradle.ascendedCount === 1 &&
        afterVm.androidCradle.ascendedNames.includes('Elena') &&
        afterVm.androidCradle.candidates.length === 1,
      'android_cradle updates ascended roster (Elena) and removes ascended colonist from eligible candidates'
    );

    const htmlAfter = renderCardMarkup(state, 10, 10);
    check(
      htmlAfter.includes('data-testid="wave48-android-ascended-roster"') &&
        stripHtmlTags(htmlAfter).includes('Ascended Xeno-Androids: Elena'),
      'android_cradle SSR displays ascended Xeno-Android roster after ascension'
    );
  }

  // =========================================================================
  // 5. Molecular Synth-Kitchen (`synth_kitchen`): 260W & 10 Raw Food -> +14 Meals
  // =========================================================================
  {
    const state = makeTestState(48404, 18);
    clearArea(state, 4, 4, 24, 22);

    state.tiles[8][8].structure = { type: 'zero_point_gen', hp: 260, maxHp: 260 };
    state.tiles[10][10].structure = { type: 'synth_kitchen', hp: 175, maxHp: 175 };
    markGridDirty(state);

    // 5a. Shortfall guard (9 Raw Food < 10)
    state.resources.raw_food = 9;
    state.resources.meal = 3;
    const beforeShort = JSON.stringify(state);
    const shortVm = buildWave48AlienTileViewModel(state, state.tiles[10][10]);
    check(
      shortVm !== null &&
        shortVm.synthKitchen !== null &&
        shortVm.synthKitchen.powerDrawW === 260 &&
        shortVm.synthKitchen.rawFoodCost === WAVE48_SYNTH_KITCHEN_RAW_FOOD_COST &&
        shortVm.synthKitchen.mealsProduced === WAVE48_SYNTH_KITCHEN_MEAL_OUTPUT &&
        shortVm.synthKitchen.canRun === false,
      'synth_kitchen disables Synthesize 14 Meals button when Raw Food is 9 (< 10)'
    );
    const shortRes = executeWave48AlienTileAction(state, state.tiles[10][10], {
      kind: 'synth_kitchen_batch',
    });
    check(
      shortRes.ok === false &&
        shortRes.rawFoodSpent === 0 &&
        shortRes.mealsProduced === 0 &&
        JSON.stringify(state) === beforeShort,
      'synth_kitchen rejects shortfall with strictly ZERO state mutation'
    );

    // 5b. Funded synthesis (15 Raw Food -> 5 Raw Food, 3 Meals -> 17 Meals)
    state.resources.raw_food = 15;
    state.resources.meal = 3;
    const readyHtml = renderCardMarkup(state, 10, 10);
    const readyVisible = stripHtmlTags(readyHtml);
    check(
      readyHtml.includes('data-testid="wave48-synth-kitchen-card"') &&
        readyHtml.includes('data-testid="wave48-synth-meals-btn"') &&
        readyVisible.includes('260W') &&
        readyVisible.includes('Synthesize 14 Meals (-10 Raw Food)') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(readyVisible) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(readyVisible),
      'synth_kitchen SSR renders 260W readout & Synthesize 14 Meals (-10 Raw Food) button cleanly'
    );

    const runRes = executeWave48AlienTileAction(state, state.tiles[10][10], {
      kind: 'synth_kitchen_batch',
    });
    check(
      runRes.ok === true &&
        runRes.rawFoodSpent === 10 &&
        runRes.mealsProduced === 14 &&
        state.resources.raw_food === 5 &&
        state.resources.meal === 17,
      'synth_kitchen paid batch deducts exact 10 Raw Food and produces exact +14 Meals'
    );
  }

  // =========================================================================
  // 6. Zero-Point Reactor (`zero_point_gen`): +5,000W Clean Power, 0 Fuel, Grid Surplus
  // =========================================================================
  {
    const state = makeTestState(48405, 18);
    clearArea(state, 4, 4, 24, 22);

    state.tiles[10][10].structure = { type: 'zero_point_gen', hp: 260, maxHp: 260 };
    state.tiles[10][12].structure = { type: 'xeno_lab', hp: 190, maxHp: 190 };
    markGridDirty(state);

    const snapBefore = JSON.stringify(state);
    const pwrVm = buildTileContextViewModel(state, 10, 10);
    const w48Vm = buildWave48AlienTileViewModel(state, state.tiles[10][10]);
    check(
      JSON.stringify(state) === snapBefore,
      'zero_point_gen ViewModel performs strictly ZERO mutation'
    );
    check(
      pwrVm !== null &&
        pwrVm.kind === 'power' &&
        pwrVm.liveWatts === WAVE48_ZERO_POINT_WATTS &&
        pwrVm.wattageLabel === '+5,000W' &&
        pwrVm.statusBadge === 'Generating',
      'zero_point_gen registers as power tile with +5,000W live output and Generating badge'
    );
    check(
      w48Vm !== null &&
        w48Vm.zeroPointGen !== null &&
        w48Vm.zeroPointGen.liveWatts === 5000 &&
        w48Vm.zeroPointGen.colonyGeneratedW >= 5000 &&
        w48Vm.zeroPointGen.colonyDemandW >= 300 &&
        w48Vm.zeroPointGen.colonyNetSurplusW > 0,
      'zero_point_gen ViewModel reports +5,000W output, colony demand load & positive net grid surplus'
    );

    const html = renderCardMarkup(state, 10, 10);
    const visible = stripHtmlTags(html);
    check(
      html.includes('data-testid="wave48-zero-point-card"') &&
        html.includes('data-testid="wave48-zero-point-grid-summary"') &&
        visible.includes('+5,000W Clean Alien Power') &&
        visible.includes('0 Fuel required') &&
        visible.includes('Surplus') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(visible) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(visible),
      'zero_point_gen SSR renders +5,000W Clean Alien Power, 0 Fuel required & grid surplus cleanly'
    );
  }

  // =========================================================================
  // 7. Self-Healing Bio-Alloy Citadel Wall (`bio_alloy_wall`): HP, +3 HP/s & 75% Cover
  // =========================================================================
  {
    const state = makeTestState(48406, 18);
    clearArea(state, 4, 4, 24, 22);

    state.tiles[10][10].structure = { type: 'bio_alloy_wall', hp: 410, maxHp: 560 };
    markGridDirty(state);

    const snapBefore = JSON.stringify(state);
    const w48Vm = buildWave48AlienTileViewModel(state, state.tiles[10][10]);
    check(
      JSON.stringify(state) === snapBefore,
      'bio_alloy_wall ViewModel performs strictly ZERO mutation'
    );
    check(
      w48Vm !== null &&
        w48Vm.electric === false &&
        w48Vm.bioAlloyWall !== null &&
        w48Vm.bioAlloyWall.hp === 410 &&
        w48Vm.bioAlloyWall.maxHp === 560 &&
        w48Vm.bioAlloyWall.regenRateHpPerSec === WAVE48_BIO_ALLOY_REGEN_HP_PER_SEC &&
        w48Vm.bioAlloyWall.regenActive === true &&
        w48Vm.bioAlloyWall.combatCoverPct === WAVE48_BIO_ALLOY_COVER_PCT,
      'bio_alloy_wall ViewModel reports 410/560 HP, active +3 HP/s self-healing & 75% combat cover'
    );

    const html = renderCardMarkup(state, 10, 10);
    const visible = stripHtmlTags(html);
    check(
      html.includes('data-testid="wave48-bio-alloy-wall-card"') &&
        visible.includes('Self-Healing Bio-Alloy Citadel Wall') &&
        visible.includes('410/560 HP') &&
        visible.includes('+3 HP/s') &&
        visible.includes('75% Combat Cover') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(visible) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(visible),
      'bio_alloy_wall SSR renders Self-Healing Bio-Alloy Citadel Wall, HP, +3 HP/s & 75% Combat Cover cleanly'
    );

    // Fire pauses self-healing
    state.tiles[10][10].fire = 1.2;
    const fireVm = buildWave48AlienTileViewModel(state, state.tiles[10][10]);
    check(
      fireVm !== null &&
        fireVm.bioAlloyWall !== null &&
        fireVm.bioAlloyWall.regenPausedByFire === true &&
        fireVm.bioAlloyWall.regenActive === false,
      'bio_alloy_wall ViewModel pauses self-healing status when wall is on fire'
    );
  }

  // =========================================================================
  // 8. Alien Civilization Marvels (`dream_dome`, `grav_pad`, `phase_gate`)
  // =========================================================================
  {
    const state = makeTestState(48407, 18);
    clearArea(state, 4, 4, 24, 22);

    state.tiles[8][8].structure = { type: 'zero_point_gen', hp: 260, maxHp: 260 };
    state.tiles[10][10].structure = { type: 'dream_dome', hp: 185, maxHp: 185 };
    state.tiles[10][12].structure = { type: 'grav_pad', hp: 220, maxHp: 220 };
    state.tiles[10][14].structure = { type: 'phase_gate', hp: 230, maxHp: 230 };
    markGridDirty(state);

    const perkChecks: Array<{
      x: number;
      type: 'dream_dome' | 'grav_pad' | 'phase_gate';
      watts: number;
      expectedBadge: string;
      expectedPhrase: string;
    }> = [
      {
        x: 10,
        type: 'dream_dome',
        watts: 320,
        expectedBadge: 'Morale Aurora Active',
        expectedPhrase: 'Colony Morale',
      },
      {
        x: 12,
        type: 'grav_pad',
        watts: 250,
        expectedBadge: 'Rapid Skimmer Launch Ready',
        expectedPhrase: 'Strike Launch Speed',
      },
      {
        x: 14,
        type: 'phase_gate',
        watts: 400,
        expectedBadge: 'Instant Logistics Online',
        expectedPhrase: 'Instant Logistics',
      },
    ];

    for (const item of perkChecks) {
      const before = JSON.stringify(state);
      const vm = buildWave48AlienTileViewModel(state, state.tiles[10][item.x]);
      check(
        JSON.stringify(state) === before,
        `${item.type} ViewModel performs strictly ZERO mutation`
      );
      check(
        vm !== null &&
          vm.civilizationPerk !== null &&
          vm.civilizationPerk.structureType === item.type &&
          vm.civilizationPerk.powerDrawW === item.watts &&
          vm.civilizationPerk.perkStatusBadge === item.expectedBadge,
        `${item.type} ViewModel reports ${item.watts}W power and ${item.expectedBadge}`
      );
      const html = renderCardMarkup(state, item.x, 10);
      const visible = stripHtmlTags(html);
      check(
        html.includes('data-testid="wave48-civ-perk-card"') &&
          visible.includes(item.expectedBadge) &&
          visible.includes(item.expectedPhrase) &&
          !FORBIDDEN_NON_ENGLISH_UI.test(visible) &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(visible),
        `${item.type} SSR renders civilization perk card (${item.expectedBadge}) with zero snake_case leaks`
      );
    }
  }

  // =========================================================================
  // 9. Indoor Children's Schoolhouse & Playroom (`school_desk`)
  // =========================================================================
  {
    const state = makeTestState(48408, 18);
    clearArea(state, 4, 4, 24, 22);

    // Enclose a 5x4 indoor schoolhouse room with walls + door
    buildEnclosedRoom(state, 8, 8, 12, 11, 'wood_wall');
    state.tiles[9][10].structure = { type: 'school_desk', hp: 110, maxHp: 110 };
    // Also place an outdoor school_desk to verify outdoor shelter detection
    state.tiles[16][16].structure = { type: 'school_desk', hp: 110, maxHp: 110 };
    markGridDirty(state);

    state.livingExpansion = {
      dynastyInnov: {
        v: 1,
        d: 18,
        lb: 14,
        tw: 1,
        tg: 0,
        tb: 0,
        m: [],
        c: [
          {
            id: 'kid-sora',
            n: 'Sora',
            pa: 'Elena',
            pb: 'Marcus',
            bd: 14,
            st: 1,
            sc: 40,
            tr: 'Curious',
            ac: 3,
          },
          {
            id: 'kid-mina',
            n: 'Mina',
            pa: 'Elena',
            pb: 'Marcus',
            bd: 12,
            st: 2,
            sc: 65,
            tr: 'Nimble',
            ac: 0,
          },
        ],
        i: [],
      },
    };

    // 9a. Indoor shelter + named children list + Silver shortfall guard (9 Silver < 10)
    state.resources.silver = 9;
    const beforeShort = JSON.stringify(state);
    const indoorVm = buildWave48AlienTileViewModel(state, state.tiles[9][10]);
    const outdoorVm = buildWave48AlienTileViewModel(state, state.tiles[16][16]);
    check(
      JSON.stringify(state) === beforeShort,
      'school_desk ViewModel performs strictly ZERO mutation'
    );
    check(
      indoorVm !== null &&
        indoorVm.electric === false &&
        indoorVm.schoolhouse !== null &&
        indoorVm.schoolhouse.indoors === true &&
        indoorVm.schoolhouse.shelterBadge === 'Indoor Sheltered' &&
        indoorVm.schoolhouse.children.length === 2 &&
        indoorVm.schoolhouse.children[0].summaryLabel === 'Sora · Child · 4d to adult' &&
        indoorVm.schoolhouse.children[1].summaryLabel === 'Mina · Apprentice · 2d to adult' &&
        indoorVm.schoolhouse.canSupplySlates === false,
      'Indoor school_desk lists Sora · Child · 4d to adult & Mina · Apprentice · 2d to adult and disables slates on 9 Silver'
    );
    check(
      outdoorVm !== null &&
        outdoorVm.schoolhouse !== null &&
        outdoorVm.schoolhouse.indoors === false &&
        outdoorVm.schoolhouse.shelterBadge === 'Outdoors (Build Walls & Door)',
      'Outdoor school_desk clearly reports outdoors shelter status'
    );

    const shortSlateRes = executeWave48AlienTileAction(state, state.tiles[9][10], {
      kind: 'supply_study_slates',
    });
    check(
      shortSlateRes.ok === false &&
        shortSlateRes.silverSpent === 0 &&
        JSON.stringify(state) === beforeShort,
      'Supply Study Slates rejects 9 Silver shortfall with strictly ZERO state mutation'
    );

    // 9b. Funded Supply Study Slates (-10 Silver -> +12% Schooling)
    state.resources.silver = 25;
    const readyHtml = renderCardMarkup(state, 10, 9, true);
    const readyVisible = stripHtmlTags(readyHtml);
    check(
      readyHtml.includes('data-testid="wave48-schoolhouse-card"') &&
        readyHtml.includes('data-testid="wave48-schoolhouse-shelter-badge"') &&
        readyHtml.includes('data-testid="wave48-supply-slates-btn"') &&
        readyVisible.includes("Indoor Children's Schoolhouse & Playroom") &&
        readyVisible.includes('Indoor Sheltered') &&
        readyVisible.includes('Sora · Child · 4d to adult') &&
        readyVisible.includes('Supply Study Slates (-10 Silver → +12% Schooling)') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(readyVisible) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(readyVisible),
      'school_desk SSR renders Indoor Schoolhouse, Sora · Child · 4d to adult, shelter badge & Study Slates button cleanly'
    );

    const slateRes = executeWave48AlienTileAction(state, state.tiles[9][10], {
      kind: 'supply_study_slates',
    });
    check(
      slateRes.ok === true &&
        slateRes.silverSpent === WAVE48_STUDY_SLATES_SILVER_COST &&
        slateRes.schoolingGainPct === WAVE48_STUDY_SLATES_SCHOOLING_GAIN &&
        slateRes.affectedChildrenCount === 2 &&
        state.resources.silver === 15,
      'Supply Study Slates deducts exact 10 Silver (25 -> 15) and boosts schooling for both enrolled children'
    );

    const boostedVm = buildWave48AlienTileViewModel(state, state.tiles[9][10]);
    check(
      boostedVm !== null &&
        boostedVm.schoolhouse !== null &&
        boostedVm.schoolhouse.children[0].schoolingPct === 52 &&
        boostedVm.schoolhouse.children[1].schoolingPct === 77,
      'Supply Study Slates advances Sora (40% -> 52%) and Mina (65% -> 77%) by exact +12% Schooling'
    );

    // 9c. Non-Wave-48 tiles return null from buildWave48AlienTileViewModel
    state.tiles[14][14].structure = { type: 'bed', hp: 100, maxHp: 100 };
    check(
      buildWave48AlienTileViewModel(state, state.tiles[14][14]) === null &&
        buildWave48AlienTileViewModel(state, state.tiles[15][15]) === null,
      'buildWave48AlienTileViewModel returns null for legacy plain beds and empty ground tiles'
    );
  }

  // =========================================================================
  // 10. Static Guardrails: 0 liveRuntimeBridge, 0 Math.random, >=44px, disabled contrast, English
  // =========================================================================
  {
    const buildIconPath = path.resolve(process.cwd(), 'src', 'components', 'BuildIcon.tsx');
    const tileCardPath = path.resolve(process.cwd(), 'src', 'components', 'TileContextCard.tsx');
    const buildIconSrc = fs.readFileSync(buildIconPath, 'utf8');
    const tileCardSrc = fs.readFileSync(tileCardPath, 'utf8');
    const forbiddenBridgeToken = 'liveRuntime' + 'Bridge';
    const forbiddenRngToken = 'Math' + '.random';

    check(
      !buildIconSrc.includes(forbiddenBridgeToken) && !tileCardSrc.includes(forbiddenBridgeToken),
      'BuildIcon.tsx and TileContextCard.tsx contain ZERO liveRuntimeBridge imports or references'
    );
    check(
      !buildIconSrc.includes(forbiddenRngToken) && !tileCardSrc.includes(forbiddenRngToken),
      'BuildIcon.tsx and TileContextCard.tsx contain ZERO Math.random calls'
    );
    check(
      tileCardSrc.includes('flex-col sm:flex-row') &&
        tileCardSrc.includes('max-w-[min(374px,calc(100vw-16px))]') &&
        tileCardSrc.includes('max-w-[min(560px,calc(100vw-84px))]'),
      'TileContextCard.tsx enforces 390x844 & 844x390 responsive layout guardrails'
    );

    const allButtons = extractJsxButtonOpenTags(tileCardSrc);
    check(allButtons.length >= 18, `Audited all TileContextCard buttons (${allButtons.length})`);
    for (let i = 0; i < allButtons.length; i += 1) {
      check(
        allButtons[i].includes('min-h-[44px]') || allButtons[i].includes('h-11'),
        `TileContextCard button #${i + 1} enforces >= 44px tap target`
      );
      if (allButtons[i].includes('disabled=')) {
        check(
          allButtons[i].includes('disabled:text-slate-400'),
          `TileContextCard disabled button #${i + 1} enforces disabled:text-slate-400`
        );
      }
    }

    const strippedTile = tileCardSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const strippedIcons = buildIconSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(strippedTile) && !FORBIDDEN_NON_ENGLISH_UI.test(strippedIcons),
      'BuildIcon.tsx and TileContextCard.tsx remain 100% English'
    );
  }

  const summary =
    `Wave 48 Track 4 Alien Build Icons & 1-Tap Tile Inspector UI verified (${assertions} assertions): ` +
    'all 10 bespoke BuildIcon SVGs (xeno_lab, xeno_forge, android_cradle, synth_kitchen, zero_point_gen, bio_alloy_wall, dream_dome, grav_pad, phase_gate, school_desk), ' +
    'pure zero-mutation buildWave48AlienTileViewModel + paid zero-freebie executeWave48AlienTileAction ' +
    '(Alien Arsenal forging, Xeno-Android ascension, Synth-Kitchen 10 Raw Food -> 14 Meals, +5,000W Zero-Point power readout, +3 HP/s 75%-cover Bio-Alloy Wall, Alien Civilization Perks, Indoor Schoolhouse & Study Slates -10 Silver -> +12% Schooling), ' +
    'SSR via react-dom/server.browser, 390x844 & 844x390 responsive layout, >=44px tap targets, disabled:text-slate-400, 100% English, 0 raw snake_case & 0 bridge imports.';

  return {
    passed: true,
    assertions,
    summary,
  };
}

export const runAllTests = runWave48AlienBuildTileUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave48AlienBuildTileUi.test.ts')
) {
  const res = runWave48AlienBuildTileUiTests();
  console.log(`PASS wave48AlienBuildTileUi (${res.assertions} assertions): ${res.summary}`);
  process.exit(0);
}
