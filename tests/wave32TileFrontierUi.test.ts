import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  TileContextCard,
  buildTileContextViewModel,
  buildWave32TileFrontierSummary,
  executeWave32WallTierUp,
  type FrontierTileContextViewModel,
} from '../src/components/TileContextCard';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState, Structure } from '../src/game/types';

function makeTestState(colonyName: string, seed: number): GameState {
  const s = runWithClock({ rng: seed, sequence: 32, remainder: 0 }, () =>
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
  s.day = 12;
  s.hour = 12;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e7 };
  return s;
}

export interface Wave32TileFrontierUiTestReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:kampung|penduduk|makanan|kayu|batu|baja|serangan|tidur|bangun|perisai)\b)/i;

const RAW_SNAKE_CASE_ID_PATTERN =
  /\b(?:wood_wall|stone_wall|steel_wall|plasteel_wall|hospital_bed|med_bed|vitals_monitor|multi_analyzer|river_skiff|fishing_pier|spike_trap|mortar_battery|mini_turret|autocannon_turret|uranium_slug_turret|firefoam_turret|rocketswarm_launcher|ied_he|ied_emp|ied_firefoam|ied_incendiary|ied_smoke|raw_food)\b/;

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

function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function clearArea(state: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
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
}

function renderCardMarkup(state: GameState, tx: number, ty: number): string {
  return renderToStaticMarkup(
    React.createElement(TileContextCard, {
      state,
      tx,
      ty,
      onClose: () => {},
      onOpenDepotLedger: () => {},
      onDeconstruct: () => {},
      onLaunchStarship: () => {},
    })
  );
}

