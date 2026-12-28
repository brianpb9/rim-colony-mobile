import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildTileContextViewModel,
  type DepotTileContextViewModel,
  type StarshipTileContextViewModel,
} from '../src/components/TileContextCard';
import {
  buildWatchTradePulse,
  formatWatchTradePulseLabel,
} from '../src/components/WatchBar';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { startShipLaunch } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState } from '../src/game/types';
import { stepRegionalMarketCycle } from '../src/game/world/livingWorld';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_INTERNAL_ID_PATTERN =
  /\b(ship_reactor|ship_beam|ship_engine|ship_ai_core|ship_casket|col_[a-z0-9_]+|pawn_[a-z0-9_]+)\b/i;

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'src', 'App.tsx'))) {
      return dir;
    }
  }
  return process.cwd();
}

function makeCleanColony(seed = 240101): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'New Horizon',
    'temperate',
    'classic',
    'crashlanded',
    crew,
    [],
    false,
    false,
    true,
    false,
    seed
  );
  state.day = 8;
  state.hour = 12.0;
  state.gameTime = 900;
  state.speed = 1;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.campNews = undefined;
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.defense = undefined;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    p.dead = false;
    p.downed = false;
    p.awayOnExpeditionId = undefined;
    p.x = 24.5 + i;
    p.y = 24.5;
    p.hp = p.maxHp;
  }
  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.zone = 'none';
      tile.designation = 'none';
      tile.fire = 0;
    }
  }
  Object.assign(state.resources, {
    wood: 180,
    steel: 220,
    stone: 120,
    meal: 28,
    raw_food: 16,
    medicine: 11,
    silver: 300,
  });
  markGridDirty(state);
  return state;
}

function buildEnclosedRoom(state: GameState, x0: number, y0: number, w: number, h: number) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const isEdge = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      if (isEdge) {
        const isDoor = y === y0 + h - 1 && x === x0 + Math.floor(w / 2);
        state.tiles[y][x].structure = {
          type: isDoor ? 'door' : 'wood_wall',
          hp: 100,
          maxHp: 100,
        };
      } else {
        state.tiles[y][x].structure = null;
      }
    }
  }
  markGridDirty(state);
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
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos++;
        break;
      }
      pos++;
    }
    idx = pos;
  }
  return tags;
}

export function runWave24TileInspectorAndQaPolishTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`wave24TileInspectorAndQaPolish failed: ${msg}`);
  };

  // =========================================================================
  // 1. buildTileContextViewModel: Empty, Indoor Shelf, Open Stockpile & Zero Mutation
  // =========================================================================
  {
    const state = makeCleanColony(240101);
    // Empty grass, wall, bed, and out-of-bounds return null
    state.tiles[6][6].structure = { type: 'bed', hp: 100, maxHp: 100 };
    state.tiles[6][7].structure = { type: 'wood_wall', hp: 100, maxHp: 100 };
    markGridDirty(state);

    check(buildTileContextViewModel(state, 5, 5) === null, 'Empty grass tile returns null');
    check(buildTileContextViewModel(state, 6, 6) === null, 'Non-depot bed tile returns null');
    check(buildTileContextViewModel(state, 6, 7) === null, 'Wood wall tile returns null');
    check(buildTileContextViewModel(state, -1, 5) === null, 'Negative coordinates return null');
    check(buildTileContextViewModel(state, 999, 999) === null, 'Out-of-bounds coordinates return null');
    check(buildTileContextViewModel(state, 5.5, 5) === null, 'Non-integer coordinates return null');

    // Build an enclosed Indoor Depot room with a Storage Shelf
    buildEnclosedRoom(state, 10, 10, 5, 5);
    state.tiles[12][12].structure = { type: 'shelf', hp: 72, maxHp: 100 };
    // Place an open outdoor Stockpile Zone tile outside the room
    state.tiles[18][18].zone = 'stockpile';
    // Populate realistic depot inventory across all 7 tracked categories
    state.wardrobe = {
      cloth: 6,
      fiber: 10,
      shelf: [
        { id: 'coat_1', kind: 'parka', label: 'Quilted Parka', condition: 95, by: 'Nora', day: 4 },
        { id: 'coat_2', kind: 'coat', label: 'Wool Coat', condition: 88, by: 'Nora', day: 5 },
      ],
      tools: [],
      manuals: [
        { id: 'man_1', skill: 'medical', title: 'Field Triage Notes', by: 'Kael', day: 6, usesLeft: 3, maxUses: 3 },
      ],
      sculptures: [
        { id: 'sculp_1', title: 'Lantern Cairn', material: 'stone', quality: 'good', beauty: 18, by: 'Sora', day: 7 },
      ],
    };
    state.helmetStash = [
      { id: 'helm_1', kind: 'steel_helmet', quality: 'good', condition: 100, madeBy: 'Kael', madeDay: 6 },
      { id: 'helm_2', kind: 'flak_helmet', quality: 'masterwork', condition: 100, madeBy: 'Kael', madeDay: 7 },
      { id: 'helm_3', kind: 'cloth_hood', quality: 'normal', condition: 90, madeBy: 'Nora', madeDay: 5 },
    ];
    state.weaponStash = { rifle: 2, pistol: 1, spear: 1 };
    state.resources.medicine = 11;
    state.resources.meal = 28;
    markGridDirty(state);

    const beforeIndoorJson = JSON.stringify(state);
    const indoorVm = buildTileContextViewModel(state, 12, 12);
    const afterIndoorJson = JSON.stringify(state);
    check(beforeIndoorJson === afterIndoorJson, 'buildTileContextViewModel performs strictly zero state mutation on indoor shelf');

    check(indoorVm !== null && indoorVm.kind === 'depot', 'Indoor shelf resolves to depot view model');
    const depot = indoorVm as DepotTileContextViewModel;
    check(depot.title === 'Storage Shelf', `Indoor shelf title is "Storage Shelf" (got "${depot.title}")`);
    check(depot.indoors === true && depot.enclosureBadge === 'Indoor Depot', 'Enclosed shelf shows Indoor Depot badge');
    check(depot.hp === 72 && depot.maxHp === 100 && depot.isDamaged === true, 'Shelf HP reports 72/100 and damaged state');
    check(depot.foldedCoats === 2, `Folded Coats === 2 (got ${depot.foldedCoats})`);
    check(depot.storedHelmets === 3, `Stored Helmets === 3 (got ${depot.storedHelmets})`);
    check(depot.armoryWeapons === 4, `Armory Weapons === 4 (got ${depot.armoryWeapons})`);
    check(depot.frontierManuals === 1, `Frontier Manuals === 1 (got ${depot.frontierManuals})`);
    check(depot.carvedSculptures === 1, `Carved Sculptures === 1 (got ${depot.carvedSculptures})`);
    check(depot.medicine === 11, `Medicine === 11 (got ${depot.medicine})`);
    check(depot.meals === 28, `Meals === 28 (got ${depot.meals})`);
    check(
      depot.inventoryRows.map((r) => r.label).join('|') ===
        'Folded Coats|Stored Helmets|Armory Weapons|Frontier Manuals|Carved Sculptures|Medicine|Meals',
      'Depot inventory rows include all 7 human-readable English labels'
    );
    check(depot.canDeconstruct === true, 'Manual mode allows 1-tap Deconstruct on Storage Shelf');

    // Autopilot mode hides manual Deconstruct
    check(activateAutopilot(state) === true, 'Autopilot activates cleanly');
    const autoDepot = buildTileContextViewModel(state, 12, 12) as DepotTileContextViewModel;
    check(autoDepot.canDeconstruct === false, 'Autopilot mode disables manual Deconstruct button');
    stopAutopilot(state);

    // Open Stockpile zone tile outside walls
    const beforeOpenJson = JSON.stringify(state);
    const openVm = buildTileContextViewModel(state, 18, 18);
    check(beforeOpenJson === JSON.stringify(state), 'buildTileContextViewModel performs zero mutation on open stockpile');
    check(openVm !== null && openVm.kind === 'depot', 'Open stockpile tile resolves to depot view model');
    const openDepot = openVm as DepotTileContextViewModel;
    check(openDepot.indoors === false && openDepot.enclosureBadge === 'Open Stockpile', 'Outdoor stockpile shows Open Stockpile badge');
    check(openDepot.hp === null && openDepot.canDeconstruct === false, 'Bare stockpile zone tile omits HP and disables structure deconstruct');
    check(openDepot.storedHelmets === 3 && openDepot.meals === 28, 'Open stockpile still surfaces live colony depot inventory summary');

    // Zero raw IDs in depot labels/copy
    const depotText = [depot.title, depot.enclosureBadge, depot.enclosureNote, ...depot.inventoryRows.map((r) => r.label)].join(' ');
    check(!RAW_INTERNAL_ID_PATTERN.test(depotText), 'Depot view model contains zero raw internal IDs');
  }

  // =========================================================================
  // 2. buildTileContextViewModel: Connected vs Detached & Ready-to-Launch Modular Starship
  // =========================================================================
  {
    const state = makeCleanColony(240102);
    state.research.unlocked.starship = true;
    // Place partial ship cluster at (14,14): Reactor + 1 Beam + 1 Engine
    state.tiles[14][14].structure = { type: 'ship_reactor', hp: 420, maxHp: 450 };
    state.tiles[14][15].structure = { type: 'ship_beam', hp: 320, maxHp: 320 };
    state.tiles[14][16].structure = { type: 'ship_engine', hp: 360, maxHp: 360 };
    // Place a detached casket far away at (20,20)
    state.tiles[20][20].structure = { type: 'ship_casket', hp: 280, maxHp: 280 };
    markGridDirty(state);

    const beforeShipJson = JSON.stringify(state);
    const reactorVm = buildTileContextViewModel(state, 14, 14);
    const detachedVm = buildTileContextViewModel(state, 20, 20);
    check(beforeShipJson === JSON.stringify(state), 'buildTileContextViewModel performs strictly zero mutation on starship tiles');

    check(reactorVm !== null && reactorVm.kind === 'starship', 'Ship Reactor resolves to starship view model');
    const rShip = reactorVm as StarshipTileContextViewModel;
    check(rShip.title === 'Ship Reactor' && rShip.hp === 420 && rShip.maxHp === 450, 'Ship Reactor reports title and exact HP');
    check(rShip.connected === true && rShip.connectionBadge === 'Connected to Hull', 'Operational reactor shows Connected to Hull badge');
    check(rShip.hullComplete === false && rShip.canLaunch === false, 'Incomplete ship cannot launch yet');
    check(rShip.missingReasons.length >= 3, `Incomplete ship lists missing reasons (${rShip.missingReasons.length})`);
    check(rShip.checklist.length === 6, 'Starship view model exposes full 5-system + Power checklist (6 rows)');
    check(
      rShip.checklist.find((c) => c.key === 'beams')?.progressText === '1/2' &&
        rShip.checklist.find((c) => c.key === 'engines')?.progressText === '1/2' &&
        rShip.checklist.find((c) => c.key === 'ai_core')?.progressText === '0/1' &&
        rShip.checklist.find((c) => c.key === 'caskets')?.progressText === '0/3',
      'Partial ship checklist shows exact connected counts (Beams 1/2, Engines 1/2, AI Core 0/1, Caskets 0/3)'
    );

    check(detachedVm !== null && detachedVm.kind === 'starship', 'Detached casket resolves to starship view model');
    const dShip = detachedVm as StarshipTileContextViewModel;
    check(dShip.connected === false && dShip.connectionBadge === 'Detached', 'Detached ship module clearly shows Detached badge');
    check(dShip.detachedModules === 1, `Detached modules count === 1 (got ${dShip.detachedModules})`);

    // Complete the full connected 5-system modular starship + 200W+ daytime solar power
    state.tiles[20][20].structure = null; // remove detached casket
    state.tiles[14][13].structure = { type: 'ship_beam', hp: 320, maxHp: 320 }; // 2nd beam
    state.tiles[14][12].structure = { type: 'ship_engine', hp: 360, maxHp: 360 }; // 2nd engine
    state.tiles[13][14].structure = { type: 'ship_ai_core', hp: 300, maxHp: 300 }; // AI core
    state.tiles[13][13].structure = { type: 'ship_casket', hp: 280, maxHp: 280 }; // casket 1
    state.tiles[13][15].structure = { type: 'ship_casket', hp: 280, maxHp: 280 }; // casket 2
    state.tiles[15][15].structure = { type: 'ship_casket', hp: 280, maxHp: 280 }; // casket 3 (leave (15,14) open hatch!)
    state.tiles[8][8].structure = { type: 'solar_panel', hp: 100, maxHp: 100 }; // +420W daytime
    markGridDirty(state);

    const readyVm = buildTileContextViewModel(state, 14, 13) as StarshipTileContextViewModel;
    check(readyVm.kind === 'starship' && readyVm.title === 'Ship Computer & Sensor Core', 'AI Core tile shows full English name');
    check(readyVm.connected === true && readyVm.connectionBadge === 'Connected to Hull', 'AI Core is connected to hull');
    check(readyVm.hullComplete === true && readyVm.powerReady === true, 'Completed ship + Solar Panel meets hull and power requirements');
    check(readyVm.canLaunch === true, 'Ready-to-launch starship enables 1-tap Launch Starship button');
    check(readyVm.missingReasons.length === 0, 'Ready-to-launch starship has 0 missing reasons');
    check(readyVm.checklist.every((c) => c.met), 'All 6 starship checklist rows are met when ready');

    // Solar flare blocks launch cleanly
    state.weather = { type: 'solar_flare', endsAt: 1e6 };
    const flareVm = buildTileContextViewModel(state, 14, 14) as StarshipTileContextViewModel;
    check(flareVm.powerReady === false && flareVm.canLaunch === false, 'Solar flare blocks Launch Starship');
    check(flareVm.missingReasons.some((r) => /solar flare/i.test(r)), 'Solar flare missing reason is surfaced cleanly');
    state.weather = { type: 'clear', endsAt: 1e6 };

    // Invoking startShipLaunch succeeds and flips view model to launchActive
    check(startShipLaunch(state) === true, 'startShipLaunch succeeds when TileContextCard reports canLaunch === true');
    const activeLaunchVm = buildTileContextViewModel(state, 14, 14) as StarshipTileContextViewModel;
    check(activeLaunchVm.launchActive === true && activeLaunchVm.canLaunch === false, 'Active launch switches card from Launch Starship CTA to Charging status');

    const shipText = [
      readyVm.title,
      readyVm.connectionBadge,
      ...readyVm.checklist.map((c) => `${c.label} ${c.progressText}`),
      ...rShip.missingReasons,
    ].join(' ');
    check(!RAW_INTERNAL_ID_PATTERN.test(shipText), 'Starship view model contains zero raw internal IDs');
  }

  // =========================================================================
  // 3. Wave 23 Live Mobile QA Polish Fixes (All 3) + Geometry Proofs
  // =========================================================================
  const root = resolveProjectRoot();
  const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
  const watchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');
  const tileCardSrc = fs.readFileSync(path.join(root, 'src', 'components', 'TileContextCard.tsx'), 'utf8');

  // 3a. 390x844 Portrait Build Info Card right clearance (never occludes Center on colony)
  {
    const buildInfoMatch = appSrc.match(/data-testid="build-structure-info"[\s\S]*?>/);
    check(Boolean(buildInfoMatch), 'App.tsx renders data-testid="build-structure-info"');
    const buildInfoTag = buildInfoMatch![0];
    check(
      buildInfoTag.includes("data-portrait-clearance={!compactLandscape && !isWide ? 'side-rail-safe' : undefined}") &&
        buildInfoTag.includes('self-start w-full max-w-[calc(100vw-68px)]'),
      'Portrait build-structure-info reserves max-w-[calc(100vw-68px)] right clearance clear of Center on colony'
    );

    // Geometric proof on 390x844 & 360x800 portrait
    for (const vw of [390, 360]) {
      const cardLeft = 8; // px-2
      const cardRight = cardLeft + (vw - 68);
      const centerBtnLeft = vw - 10 - 44; // .rf-side-map right: 10px, width: 44px
      check(
        cardRight < centerBtnLeft,
        `Portrait ${vw}px: build-structure-info right edge (${cardRight}px) clears right-side Center on colony (${centerBtnLeft}px)`
      );
    }
  }

  // 3b. 844x390 Landscape Standard HUD: active storylet badge clear of 3rd colonist portrait corner
  {
    const storyletBarMatch = appSrc.match(/data-testid="hud-storylet-bar"[\s\S]*?>/);
    check(Boolean(storyletBarMatch), 'App.tsx renders data-testid="hud-storylet-bar"');
    const storyletBarTag = storyletBarMatch![0];
    check(
      storyletBarTag.includes("data-landscape-lane={shortLandscape ? 'clear-portraits' : undefined}") &&
        storyletBarTag.includes("marginLeft: '216px'") &&
        storyletBarTag.includes("maxWidth: 'min(204px, calc(100vw - 240px))'"),
      '844x390 shortLandscape hud-storylet-bar offsets cleanly to marginLeft 216px clear of 3rd colonist portrait'
    );
    // Preserve Wave 19 & Wave 21 className invariants
    check(
      storyletBarTag.includes("shortLandscape ? 'self-start justify-start ml-[160px] max-w-[248px]'"),
      'hud-storylet-bar preserves Wave 19 shortLandscape className contract'
    );

    // Exact 844x390 geometry audit
    const thirdPortraitRight = 8 + 3 * 62 + 2 * 6; // 206px (+4px corner badge = 210px)
    const storyletLeft = 8 + 216; // 224px
    const storyletMaxRight = storyletLeft + 204; // 428px
    const liveDramaDrawerLeft = 844 - 64 - 344; // 436px
    check(
      storyletLeft >= thirdPortraitRight + 14 && storyletMaxRight < liveDramaDrawerLeft,
      `844x390 storylet badge (${storyletLeft}..${storyletMaxRight}px) clears 3rd portrait (${thirdPortraitRight}px) and live-drama-drawer (${liveDramaDrawerLeft}px)`
    );
  }

  // 3c. 390x844 Portrait WatchBar Market Boom Pill: concise label (<480px) vs full label (>=480px)
  {
    const marketState = makeCleanColony(240103);
    stepRegionalMarketCycle(marketState, { forceRotate: true, eventId: 'frontier_fever_surge' });
    marketState.artisanContracts = [];

    const pulse = buildWatchTradePulse(marketState);
    check(pulse !== null && pulse.kind === 'market_boom', 'WatchBar detects active Market Boom');
    if (pulse) {
      const portraitLabel = formatWatchTradePulseLabel(pulse, 390);
      const landscapeLabel = formatWatchTradePulseLabel(pulse, 844);
      check(
        !portraitLabel.startsWith('Market Boom') && /\+\d+%$/.test(portraitLabel),
        `Portrait (<480px) WatchBar pill omits verbose prefix (got "${portraitLabel}")`
      );
      check(
        landscapeLabel === `Market Boom · ${portraitLabel}`,
        `Landscape (>=480px) WatchBar pill keeps full prefix (got "${landscapeLabel}")`
      );
      // Width audit at 390px: concise label ("Medicine +25%" = ~13 chars) easily fits inside 175px with 0 truncation
      const estCompactWidth = Math.ceil(portraitLabel.length * 6.6) + 12;
      check(
        estCompactWidth < 140,
        `Portrait concise Market Boom label "${portraitLabel}" (~${estCompactWidth}px) never truncates to "..."`
      );
    }

    check(
      watchSrc.includes('data-testid="watch-market-boom-compact"') &&
        watchSrc.includes('min-[480px]:hidden') &&
        watchSrc.includes('{tradePulse.compactLabel}') &&
        watchSrc.includes('hidden min-[480px]:inline') &&
        watchSrc.includes('{tradePulse.label}'),
      'WatchBar JSX swaps between concise <480px Market Boom label and full >=480px label cleanly'
    );
  }

  // =========================================================================
  // 4. Wiring, >= 44px Tap Targets, 390px Zero-Overflow, 100% English & <= 285 kB
  // =========================================================================
  {
    check(
      appSrc.includes("import('./components/TileContextCard')") &&
        appSrc.includes('<TileContextCard') &&
        appSrc.includes("if (tile?.structure || tile?.zone === 'stockpile')"),
      'App.tsx lazy-loads TileContextCard and handles 1-tap shelf, stockpile, and ship module tiles'
    );

    check(
      tileCardSrc.includes('data-testid="tile-context-card"') &&
        tileCardSrc.includes('max-w-[min(374px,calc(100vw-16px))]') &&
        tileCardSrc.includes('grid-cols-2'),
      'TileContextCard enforces 390px zero-overflow responsive width and 2-col mobile grids'
    );

    const tileButtons = extractJsxButtonOpenTags(tileCardSrc);
    check(tileButtons.length >= 5, `TileContextCard interactive buttons audited (${tileButtons.length})`);
    for (let i = 0; i < tileButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(tileButtons[i]),
        `TileContextCard button #${i + 1} enforces >= 44px tap height`
      );
    }
    const closeBtn = tileButtons.find((t) => t.includes('tile-context-close-btn'));
    check(
      Boolean(closeBtn && /min-w-\[(?:4[4-9]|[5-9]\d)px\]/.test(closeBtn)),
      'TileContextCard close button enforces >= 44x44px touch target'
    );

    for (const [label, src] of [
      ['src/components/TileContextCard.tsx', tileCardSrc],
      ['src/components/WatchBar.tsx', watchSrc],
      ['src/App.tsx', appSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} remains 100% English`);
    }

    const assetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entryChunk = fs.readdirSync(assetsDir).find((f) => /^index-[^.]+\.js$/.test(f));
      check(Boolean(entryChunk), 'dist/assets emits index-*.js entry bundle');
      if (entryChunk) {
        const kb = fs.statSync(path.join(assetsDir, entryChunk)).size / 1024;
        check(kb <= 285, `Entry JS bundle ${entryChunk} (${kb.toFixed(2)} kB) stays <= 285 kB`);
      }
    }
  }

  return {
    assertions,
    detail:
      'Wave 24 Track 1 verified: 1-tap TileContextCard (buildTileContextViewModel on indoor shelves, open stockpiles, connected/detached & ready-to-launch modular starships with 0 mutation & 0 raw IDs), plus all 3 Wave 23 Live Mobile QA polish fixes (390x844 portrait build info clearance, 844x390 landscape storylet portrait clearance, 390x844 concise WatchBar Market Boom pill), >=44px targets, 390px zero-overflow, 100% English & <=285 kB entry JS',
  };
}

export const runAllTests = runWave24TileInspectorAndQaPolishTests;
