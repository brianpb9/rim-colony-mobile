import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  TileContextCard,
  WAVE42_SANDBAG_COST,
  WAVE42_WALL_REINFORCE_COST,
  buildTileContextViewModel,
  buildWave42TileDistrictFortViewModel,
  buildWave42TileFortificationAction,
} from '../src/components/TileContextCard';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  SIEGE_SANDBAG_COVER_PCT,
  createInitialStrategicSiegeState,
  launchStrategicRaid,
  serializeStrategicSiegeState,
} from '../src/game/systems/strategicSiegeAi';
import type { GameState } from '../src/game/types';

export interface Wave42TileDistrictUiTestReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

type StateWithWave42Living = GameState & {
  livingExpansion?: {
    cityQuarters?: unknown;
    strategicSiege?: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:kampung|penduduk|makanan|kayu|batu|baja|serangan|tidur|bangun|perisai|pilih|batal|simpan|lanjutkan|kembali)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:residential_estate|industrial_forge|biotech_research|fortified_bastion|frontier_outpost|district_town|regional_city|citadel_metropolis|direct_assault|wall_sapper|mortar_siege|drop_pod_breacher|sapping_wall|breaching_drop|counter_battered|wall_reinforce|wood_wall|stone_wall|steel_wall|plasteel_wall|raw_food)\b/;

function makeTestState(colonyName: string, seed: number, day = 15): StateWithWave42Living {
  const s = runWithClock({ rng: seed, sequence: 42, remainder: 0 }, () =>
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
  ) as StateWithWave42Living;
  s.day = day;
  s.hour = 12;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e7 };
  return s;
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
  markGridDirty(state);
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