export async function runWave32TileFrontierUiTests(): Promise<Wave32TileFrontierUiTestReport> {
  let assertions = 0;
  const check = (cond: boolean, label: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 32 Tile Frontier UI assertion failed: ${label}`);
    }
  };

  // =========================================================================
  // 1. Layered Defense Readout: 55% Sandbag vs 75% Wall Corner-Peek,
  //    Turret Blast-Spacing Safety (Unsafe vs Blast-Wall Shielded vs Spaced),
  //    and IED / Mortar Readiness + Strictly Zero Mutation
  // =========================================================================
  {
    const state = makeTestState('Frontier Bastion', 3201);
    clearArea(state, 4, 4, 20, 20);

    // Wall corner-peek emplacement: stone_wall at (10,10) with open firing lane beside it
    state.tiles[10][10].structure = { type: 'stone_wall', hp: 340, maxHp: 340 };
    // Sandbag at (11,10)
    state.tiles[10][11].structure = { type: 'sandbag', hp: 90, maxHp: 90 };
    // Two explosive turrets 2 tiles apart WITHOUT blast wall between them -> Chain-Blast Risk
    state.tiles[14][8].structure = { type: 'turret', hp: 160, maxHp: 160 };
    state.tiles[14][10].structure = { type: 'turret', hp: 160, maxHp: 160 };
    // Mortar & Spike Trap
    state.tiles[16][8].structure = { type: 'mortar', hp: 180, maxHp: 180 };
    state.tiles[12][10].structure = { type: 'spike_trap', hp: 60, maxHp: 60 };

    const beforeJson = JSON.stringify(state);
    const wallSummary = buildWave32TileFrontierSummary(state, 10, 10);
    const sandbagSummary = buildWave32TileFrontierSummary(state, 11, 10);
    const turretSummary = buildWave32TileFrontierSummary(state, 8, 14);
    const mortarSummary = buildWave32TileFrontierSummary(state, 8, 16);
    const afterJson = JSON.stringify(state);

    check(
      beforeJson === afterJson,
      'buildWave32TileFrontierSummary performs strictly ZERO mutation across walls, sandbags, turrets, and mortars'
    );

    check(wallSummary !== null && wallSummary.layeredDefense !== null, 'Stone wall resolves Layered Defense readout');
    check(
      wallSummary!.layeredDefense!.sandbagCoverPct === 55 &&
        wallSummary!.layeredDefense!.wallCornerPeekCoverPct === 75 &&
        wallSummary!.layeredDefense!.hasCornerPeekLane === true &&
        wallSummary!.layeredDefense!.tileCoverPct === 75 &&
        wallSummary!.layeredDefense!.isBlastWall === true,
      'Stone wall reports 55% sandbag vs 75% wall corner-peek cover and blast-wall protection'
    );

    check(sandbagSummary !== null && sandbagSummary.layeredDefense !== null, 'Sandbag resolves Layered Defense readout');
    check(
      sandbagSummary!.layeredDefense!.tileCoverPct === 55 &&
        sandbagSummary!.layeredDefense!.coverComparisonLabel.includes('55%') &&
        sandbagSummary!.layeredDefense!.coverComparisonLabel.includes('75%'),
      'Sandbag reports 55% cover and 55% vs 75% comparison label'
    );

    check(turretSummary !== null && turretSummary.layeredDefense !== null, 'Turret resolves Layered Defense readout');
    check(
      turretSummary!.layeredDefense!.blastSpacingSafe === false &&
        turretSummary!.layeredDefense!.blastSpacingBadge === 'Chain-Blast Risk' &&
        turretSummary!.layeredDefense!.unsafeTurretPairCount === 1,
      'Unshielded turrets 2 tiles apart flag Chain-Blast Risk'
    );
    check(
      turretSummary!.layeredDefense!.mortarReady === true &&
        turretSummary!.layeredDefense!.mortarCount >= 1 &&
        turretSummary!.layeredDefense!.iedReady === true &&
        turretSummary!.layeredDefense!.trapAndIedCount >= 1,
      'Layered Defense readout detects active Mortar Battery and Spike Trap/IED emplacements'
    );
    check(
      mortarSummary !== null &&
        mortarSummary.layeredDefense !== null &&
        mortarSummary.layeredDefense.mortarReadinessLabel.includes('0W'),
      'Mortar Battery readout highlights 0W Solar-Flare safe indirect artillery'
    );

    // Insert a stone_wall blast wall between (8,14) and (10,14) at (9,14) -> Blast-Spacing Safe!
    state.tiles[14][9].structure = { type: 'stone_wall', hp: 340, maxHp: 340 };
    const shieldedTurretSummary = buildWave32TileFrontierSummary(state, 8, 14);
    check(
      shieldedTurretSummary !== null &&
        shieldedTurretSummary.layeredDefense !== null &&
        shieldedTurretSummary.layeredDefense.blastSpacingSafe === true &&
        shieldedTurretSummary.layeredDefense.blastSpacingBadge === 'Blast-Spacing Safe' &&
        shieldedTurretSummary.layeredDefense.shieldedTurretPairCount === 1,
      'Inserting a Stone Blast Wall between close turrets flips safety to Blast-Spacing Safe'
    );

    // SSR markup check for turret & sandbag
    const turretHtml = renderCardMarkup(state, 8, 14);
    check(
      turretHtml.includes('data-testid="tile-context-layered-defense"') &&
        turretHtml.includes('55% Sandbag vs 75% Wall Corner-Peek') &&
        turretHtml.includes('Blast-Spacing Safe') &&
        turretHtml.includes('data-testid="tile-context-ied-mortar-readiness"'),
      'TileContextCard SSR renders Layered Defense readout, 55% vs 75% cover, blast spacing & IED/Mortar readiness'
    );
    check(
      !RAW_SNAKE_CASE_ID_PATTERN.test(stripHtmlTags(turretHtml)),
      'Rendered turret TileContextCard text contains zero raw snake_case IDs'
    );
  }

  // =========================================================================
  // 2. 1-Tap Architectural Wall Tier-Up (Wood -> Stone Masonry -> Steel Citadel)
  //    Exact Stone / Steel / Component costs & Shortfall Guards (Zero Freebies!)
  // =========================================================================
  {
    const state = makeTestState('Masonry Citadel', 3202);
    clearArea(state, 5, 5, 15, 15);
    state.tiles[8][8].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };

    // 2a. Shortfall guard: 5 Stone (< 6 Stone required) -> blocked, zero mutation!
    state.resources.stone = 5;
    state.resources.steel = 0;
    state.resources.component = 0;

    const beforeBlocked = JSON.stringify(state);
    const blockedSummary = buildWave32TileFrontierSummary(state, 8, 8);
    check(
      blockedSummary !== null &&
        blockedSummary.wallTierUp !== null &&
        blockedSummary.wallTierUp.currentTier === 1 &&
        blockedSummary.wallTierUp.targetTier === 2 &&
        blockedSummary.wallTierUp.actionLabel === 'Wood → Stone Masonry' &&
        blockedSummary.wallTierUp.cost.stone === 6 &&
        blockedSummary.wallTierUp.canUpgrade === false &&
        blockedSummary.wallTierUp.shortfall.stone === 1 &&
        Boolean(blockedSummary.wallTierUp.disabledReason?.includes('1 Stone')),
      'Wood wall with 5 Stone reports exact 6 Stone cost, shortfall of 1 Stone, and disabled upgrade'
    );

    const blockedExec = executeWave32WallTierUp(state, 8, 8);
    check(
      blockedExec.ok === false &&
        blockedExec.shortfall.stone === 1 &&
        JSON.stringify(state) === beforeBlocked,
      'executeWave32WallTierUp refuses freebies and leaves state untouched on Stone shortfall'
    );

    // SSR renders disabled upgrade button with disabled:text-slate-400
    const blockedHtml = renderCardMarkup(state, 8, 8);
    check(
      blockedHtml.includes('data-testid="tile-context-wall-tier-up-btn"') &&
        blockedHtml.includes('disabled=""') &&
        blockedHtml.includes('Wood → Stone Masonry (6 Stone)'),
      'TileContextCard SSR renders disabled Wood → Stone Masonry button with exact 6 Stone cost'
    );

    // 2b. Fund 10 Stone -> upgrade Wood -> Stone Masonry debits exactly 6 Stone!
    state.resources.stone = 10;
    const readyWoodVm = buildTileContextViewModel(state, 8, 8) as FrontierTileContextViewModel;
    check(
      readyWoodVm !== null &&
        readyWoodVm.kind === 'frontier' &&
        readyWoodVm.frontier.wallTierUp?.canUpgrade === true,
      'Wood wall with 10 Stone enables 1-tap Wood → Stone Masonry upgrade'
    );

    const tier2Res = executeWave32WallTierUp(state, 8, 8);
    check(
      tier2Res.ok === true &&
        tier2Res.from === 'wood_wall' &&
        tier2Res.to === 'stone_wall' &&
        tier2Res.costPaid.stone === 6 &&
        state.resources.stone === 4 &&
        state.tiles[8][8].structure?.type === 'stone_wall' &&
        (state.tiles[8][8].structure?.maxHp ?? 0) >= 340,
      'Wood → Stone Masonry debits exactly 6 Stone (10 -> 4) and upgrades structure to stone_wall (340 HP)'
    );

    // 2c. Stone -> Reinforced Steel Citadel shortfall guard (needs 10 Steel + 1 Component)
    state.resources.steel = 10;
    state.resources.component = 0;
    const beforeSteelBlocked = JSON.stringify(state);
    const stoneBlockedSummary = buildWave32TileFrontierSummary(state, 8, 8);
    check(
      stoneBlockedSummary !== null &&
        stoneBlockedSummary.wallTierUp !== null &&
        stoneBlockedSummary.wallTierUp.currentTier === 2 &&
        stoneBlockedSummary.wallTierUp.targetTier === 3 &&
        stoneBlockedSummary.wallTierUp.actionLabel === 'Stone → Reinforced Steel Citadel' &&
        stoneBlockedSummary.wallTierUp.cost.steel === 10 &&
        stoneBlockedSummary.wallTierUp.cost.component === 1 &&
        stoneBlockedSummary.wallTierUp.canUpgrade === false &&
        stoneBlockedSummary.wallTierUp.shortfall.component === 1,
      'Stone wall with 10 Steel and 0 Component enforces exact Component shortfall guard'
    );
    const steelBlockedExec = executeWave32WallTierUp(state, 8, 8);
    check(
      steelBlockedExec.ok === false && JSON.stringify(state) === beforeSteelBlocked,
      'executeWave32WallTierUp refuses Tier 3 upgrade with 0 Component and leaves Steel untouched'
    );

    // 2d. Fund 15 Steel + 2 Components -> upgrade Stone -> Reinforced Steel Citadel debits 10 Steel + 1 Component!
    state.resources.steel = 15;
    state.resources.component = 2;
    const tier3Res = executeWave32WallTierUp(state, 8, 8);
    check(
      tier3Res.ok === true &&
        tier3Res.from === 'stone_wall' &&
        tier3Res.to === 'steel_citadel' &&
        tier3Res.costPaid.steel === 10 &&
        tier3Res.costPaid.component === 1 &&
        state.resources.steel === 5 &&
        state.resources.component === 1 &&
        state.tiles[8][8].structure?.qualityTitle === 'Reinforced Steel Citadel' &&
        (state.tiles[8][8].structure?.maxHp ?? 0) >= 540,
      'Stone → Reinforced Steel Citadel debits exactly 10 Steel + 1 Component and reaches 540 HP Tier 3'
    );

    // 2e. Max-tier wall reports isMaxTier === true and refuses duplicate debit
    const maxSummary = buildWave32TileFrontierSummary(state, 8, 8);
    check(
      maxSummary !== null &&
        maxSummary.wallTierUp !== null &&
        maxSummary.wallTierUp.currentTier === 3 &&
        maxSummary.wallTierUp.isMaxTier === true &&
        maxSummary.wallTierUp.canUpgrade === false,
      'Reinforced Steel Citadel wall reports Tier 3 max tier with no further upgrade button'
    );
    const maxHtml = renderCardMarkup(state, 8, 8);
    check(
      maxHtml.includes('Reinforced Steel Citadel') &&
        !maxHtml.includes('data-testid="tile-context-wall-tier-up-btn"') &&
        !RAW_SNAKE_CASE_ID_PATTERN.test(stripHtmlTags(maxHtml)),
      'Max-tier Citadel wall SSR omits upgrade button and contains zero raw snake_case IDs'
    );
  }

  // =========================================================================
  // 3. Hospital Bed / Med Bed Mandatory Bed Rest Recovery Readout
  //    (hospital_bed / med_bed + nearby vitals_monitor / multi_analyzer)
  // =========================================================================
  {
    const state = makeTestState('Bionic Clinic', 3203);
    clearArea(state, 5, 5, 15, 15);
    if (state.pawns[0]) {
      state.pawns[0].skills.medical = 10;
    }

    // Med Bed alone -> 1.45x untended Bed Rest speed
    state.tiles[10][10].structure = { type: 'med_bed', hp: 120, maxHp: 120 };
    const beforeMed = JSON.stringify(state);
    const soloMed = buildWave32TileFrontierSummary(state, 10, 10);
    check(beforeMed === JSON.stringify(state), 'Hospital/Med Bed inspection performs strictly zero mutation');
    check(
      soloMed !== null &&
        soloMed.medicalBedRest !== null &&
        soloMed.medicalBedRest.isHospitalGrade === true &&
        soloMed.medicalBedRest.hasVitalsMonitorLink === false &&
        Math.abs(soloMed.medicalBedRest.untendedMultiplier - 1.45) < 0.001 &&
        soloMed.medicalBedRest.vitalsMonitorHint !== null,
      'Med Bed without nearby monitor reports 1.45x Bed Rest speed and Vitals Monitor hint'
    );

    // Place Multi-Analyzer within 2 tiles -> 1.45 * 1.2 = 1.74x Bed Rest speed!
    state.tiles[10][11].structure = { type: 'multi_analyzer', hp: 140, maxHp: 140 };
    const linkedMed = buildWave32TileFrontierSummary(state, 10, 10);
    check(
      linkedMed !== null &&
        linkedMed.medicalBedRest !== null &&
        linkedMed.medicalBedRest.hasVitalsMonitorLink === true &&
        Math.abs(linkedMed.medicalBedRest.untendedMultiplier - 1.74) < 0.001 &&
        linkedMed.medicalBedRest.tendedMultiplier > linkedMed.medicalBedRest.untendedMultiplier &&
        linkedMed.medicalBedRest.linkedDeviceLabel.includes('Multi-Analyzer') &&
        linkedMed.medicalBedRest.vitalsMonitorHint === null,
      'Med Bed with nearby Multi-Analyzer boosts Bed Rest multiplier to 1.74x and shows linked device'
    );

    // Also test explicit hospital_bed + vitals_monitor structure types (Wave 31/33 live clinic)
    state.tiles[12][10].structure = {
      type: 'hospital_bed' as unknown as Structure['type'],
      hp: 150,
      maxHp: 150,
    };
    state.tiles[12][11].structure = {
      type: 'vitals_monitor' as unknown as Structure['type'],
      hp: 100,
      maxHp: 100,
    };
    const hospitalSummary = buildWave32TileFrontierSummary(state, 10, 12);
    check(
      hospitalSummary !== null &&
        hospitalSummary.medicalBedRest !== null &&
        hospitalSummary.medicalBedRest.bedLabel === 'Hospital Bed' &&
        hospitalSummary.medicalBedRest.hasVitalsMonitorLink === true &&
        hospitalSummary.medicalBedRest.linkedDeviceLabel.includes('Vitals Monitor') &&
        Math.abs(hospitalSummary.medicalBedRest.untendedMultiplier - 1.74) < 0.001,
      'Hospital Bed with nearby Vitals Monitor reports 1.74x Bed Rest recovery multiplier'
    );

    const hospitalHtml = renderCardMarkup(state, 10, 12);
    check(
      hospitalHtml.includes('data-testid="tile-context-medical-bed-rest"') &&
        hospitalHtml.includes('1.74x Bed Rest') &&
        hospitalHtml.includes('Vitals Monitor Linked (+20%)') &&
        !RAW_SNAKE_CASE_ID_PATTERN.test(stripHtmlTags(hospitalHtml)),
      'TileContextCard SSR renders Hospital Bed recovery readout cleanly with zero raw snake_case IDs'
    );
  }

  // =========================================================================
  // 4. Riverbank Fishing Pier (+40% Catch) & River Skiff Launch Readiness
  // =========================================================================
  {
    const state = makeTestState('River Landing', 3204);
    clearArea(state, 4, 4, 14, 14);
    state.season = 'summer';
    state.tiles[9][9].terrain = 'water';
    // (8,9) is riverbank land adjacent to water at (9,9)
    state.resources.wood = 60;
    state.resources.steel = 15;

    const beforeRiver = JSON.stringify(state);
    const riverSummary = buildWave32TileFrontierSummary(state, 8, 9);
    const inlandSummary = buildWave32TileFrontierSummary(state, 5, 5);
    check(beforeRiver === JSON.stringify(state), 'Riverbank inspection performs strictly zero mutation');

    check(
      inlandSummary !== null &&
        inlandSummary.hasFrontierContext === false &&
        buildTileContextViewModel(state, 5, 5) === null,
      'Plain inland grass tile has no frontier context and buildTileContextViewModel still returns null'
    );

    check(
      riverSummary !== null &&
        riverSummary.hasFrontierContext === true &&
        riverSummary.riverbankFrontier !== null &&
        riverSummary.riverbankFrontier.isRiverbank === true &&
        riverSummary.riverbankFrontier.fishingPierBonusPct === 40 &&
        riverSummary.riverbankFrontier.pierCatchPerDay > riverSummary.riverbankFrontier.baseCatchPerDay &&
        riverSummary.riverbankFrontier.canAffordPier === true &&
        riverSummary.riverbankFrontier.riverSkiffReady === true &&
        riverSummary.riverbankFrontier.riverSkiffName === 'River Skiff' &&
        riverSummary.riverbankFrontier.riverSkiffSpeedMult === 1.5,
      'Riverbank tile reports Fishing Pier (+40% catch) and River Skiff launch readiness (1.5x speed, 0 fuel)'
    );

    // Low wood -> Fishing Pier and River Skiff show exact required cost
    state.resources.wood = 10;
    state.resources.steel = 2;
    const lowRiverSummary = buildWave32TileFrontierSummary(state, 8, 9);
    check(
      lowRiverSummary !== null &&
        lowRiverSummary.riverbankFrontier !== null &&
        lowRiverSummary.riverbankFrontier.canAffordPier === false &&
        lowRiverSummary.riverbankFrontier.riverSkiffReady === false &&
        lowRiverSummary.riverbankFrontier.riverSkiffCostLabel === '45 Wood, 8 Steel',
      'Riverbank tile accurately gates Fishing Pier and River Skiff readiness on real Wood + Steel stock'
    );

    const riverHtml = renderCardMarkup(state, 8, 9);
    check(
      riverHtml.includes('data-testid="tile-context-riverbank-frontier"') &&
        riverHtml.includes('+40% Pier Catch') &&
        riverHtml.includes('River Skiff') &&
        !RAW_SNAKE_CASE_ID_PATTERN.test(stripHtmlTags(riverHtml)),
      'TileContextCard SSR renders Riverbank Fishing Pier & River Skiff hint with zero raw snake_case IDs'
    );

    // Sparse / out-of-bounds safety
    check(
      buildWave32TileFrontierSummary(state, -1, 0) === null &&
        buildWave32TileFrontierSummary(state, 999, 999) === null &&
        buildWave32TileFrontierSummary({} as unknown as GameState, 0, 0) === null,
      'buildWave32TileFrontierSummary safely returns null for out-of-bounds and sparse legacy states'
    );
  }

  // =========================================================================
  // 5. Static UI Contract: Pure Module Imports, >= 44px Tap Targets,
  //    disabled:text-slate-400, 390x844 Zero-Overflow & 100% English
  // =========================================================================
  {
    const tileCardPath = path.resolve(process.cwd(), 'src', 'components', 'TileContextCard.tsx');
    const tileCardSrc = fs.readFileSync(tileCardPath, 'utf8');

    check(
      tileCardSrc.includes("from '../game/systems/layeredDefense'") &&
        tileCardSrc.includes("from '../game/systems/architecturalEvolution'") &&
        tileCardSrc.includes("from '../game/systems/prostheticsBionics'") &&
        tileCardSrc.includes("from '../game/systems/frontierTransport'"),
      'TileContextCard.tsx imports pure helpers from all 4 Wave 32 frontier system modules'
    );

    check(
      tileCardSrc.includes('export function buildWave32TileFrontierSummary(') &&
        tileCardSrc.includes('export function executeWave32WallTierUp(') &&
        tileCardSrc.includes('max-w-[min(374px,calc(100vw-16px))]'),
      'TileContextCard.tsx exports buildWave32TileFrontierSummary, executeWave32WallTierUp & keeps 390px-safe width'
    );

    const tileButtons = extractJsxButtonOpenTags(tileCardSrc);
    check(tileButtons.length >= 10, `TileContextCard interactive buttons audited (${tileButtons.length})`);
    for (let i = 0; i < tileButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(tileButtons[i]),
        `TileContextCard button #${i + 1} enforces >= 44px tap height`
      );
      if (tileButtons[i].includes('disabled=')) {
        check(
          tileButtons[i].includes('disabled:text-slate-400'),
          `TileContextCard disabled button #${i + 1} enforces disabled:text-slate-400`
        );
      }
    }

    const stripped = tileCardSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), 'TileContextCard.tsx remains 100% English');
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 32 Track 4 Tile Frontier UI verified (${assertions} assertions): Layered Defense (55% sandbag vs 75% wall corner-peek, turret blast-spacing safety, IED/Mortar readiness), 1-tap paid Wall Tier-Up (Wood -> Stone Masonry 6 Stone & Stone -> Reinforced Steel Citadel 10 Steel + 1 Component with shortfall guards), Hospital/Med Bed mandatory Bed Rest multipliers (+20% Vitals Monitor/Multi-Analyzer link), Riverbank Fishing Pier (+40% catch) & River Skiff readiness, zero mutation, >=44px tap targets, disabled:text-slate-400, 390x844 zero-overflow, 100% English & zero raw snake_case IDs.`,
  };
}

export const runAllTests = runWave32TileFrontierUiTests;