export async function runWave42TileDistrictUiTests(): Promise<Wave42TileDistrictUiTestReport> {
  let assertions = 0;
  const check = (cond: boolean, label: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 42 Tile District UI assertion failed: ${label}`);
    }
  };

  // =========================================================================
  // 1. Named City Quarter Identification (Snapshot & Passive Evaluation)
  //    + Frontier Outskirts + Strictly Zero Mutation
  // =========================================================================
  {
    const state = makeTestState('Bastion Reach', 4201, 16);
    clearArea(state, 2, 2, 28, 22);

    // Seed structures across all 4 quarters
    state.tiles[6][6].structure = { type: 'bed', hp: 100, maxHp: 100 };
    state.tiles[6][7].structure = { type: 'shelf', hp: 100, maxHp: 100 };
    state.tiles[10][10].structure = { type: 'forge', hp: 140, maxHp: 140 };
    state.tiles[10][18].structure = { type: 'research_bench', hp: 120, maxHp: 120 };
    state.tiles[16][10].structure = { type: 'stone_wall', hp: 340, maxHp: 340 };
    markGridDirty(state);

    // 1a. Passive evaluation fallback (no livingExpansion.cityQuarters)
    const beforePassive = JSON.stringify(state);
    const resVm = buildWave42TileDistrictFortViewModel(state, 7, 6);
    const indVm = buildWave42TileDistrictFortViewModel(state, 10, 10);
    const bioVm = buildWave42TileDistrictFortViewModel(state, 18, 10);
    const basVm = buildWave42TileDistrictFortViewModel(state, 10, 16);
    const outVm = buildWave42TileDistrictFortViewModel(state, 27, 21);
    const afterPassive = JSON.stringify(state);

    check(
      beforePassive === afterPassive,
      'buildWave42TileDistrictFortViewModel performs strictly ZERO mutation during passive evaluation'
    );
    check(
      resVm !== null &&
        resVm.quarterId === 'residential_estate' &&
        resVm.quarterName === 'Residential Estate Quarter' &&
        resVm.quarterSource === 'evaluated' &&
        resVm.quarterTier >= 1,
      'Shelf tile resolves to Residential Estate Quarter via passive evaluator'
    );
    check(
      indVm !== null &&
        indVm.quarterId === 'industrial_forge' &&
        indVm.quarterName === 'Industrial Forge Quarter',
      'Forge tile resolves to Industrial Forge Quarter'
    );
    check(
      bioVm !== null &&
        bioVm.quarterId === 'biotech_research' &&
        bioVm.quarterName === 'Biotech & Research Quarter',
      'Research Bench tile resolves to Biotech & Research Quarter'
    );
    check(
      basVm !== null &&
        basVm.quarterId === 'fortified_bastion' &&
        basVm.quarterName === 'Fortified Bastion Perimeter',
      'Stone Wall tile resolves to Fortified Bastion Perimeter'
    );
    check(
      outVm !== null &&
        outVm.quarterId === null &&
        outVm.quarterName === 'Frontier Outskirts' &&
        outVm.quarterTier === 0 &&
        outVm.quarterTierLabel === 'Unzoned',
      'Distant empty tile resolves to Frontier Outskirts (Unzoned)'
    );

    // 1b. Persisted livingExpansion.cityQuarters snapshot takes precedence with zero mutation
    state.livingExpansion = {
      cityQuarters: {
        quarters: [
          {
            id: 'fortified_bastion',
            score: 88,
            tier: 'metropolitan',
            structureCount: 12,
            anchor: { x: 10, y: 16 },
          },
          {
            id: 'residential_estate',
            score: 64,
            tier: 'established',
            structureCount: 8,
            anchor: { x: 7, y: 6 },
          },
        ],
      },
    };
    const beforeSnap = JSON.stringify(state);
    const snapBasVm = buildWave42TileDistrictFortViewModel(state, 10, 16);
    const snapNearVm = buildWave42TileDistrictFortViewModel(state, 12, 16); // empty tile within 7 tiles of bastion anchor
    check(
      beforeSnap === JSON.stringify(state),
      'Snapshot-backed quarter resolution performs strictly ZERO mutation'
    );
    check(
      snapBasVm !== null &&
        snapBasVm.quarterSource === 'snapshot' &&
        snapBasVm.quarterScore === 88 &&
        snapBasVm.quarterTier === 4 &&
        snapBasVm.quarterTierLabel === 'Tier 4 · Metropolitan',
      'Persisted livingExpansion.cityQuarters snapshot supplies Tier 4 Metropolitan score (88/100)'
    );
    check(
      snapNearVm !== null &&
        snapNearVm.quarterId === 'fortified_bastion' &&
        snapNearVm.quarterName === 'Fortified Bastion Perimeter',
      'Empty tile near Fortified Bastion anchor inherits Fortified Bastion Perimeter quarter'
    );
  }

  // =========================================================================
  // 2. Tactical Siege Defense Coverage: Bastion Covered vs Turret Blind Spot
  //    vs Active Siege Threat (passive analyzeColonyWeaknesses + strategicSiege)
  // =========================================================================
  {
    const state = makeTestState('Iron Perimeter', 4202, 16);
    clearArea(state, 2, 2, 28, 22);

    // Power grid + active turret at (10,10) covering wall at (10,12), but NOT far wall at (25,18)
    state.tiles[6][6].structure = { type: 'solar_panel', hp: 160, maxHp: 160 };
    state.tiles[10][10].structure = { type: 'turret', hp: 160, maxHp: 160 };
    state.tiles[12][10].structure = { type: 'stone_wall', hp: 340, maxHp: 340 };
    state.tiles[18][25].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
    markGridDirty(state);

    const beforeCov = JSON.stringify(state);
    const coveredVm = buildWave42TileDistrictFortViewModel(state, 10, 12);
    const blindVm = buildWave42TileDistrictFortViewModel(state, 25, 18);
    check(
      beforeCov === JSON.stringify(state),
      'Siege defense coverage check performs strictly ZERO mutation'
    );
    check(
      coveredVm !== null &&
        coveredVm.defenseCoverageBadge === 'Bastion Covered' &&
        coveredVm.turretCoverageCount >= 1 &&
        coveredVm.activeSiegeActive === false,
      'Wall inside active powered turret fire cone reports Bastion Covered'
    );
    check(
      blindVm !== null &&
        blindVm.defenseCoverageBadge === 'Turret Blind Spot' &&
        blindVm.turretCoverageCount === 0 &&
        blindVm.unprotectedWallCount >= 1,
      'Wall outside turret fire cones reports Turret Blind Spot'
    );

    // Activate a Mortar Siege raid and store serialized compact wire in livingExpansion.strategicSiege
    const siege = createInitialStrategicSiegeState(4202, 16);
    launchStrategicRaid(siege, {
      colonyDay: 16,
      colonyWealth: 12000,
      forceArchetype: 'mortar_siege',
      factionName: 'Iron Raiders',
      snapshot: {
        width: state.width,
        height: state.height,
        walls: [
          { id: 'w1', x: 10, y: 12, hp: 340, maxHp: 340, material: 'stone' },
          { id: 'w2', x: 25, y: 18, hp: 140, maxHp: 140, material: 'wood' },
        ],
        turrets: [{ id: 't1', x: 10, y: 10, range: 10, enabled: true, powered: true }],
        interiorTargets: [{ id: 'b1', kind: 'bedroom', x: 10, y: 8, value: 80 }],
      },
    });
    state.livingExpansion = {
      strategicSiege: serializeStrategicSiegeState(siege),
    };

    const beforeSiege = JSON.stringify(state);
    const siegeVm = buildWave42TileDistrictFortViewModel(state, 10, 12);
    check(
      beforeSiege === JSON.stringify(state),
      'Active siege threat inspection performs strictly ZERO mutation'
    );
    check(
      siegeVm !== null &&
        siegeVm.defenseCoverageBadge === 'Active Siege Threat' &&
        siegeVm.activeSiegeActive === true &&
        Boolean(siegeVm.activeSiegeLabel?.includes('Fortified Mortar Siege')),
      'Serialized livingExpansion.strategicSiege active raid triggers Active Siege Threat badge'
    );
  }

  // =========================================================================
  // 3. 1-Tap Paid Zero-Freebie Fortification Actions + Chronicle Logging
  //    (sandbag: 10 Wood + 5 Steel; wall_reinforce: 15 Steel)
  // =========================================================================
  {
    const state = makeTestState('Paid Bastion', 4203, 15);
    clearArea(state, 4, 4, 18, 18);

    // 3a. Sandbag shortfall guard (9 Wood + 5 Steel -> strictly zero mutation!)
    state.resources.wood = 9;
    state.resources.steel = 5;
    const beforeSandShort = JSON.stringify(state);
    const shortSandVm = buildWave42TileDistrictFortViewModel(state, 10, 10);
    check(
      shortSandVm !== null &&
        shortSandVm.sandbagAction.applicable === true &&
        shortSandVm.sandbagAction.canExecute === false &&
        shortSandVm.sandbagAction.shortfall.wood === 1 &&
        shortSandVm.sandbagAction.shortfall.steel === 0,
      'Sandbag action reports exact 1 Wood shortfall when stock is 9 Wood / 5 Steel'
    );
    const shortSandRes = buildWave42TileFortificationAction(state, 10, 10, 'sandbag');
    check(
      shortSandRes.ok === false &&
        shortSandRes.shortfall.wood === 1 &&
        JSON.stringify(state) === beforeSandShort,
      'buildWave42TileFortificationAction(sandbag) refuses freebies and leaves state untouched on Wood shortfall'
    );

    // 3b. Sandbag steel shortfall guard (10 Wood + 4 Steel -> zero mutation)
    state.resources.wood = 10;
    state.resources.steel = 4;
    const beforeSteelShort = JSON.stringify(state);
    const steelShortRes = buildWave42TileFortificationAction(state, 10, 10, 'sandbag');
    check(
      steelShortRes.ok === false &&
        steelShortRes.shortfall.steel === 1 &&
        JSON.stringify(state) === beforeSteelShort,
      'buildWave42TileFortificationAction(sandbag) refuses freebies and leaves state untouched on Steel shortfall'
    );

    // 3c. Funded Sandbag (20 Wood + 12 Steel -> debits exact 10 Wood + 5 Steel, places sandbag 55% cover, logs Chronicle)
    state.resources.wood = 20;
    state.resources.steel = 12;
    const prevLogLen = state.eventLog?.length ?? 0;
    const paidSandRes = buildWave42TileFortificationAction(state, 10, 10, 'sandbag');
    check(
      paidSandRes.ok === true &&
        paidSandRes.costPaid.wood === WAVE42_SANDBAG_COST.wood &&
        paidSandRes.costPaid.steel === WAVE42_SANDBAG_COST.steel &&
        paidSandRes.coverPct === SIEGE_SANDBAG_COVER_PCT &&
        state.resources.wood === 10 &&
        state.resources.steel === 7 &&
        state.tiles[10][10].structure?.type === 'sandbag' &&
        Boolean(paidSandRes.chronicleEntry?.includes('Sandbag Barricade')) &&
        (state.eventLog?.length ?? 0) >= Math.min(24, prevLogLen + 1) &&
        Boolean(state.eventLog?.[0]?.includes('Bastion Fortification')),
      'Funded Sandbag debits exact 10 Wood + 5 Steel, places sandbag (55% cover), and logs to Chronicle'
    );

    // 3d. Occupied tile refuses sandbag with zero mutation
    const beforeOccupied = JSON.stringify(state);
    const occupiedRes = buildWave42TileFortificationAction(state, 10, 10, 'sandbag');
    check(
      occupiedRes.ok === false && JSON.stringify(state) === beforeOccupied,
      'Occupied tile refuses duplicate sandbag with zero mutation'
    );

    // 3e. Wall reinforce shortfall guard (14 Steel on wood_wall -> zero mutation)
    state.tiles[12][10].structure = { type: 'wood_wall', hp: 90, maxHp: 140 };
    state.resources.steel = 14;
    const beforeWallShort = JSON.stringify(state);
    const wallShortRes = buildWave42TileFortificationAction(state, 10, 12, 'wall_reinforce');
    check(
      wallShortRes.ok === false &&
        wallShortRes.shortfall.steel === 1 &&
        JSON.stringify(state) === beforeWallShort,
      'wall_reinforce refuses freebies and leaves state untouched on 1 Steel shortfall'
    );

    // 3f. Funded wall_reinforce on wood_wall (25 Steel -> debits exact 15 Steel, upgrades to stone_wall >= 380 HP, logs Chronicle)
    state.resources.steel = 25;
    const woodReinforceRes = buildWave42TileFortificationAction(state, 10, 12, 'wall_reinforce');
    check(
      woodReinforceRes.ok === true &&
        woodReinforceRes.costPaid.steel === WAVE42_WALL_REINFORCE_COST.steel &&
        state.resources.steel === 10 &&
        state.tiles[12][10].structure?.type === 'stone_wall' &&
        (state.tiles[12][10].structure?.hp ?? 0) >= 380 &&
        state.tiles[12][10].structure?.hp === state.tiles[12][10].structure?.maxHp &&
        Boolean(woodReinforceRes.chronicleEntry?.includes('Reinforced perimeter wall')) &&
        Boolean(state.eventLog?.[0]?.includes('Steel-Braced Masonry')),
      'Funded wall_reinforce on wood_wall debits 15 Steel, upgrades/repairs wall HP + armor, and logs to Chronicle'
    );

    // 3g. Funded wall_reinforce on damaged stone_wall (20 Steel -> debits 15 Steel, repairs & upgrades to >= 540 HP)
    state.tiles[12][12].structure = { type: 'stone_wall', hp: 180, maxHp: 340 };
    state.resources.steel = 20;
    const stoneReinforceRes = buildWave42TileFortificationAction(state, 12, 12, 'wall_reinforce');
    check(
      stoneReinforceRes.ok === true &&
        stoneReinforceRes.costPaid.steel === 15 &&
        state.resources.steel === 5 &&
        (state.tiles[12][12].structure?.hp ?? 0) >= 540 &&
        state.tiles[12][12].structure?.qualityTitle === 'Bastion Steel Armor' &&
        Boolean(state.eventLog?.[0]?.includes('Bastion Steel Armor')),
      'Funded wall_reinforce on damaged stone_wall debits 15 Steel, upgrades to Bastion Steel Armor (540+ HP), and logs to Chronicle'
    );

    // 3h. Non-wall tile refuses wall_reinforce with zero mutation
    const beforeNonWall = JSON.stringify(state);
    const nonWallRes = buildWave42TileFortificationAction(state, 10, 10, 'wall_reinforce');
    check(
      nonWallRes.ok === false && JSON.stringify(state) === beforeNonWall,
      'Non-wall tile refuses wall_reinforce with zero mutation'
    );
  }

  // =========================================================================
  // 4. SSR Rendering (react-dom/server.browser), Mobile-First Classes,
  //    disabled:text-slate-400, 100% English & Zero Raw snake_case IDs
  // =========================================================================
  {
    const state = makeTestState('Citadel Gate', 4204, 15);
    clearArea(state, 4, 4, 18, 18);
    state.tiles[10][10].structure = { type: 'stone_wall', hp: 340, maxHp: 340 };
    // Riverbank empty land tile at (8, 9) beside water at (9, 9) -> triggers frontier card with empty buildable ground
    state.tiles[9][9].terrain = 'water';
    markGridDirty(state);

    // 4a. Wall SSR with insufficient Steel -> disabled reinforce button with disabled:text-slate-400
    state.resources.steel = 4;
    const wallHtml = renderCardMarkup(state, 10, 10);
    const wallVisible = stripHtmlTags(wallHtml);
    check(
      wallHtml.includes('data-testid="wave42-tile-district-card"') &&
        wallHtml.includes('data-testid="wave42-tile-fort-reinforce-btn"') &&
        wallHtml.includes('disabled=""') &&
        wallHtml.includes('disabled:text-slate-400') &&
        wallVisible.includes('Fortified Bastion Perimeter') &&
        wallVisible.includes('Turret Blind Spot') &&
        wallVisible.includes('Reinforce Wall Armor (15 Steel)'),
      'TileContextCard SSR renders wave42-tile-district-card on wall with disabled Reinforce Wall Armor button'
    );
    check(
      !FORBIDDEN_RAW_SNAKE_IDS.test(wallVisible) && !FORBIDDEN_NON_ENGLISH_UI.test(wallVisible),
      'Wall SSR markup is 100% English with zero raw snake_case IDs'
    );

    // 4b. Empty buildable riverbank tile SSR -> renders Emplace Sandbag (10 Wood, 5 Steel)
    state.resources.wood = 20;
    state.resources.steel = 10;
    const riverHtml = renderCardMarkup(state, 8, 9);
    const riverVisible = stripHtmlTags(riverHtml);
    check(
      riverHtml.includes('data-testid="wave42-tile-district-card"') &&
        riverHtml.includes('data-testid="wave42-tile-fort-sandbag-btn"') &&
        riverVisible.includes('Emplace Sandbag (10 Wood, 5 Steel)') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(riverVisible) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(riverVisible),
      'Riverbank open tile SSR renders Emplace Sandbag (10 Wood, 5 Steel) cleanly with zero raw snake_case IDs'
    );
  }

  // =========================================================================
  // 5. Legacy & Out-of-Bounds Guards (Preserving Suites 211/224/266/282)
  // =========================================================================
  {
    const day1 = makeTestState('Legacy Check', 4205, 1);
    clearArea(day1, 4, 4, 14, 14);
    day1.tiles[6][6].structure = { type: 'bed', hp: 100, maxHp: 100 };
    day1.tiles[6][7].structure = { type: 'wood_wall', hp: 100, maxHp: 100 };
    day1.tiles[6][8].structure = { type: 'table', hp: 100, maxHp: 100 };
    day1.tiles[6][9].structure = { type: 'stove', hp: 120, maxHp: 120 };

    check(buildTileContextViewModel(day1, 6, 6) === null, 'Day-1 plain bed still returns null');
    check(buildTileContextViewModel(day1, 6, 7) === null, 'Day-1 wood_wall still returns null');
    check(buildTileContextViewModel(day1, 6, 8) === null, 'Day-1 table still returns null');
    check(buildTileContextViewModel(day1, 6, 9) === null, 'Day-1 healthy stove still returns null');
    check(buildTileContextViewModel(day1, 5, 5) === null, 'Day-1 plain grass still returns null');
    check(
      buildWave42TileDistrictFortViewModel(day1, -1, 0) === null &&
        buildWave42TileDistrictFortViewModel(day1, 999, 999) === null &&
        buildWave42TileDistrictFortViewModel({} as unknown as GameState, 0, 0) === null,
      'buildWave42TileDistrictFortViewModel safely returns null for out-of-bounds and sparse states'
    );
  }

  // =========================================================================
  // 6. Static Source Audit: Direct Imports, ZERO Runtime-Bridge Reference,
  //    flex-col sm:flex-row, >=44px Tap Targets, disabled:text-slate-400, 0 Math.random
  // =========================================================================
  {
    const tileCardPath = path.resolve(process.cwd(), 'src', 'components', 'TileContextCard.tsx');
    const src = fs.readFileSync(tileCardPath, 'utf8');

    check(
      src.includes("from '../game/ai/neighborhood'") &&
        src.includes("from '../game/systems/strategicSiegeAi'") &&
        !src.includes('liveRuntimeBridge'),
      'TileContextCard.tsx imports directly from ../game/ai/neighborhood & ../game/systems/strategicSiegeAi with ZERO runtime-bridge references'
    );

    const secStart = src.indexOf('data-testid="wave42-tile-district-card"');
    const secEnd = src.indexOf('1-Tap Action Row', secStart);
    check(secStart > 0 && secEnd > secStart, 'Located Wave 42 JSX card cleanly');
    const wave42Block = src.slice(secStart, secEnd);
    check(
      wave42Block.includes('flex-col sm:flex-row') &&
        wave42Block.includes('min-w-0') &&
        wave42Block.includes('break-words') &&
        !wave42Block.includes('Math.random('),
      'Wave 42 card uses mobile-first flex-col sm:flex-row, overflow-safe wrapping, and 0 Math.random()'
    );

    const allButtons = extractJsxButtonOpenTags(src);
    check(allButtons.length >= 14, `Audited all TileContextCard buttons (${allButtons.length})`);
    for (let i = 0; i < allButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(allButtons[i]),
        `TileContextCard button #${i + 1} enforces >= 44px tap target`
      );
      if (allButtons[i].includes('disabled=')) {
        check(
          allButtons[i].includes('disabled:text-slate-400'),
          `TileContextCard disabled button #${i + 1} enforces disabled:text-slate-400`
        );
      }
    }
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 42 Track 4 Tile District Quarter & Siege Fortification UI verified (${assertions} assertions): pure zero-mutation buildWave42TileDistrictFortViewModel (all 4 named City Quarters + Frontier Outskirts via snapshot or passive evaluator, Bastion Covered / Turret Blind Spot / Active Siege Threat via analyzeColonyWeaknesses + strategicSiege), 1-tap paid zero-freebie buildWave42TileFortificationAction (sandbag 10 Wood + 5 Steel -> 55% cover, wall_reinforce 15 Steel -> armor/HP upgrade) with shortfall guards & Chronicle logging, SSR mobile-first flex-col sm:flex-row card, >=44px tap targets, disabled:text-slate-400, 100% English & 0 raw snake_case IDs.`,
  };
}

export const runAllTests = runWave42TileDistrictUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave42TileDistrictUi.test.ts')
) {
  runWave42TileDistrictUiTests()
    .then((res) => {
      console.log(`PASS wave42TileDistrictUi (${res.assertions} assertions): ${res.summary}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
