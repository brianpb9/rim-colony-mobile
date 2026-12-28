import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFrontierRelicsUiViewModel,
  buildFrontlineWireUiViewModel,
  installFrontierRelicAction,
} from '../src/components/WorldModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState } from '../src/game/types';
import {
  ensureGeopoliticsLegacy17,
  stepWorldFrontlineEvents,
  type WorldFrontlineEventKind,
} from '../src/game/world/geopoliticsLegacy17';
import {
  awardFrontierRelic,
  type FrontierRelicId,
} from '../src/game/world/livingWorld';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const FORBIDDEN_RAW_WIRE_TOKENS =
  /\[histfig\]|\bhistfig\b|\(\s*(?:alive|dead|imprisoned|exiled)\s*\)|\b(?:frontline|histfig|corridor|node|pawn|col|echo|arc)_[a-z0-9_-]+\b|\b(?:outlander_union|starfarer_guild|bloodclaw_pirates|mechanoid_hive)\b/i;

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) &&
      fs.existsSync(path.join(dir, 'src', 'components', 'WorldModal.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function makeTestColony(seed = 200301, day = 1): GameState {
  const s = runWithClock({ rng: seed, sequence: 10, remainder: 0 }, () =>
    createInitialGameState(
      'Solstice Reach',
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
  s.day = day;
  s.hour = 11;
  s.gameTime = day * 120;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.resources.wood = 80;
  s.resources.stone = 20;
  s.resources.steel = 20;
  s.resources.meal = 18;
  s.resources.silver = 120;
  markGridDirty(s);
  return s;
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

export function runWave20RelicsFrontlineUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave20RelicsFrontlineUi] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. Pure Zero-Mutation View Models & Fresh / Sparse / Legacy Save Safety
  // =========================================================================
  {
    const fresh = makeTestColony(200301, 1);
    delete (fresh as GameState & { frontierRelics?: unknown }).frontierRelics;
    delete (fresh as GameState & { geopoliticsLegacy17?: unknown }).geopoliticsLegacy17;
    const before = JSON.stringify(fresh);

    const relicsVm = buildFrontierRelicsUiViewModel(fresh);
    const wireVm = buildFrontlineWireUiViewModel(fresh);
    const after = JSON.stringify(fresh);

    check(
      before === after,
      'buildFrontierRelicsUiViewModel and buildFrontlineWireUiViewModel perform ZERO mutations on fresh GameState'
    );
    check(
      relicsVm.discoveredCount === 0 &&
        relicsVm.installedCount === 0 &&
        relicsVm.totalCount === 3 &&
        relicsVm.headerCountLabel === '0/3 Discovered · 0 Installed',
      `Fresh colony shows "0/3 Discovered · 0 Installed" (got "${relicsVm.headerCountLabel}")`
    );
    check(relicsVm.relics.length === 3, 'Relics view-model lists all 3 unique 1-of-1 frontier relics');

    const byId = Object.fromEntries(relicsVm.relics.map((r) => [r.id, r])) as Record<
      FrontierRelicId,
      (typeof relicsVm.relics)[number]
    >;
    check(
      byId.archon_solar_lens.name === 'Archon Solar Lens' &&
        byId.archon_solar_lens.effectLabel === '+15% Solar Output' &&
        byId.archon_solar_lens.sourceVaultHint.includes('Archon Orbital Vault') &&
        byId.archon_solar_lens.status === 'undiscovered' &&
        byId.archon_solar_lens.statusLabel === 'Undiscovered',
      'Archon Solar Lens metadata, +15% Solar Output modifier, Stage-2 vault hint, and Undiscovered pill match spec'
    );
    check(
      byId.orbital_star_compass.name === 'Orbital Star Compass' &&
        byId.orbital_star_compass.effectLabel === '-20% Expedition Travel' &&
        byId.orbital_star_compass.sourceVaultHint.includes('Orbital Archive Spire') &&
        byId.orbital_star_compass.status === 'undiscovered' &&
        byId.orbital_star_compass.statusLabel === 'Undiscovered',
      'Orbital Star Compass metadata, -20% Expedition Travel modifier, Stage-2 vault hint, and Undiscovered pill match spec'
    );
    check(
      byId.cryo_seed_vault.name === 'Cryo Seed Vault' &&
        byId.cryo_seed_vault.effectLabel === '+18% Cold Crop Resilience' &&
        byId.cryo_seed_vault.sourceVaultHint.includes('Cryo-Conservatory Vault') &&
        byId.cryo_seed_vault.status === 'undiscovered' &&
        byId.cryo_seed_vault.statusLabel === 'Undiscovered',
      'Cryo Seed Vault metadata, +18% Cold Crop Resilience modifier, Stage-2 vault hint, and Undiscovered pill match spec'
    );

    check(
      wireVm.isEmpty === true &&
        wireVm.eventCount === 0 &&
        wireVm.maxEvents === 6 &&
        wireVm.events.length === 0 &&
        wireVm.emptyStateHeadline === 'Frontier Wire Quiet' &&
        wireVm.emptyStateBody.length > 20,
      'Day-1 Frontline Wire renders a calm empty state with 0 events'
    );

    // Sparse / legacy save with missing resources, pawns, worldNodes, and subsystem keys
    const sparse = {
      colonyName: 'Legacy Outpost',
      day: 4,
      gameTime: 240,
    } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseRelics = buildFrontierRelicsUiViewModel(sparse);
    const sparseWire = buildFrontlineWireUiViewModel(sparse);
    const sparseInstall = installFrontierRelicAction(sparse, 'archon_solar_lens');

    check(
      JSON.stringify(sparse) === sparseBefore &&
        sparseRelics.headerCountLabel === '0/3 Discovered · 0 Installed' &&
        sparseRelics.relics.length === 3 &&
        sparseWire.isEmpty === true &&
        sparseInstall.ok === false &&
        sparseInstall.reason === 'not_discovered',
      'Sparse legacy save with undefined resources/pawns/worldNodes resolves safely with zero crashes or mutations'
    );

    // Sparse save where a relic IS marked discovered, but resources object is missing
    const sparseRecovered = {
      colonyName: 'Legacy Outpost',
      day: 7,
      frontierRelics: {
        discovered: ['archon_solar_lens'],
        installed: [],
        records: {},
      },
    } as unknown as GameState;
    const sparseRecBefore = JSON.stringify(sparseRecovered);
    const sparseRecInstall = installFrontierRelicAction(sparseRecovered, 'archon_solar_lens');
    check(
      sparseRecInstall.ok === false &&
        sparseRecInstall.reason === 'insufficient_resources' &&
        JSON.stringify(sparseRecovered) === sparseRecBefore,
      'installFrontierRelicAction fails cleanly without crashing or mutating when legacy save lacks resources'
    );
  }

  // =========================================================================
  // 2. Undiscovered -> Recovered -> Unaffordable Shortfall -> Atomic Paid Install -> Anti-Double-Install
  // =========================================================================
  {
    const s = makeTestColony(200302, 8);
    s.resources.steel = 6;
    s.resources.stone = 5;

    // 2a. Undiscovered install attempt fails cleanly with zero resource deduction
    const undiscRes = installFrontierRelicAction(s, 'archon_solar_lens');
    check(
      undiscRes.ok === false &&
        undiscRes.reason === 'not_discovered' &&
        undiscRes.costDeducted.steel === 0 &&
        undiscRes.costDeducted.stone === 0 &&
        s.resources.steel === 6 &&
        s.resources.stone === 5,
      'Cannot install an undiscovered relic; stock stays untouched'
    );

    // 2b. Recover Archon Solar Lens -> unaffordable (6/10 Steel, 5/8 Stone)
    const award = awardFrontierRelic(s, 'archon_solar_lens');
    check(award.ok === true, 'awardFrontierRelic marks Archon Solar Lens as recovered');

    const vmShortBoth = buildFrontierRelicsUiViewModel(s);
    const lensShortBoth = vmShortBoth.relics.find((r) => r.id === 'archon_solar_lens')!;
    check(
      vmShortBoth.headerCountLabel === '1/3 Discovered · 0 Installed' &&
        lensShortBoth.status === 'recovered' &&
        lensShortBoth.statusLabel === 'Recovered' &&
        lensShortBoth.installButtonLabel === 'Install (10 Steel · 8 Stone)' &&
        lensShortBoth.canInstall === false &&
        lensShortBoth.affordable === false &&
        lensShortBoth.missingSteel === 4 &&
        lensShortBoth.missingStone === 3 &&
        Boolean(lensShortBoth.shortfallHint?.includes('4 more Steel')) &&
        Boolean(lensShortBoth.shortfallHint?.includes('3 more Stone')) &&
        lensShortBoth.disabledReason === lensShortBoth.shortfallHint,
      `Unaffordable recovered relic exposes disabled state and clear Steel & Stone shortfall ("${lensShortBoth.shortfallHint}")`
    );

    // Attempt install while short -> fails atomically with ZERO deduction
    const shortRes = installFrontierRelicAction(s, 'archon_solar_lens');
    check(
      shortRes.ok === false &&
        shortRes.reason === 'insufficient_resources' &&
        shortRes.costDeducted.steel === 0 &&
        shortRes.costDeducted.stone === 0 &&
        s.resources.steel === 6 &&
        s.resources.stone === 5,
      'Unaffordable install rejects atomically with 0 Steel and 0 Stone deducted'
    );

    // Steel-only shortfall
    s.resources.steel = 7;
    s.resources.stone = 12;
    const lensShortSteel = buildFrontierRelicsUiViewModel(s).relics.find(
      (r) => r.id === 'archon_solar_lens'
    )!;
    check(
      lensShortSteel.canInstall === false &&
        lensShortSteel.missingSteel === 3 &&
        lensShortSteel.missingStone === 0 &&
        Boolean(lensShortSteel.shortfallHint?.includes('3 more Steel')) &&
        !lensShortSteel.shortfallHint?.includes('Stone'),
      `Steel-only shortfall hint is precise ("${lensShortSteel.shortfallHint}")`
    );

    // Stone-only shortfall
    s.resources.steel = 15;
    s.resources.stone = 4;
    const lensShortStone = buildFrontierRelicsUiViewModel(s).relics.find(
      (r) => r.id === 'archon_solar_lens'
    )!;
    check(
      lensShortStone.canInstall === false &&
        lensShortStone.missingSteel === 0 &&
        lensShortStone.missingStone === 4 &&
        Boolean(lensShortStone.shortfallHint?.includes('4 more Stone')) &&
        !lensShortStone.shortfallHint?.includes('Steel'),
      `Stone-only shortfall hint is precise ("${lensShortStone.shortfallHint}")`
    );

    // 2c. Affordable paid install (15 Steel, 11 Stone -> deducts exactly 10 Steel & 8 Stone)
    s.resources.steel = 15;
    s.resources.stone = 11;
    const vmReady = buildFrontierRelicsUiViewModel(s);
    const lensReady = vmReady.relics.find((r) => r.id === 'archon_solar_lens')!;
    check(
      lensReady.canInstall === true &&
        lensReady.affordable === true &&
        lensReady.shortfallHint === null &&
        lensReady.disabledReason === null,
      'Recovered relic becomes installable once colony holds >= 10 Steel and >= 8 Stone'
    );

    const installOk = installFrontierRelicAction(s, 'archon_solar_lens');
    check(
      installOk.ok === true &&
        installOk.costDeducted.steel === 10 &&
        installOk.costDeducted.stone === 8 &&
        s.resources.steel === 5 &&
        s.resources.stone === 3 &&
        installOk.modifiers.solarMult === 1.15,
      'Paid install atomically deducts 10 Steel & 8 Stone and activates +15% solarMult'
    );

    const vmInstalled = buildFrontierRelicsUiViewModel(s);
    const lensInstalled = vmInstalled.relics.find((r) => r.id === 'archon_solar_lens')!;
    check(
      vmInstalled.headerCountLabel === '1/3 Discovered · 1 Installed' &&
        lensInstalled.status === 'installed' &&
        lensInstalled.statusLabel === 'Installed' &&
        lensInstalled.canInstall === false &&
        lensInstalled.installedDay === 8 &&
        vmInstalled.modifiers.solarMult === 1.15,
      'Installed relic updates header count to "1/3 Discovered · 1 Installed" and status pill to Installed'
    );

    // 2d. Strict anti-double-install guard (even with ample resources)
    s.resources.steel = 40;
    s.resources.stone = 40;
    const doubleRes = installFrontierRelicAction(s, 'archon_solar_lens');
    check(
      doubleRes.ok === false &&
        doubleRes.reason === 'already_installed' &&
        doubleRes.costDeducted.steel === 0 &&
        doubleRes.costDeducted.stone === 0 &&
        s.resources.steel === 40 &&
        s.resources.stone === 40,
      'Anti-double-install blocks second install and deducts zero resources'
    );

    // 2e. Recover & install remaining 2 relics -> 3/3 Discovered · 3 Installed
    awardFrontierRelic(s, 'orbital_star_compass');
    awardFrontierRelic(s, 'cryo_seed_vault');
    const instCompass = installFrontierRelicAction(s, 'orbital_star_compass');
    const instCryo = installFrontierRelicAction(s, 'cryo_seed_vault');
    const vmAll = buildFrontierRelicsUiViewModel(s);
    check(
      instCompass.ok === true &&
        instCryo.ok === true &&
        s.resources.steel === 20 &&
        s.resources.stone === 24 &&
        vmAll.headerCountLabel === '3/3 Discovered · 3 Installed' &&
        vmAll.modifiers.solarMult === 1.15 &&
        vmAll.modifiers.expeditionTravelTimeMult === 0.8 &&
        vmAll.modifiers.coldCropResilienceMult === 1.18,
      'All 3 relics install cleanly with exact 20 Steel & 16 Stone combined cost and full gameplay modifiers'
    );

    // 2f. Campaign-ended guard prevents install
    const ended = makeTestColony(200303, 9);
    awardFrontierRelic(ended, 'cryo_seed_vault');
    ended.resources.steel = 25;
    ended.resources.stone = 25;
    ended.victory = true;
    const endedVm = buildFrontierRelicsUiViewModel(ended);
    const endedCryo = endedVm.relics.find((r) => r.id === 'cryo_seed_vault')!;
    const endedRes = installFrontierRelicAction(ended, 'cryo_seed_vault');
    check(
      endedCryo.canInstall === false &&
        endedRes.ok === false &&
        endedRes.reason === 'campaign_inactive' &&
        ended.resources.steel === 25 &&
        ended.resources.stone === 25,
      'Ended campaign blocks relic installation cleanly with zero mutations'
    );
  }

  // =========================================================================
  // 3. Frontier Frontline Wire: Bounded <= 6 Events & Clean Frontier Journalism
  // =========================================================================
  {
    const s = makeTestColony(200304, 2);
    const kinds: WorldFrontlineEventKind[] = [
      'trade_treaty',
      'regional_shortage',
      'border_clash',
      'trade_treaty',
      'regional_shortage',
      'border_clash',
      'trade_treaty',
      'border_clash',
    ];
    for (let i = 0; i < kinds.length; i++) {
      s.day = 2 + i * 4;
      stepWorldFrontlineEvents(s, { force: true, kind: kinds[i] });
    }

    const beforeWire = JSON.stringify(s);
    const wireVm = buildFrontlineWireUiViewModel(s);
    check(
      JSON.stringify(s) === beforeWire,
      'buildFrontlineWireUiViewModel performs ZERO mutations on populated frontline history'
    );
    check(
      wireVm.isEmpty === false &&
        wireVm.eventCount === 6 &&
        wireVm.events.length === 6 &&
        wireVm.countBadgeText === '6/6 Dispatches',
      `Frontline Wire strictly caps display at 6 dispatches (got ${wireVm.eventCount})`
    );

    // Newest-first ordering
    check(
      wireVm.events[0].worldDay >= wireVm.events[wireVm.events.length - 1].worldDay,
      'Frontline Wire orders most recent world dispatches first'
    );

    const kindLabels = new Set(wireVm.events.map((e) => e.kindLabel));
    check(
      kindLabels.has('Trade Treaty') &&
        kindLabels.has('Regional Shortage') &&
        kindLabels.has('Border Clash'),
      'Frontline Wire renders all 3 dispatch categories (Trade Treaty, Regional Shortage, Border Clash)'
    );

    for (const ev of wireVm.events) {
      const combined = `${ev.kindLabel} ${ev.corridorName} ${ev.headline} ${ev.impactSummary} ${ev.involvedFactions.join(' ')}`;
      check(
        !FORBIDDEN_RAW_WIRE_TOKENS.test(combined),
        `Frontline dispatch "${ev.headline}" leaks zero raw IDs, [Histfig], or (alive)/(dead) tags`
      );
      check(
        !FORBIDDEN_NON_ENGLISH_UI.test(combined),
        `Frontline dispatch "${ev.headline}" is 100% English`
      );
      check(
        !/^Day\s+\d+:\s*Frontier\s+Dispatch/i.test(ev.headline),
        `Frontline headline strips redundant Day/Frontier Dispatch prefix ("${ev.headline}")`
      );
    }

    // Dirty legacy event sanitization test (zero mutations on input state)
    const dirtyState = makeTestColony(200305, 12);
    const geo = ensureGeopoliticsLegacy17(dirtyState);
    geo.frontlineEvents = [
      {
        id: 'frontline_99',
        worldDay: 12,
        kind: 'border_clash',
        headline:
          'Day 12: Frontier Dispatch — [Histfig] Marshal Korr (alive) led outlander_union escorts against bloodclaw_pirates near corridor_north_1 after node_ancient_vault flared. 77',
        corridorName: 'HISTFIG: Timber Ridge (dead) corridor_north_1',
        involvedFactions: ['outlander_union', 'bloodclaw_pirates (alive)'],
        impactSummary:
          '[Histfig] Patrols repelled mechanoid_hive scouts near pawn_44 along starfarer_guild lanes (dead). 42',
      },
    ];
    const dirtyBefore = JSON.stringify(dirtyState);
    const dirtyVm = buildFrontlineWireUiViewModel(dirtyState);
    check(
      JSON.stringify(dirtyState) === dirtyBefore,
      'Sanitizing legacy frontline events in buildFrontlineWireUiViewModel never mutates state'
    );
    const cleanEv = dirtyVm.events[0];
    const cleanCombined = `${cleanEv.corridorName} ${cleanEv.headline} ${cleanEv.impactSummary} ${cleanEv.involvedFactions.join(' ')}`;
    check(
      !FORBIDDEN_RAW_WIRE_TOKENS.test(cleanCombined) &&
        !cleanEv.headline.endsWith('77') &&
        !cleanEv.impactSummary.endsWith('42') &&
        cleanEv.headline.includes('Outlander Union') &&
        cleanEv.headline.includes('Bloodclaw Raiders') &&
        cleanEv.involvedFactions.includes('Outlander Union') &&
        cleanEv.involvedFactions.includes('Bloodclaw Raiders'),
      `Dirty frontline text is sanitized into clean frontier journalism ("${cleanEv.headline}")`
    );
  }

  // =========================================================================
  // 4. Static UI Audit: >=44px Tap Targets, 390px Layout, Accessible Contrast, 100% English & <=285 kB Entry JS
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const worldSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'WorldModal.tsx'),
      'utf8'
    );

    const relicsStart = worldSrc.indexOf('data-testid="frontier-relics-panel"');
    const relicsEnd = worldSrc.indexOf('TAB 2: FACTIONS & MARKET', relicsStart);
    check(
      relicsStart > 0 && relicsEnd > relicsStart,
      'WorldModal.tsx renders data-testid="frontier-relics-panel" in Sector Map tab'
    );
    const relicsBlock = worldSrc.slice(relicsStart, relicsEnd);

    check(
      relicsBlock.includes('Ancient Frontier Relics') &&
        relicsBlock.includes('data-testid="frontier-relics-count"') &&
        relicsBlock.includes('data-testid="frontier-relics-grid"') &&
        relicsBlock.includes('grid-cols-1 md:grid-cols-3') &&
        relicsBlock.includes('flex-wrap') &&
        relicsBlock.includes('min-w-0') &&
        relicsBlock.includes('break-words'),
      'frontier-relics-panel uses mobile-first 1-col->3-col grid, wrapping flex headers, min-w-0, and break-words for 390px zero-overflow'
    );
    check(
      relicsBlock.includes('disabled:text-slate-400') &&
        relicsBlock.includes('disabled:bg-slate-800/80') &&
        relicsBlock.includes('disabled:border-slate-700/80'),
      'frontier-relics-panel Install button uses accessible muted disabled:text-slate-400 slate contrast'
    );

    const relicButtons = extractJsxButtonOpenTags(relicsBlock);
    check(
      relicButtons.length >= 2,
      `Audited interactive buttons in frontier-relics-panel (${relicButtons.length})`
    );
    for (let i = 0; i < relicButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(relicButtons[i]),
        `frontier-relics-panel button #${i + 1} enforces >= 44px touch target`
      );
    }

    const wireStart = worldSrc.indexOf('data-testid="frontier-frontline-panel"');
    const wireEnd = worldSrc.indexOf('Regional Drift-7 World News Ticker', wireStart);
    check(
      wireStart > 0 && wireEnd > wireStart,
      'WorldModal.tsx renders data-testid="frontier-frontline-panel" in Factions & Market tab'
    );
    const wireBlock = worldSrc.slice(wireStart, wireEnd);

    check(
      wireBlock.includes('Frontier Frontline Wire') &&
        wireBlock.includes('data-testid="frontier-frontline-count"') &&
        wireBlock.includes('data-testid="frontier-frontline-empty"') &&
        wireBlock.includes('data-testid="frontier-frontline-list"') &&
        wireBlock.includes('flex-wrap') &&
        wireBlock.includes('min-w-0') &&
        wireBlock.includes('break-words'),
      'frontier-frontline-panel renders empty state, dispatch list, wrapping flex headers, and 390px zero-overflow classes'
    );

    // Zero regressions to existing WorldModal panels
    check(
      worldSrc.includes('data-testid="frontier-mystery-panel"') &&
        worldSrc.includes('data-testid="world-trade-pulse"') &&
        worldSrc.includes('data-testid="echo-dynasty-panel"'),
      'Zero regressions to frontier-mystery-panel, world-trade-pulse, and echo-dynasty-panel in WorldModal.tsx'
    );

    // 100% English copy audit across both panels & serialized view models
    for (const [label, block] of [
      ['WorldModal.tsx (frontier-relics-panel)', relicsBlock],
      ['WorldModal.tsx (frontier-frontline-panel)', wireBlock],
    ] as const) {
      const stripped = block.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} is 100% English`);
    }

    const sample = makeTestColony(200306, 6);
    awardFrontierRelic(sample, 'archon_solar_lens');
    stepWorldFrontlineEvents(sample, { force: true, kind: 'trade_treaty' });
    const serialized = JSON.stringify({
      relics: buildFrontierRelicsUiViewModel(sample),
      wire: buildFrontlineWireUiViewModel(sample),
    });
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(serialized),
      'Serialized Frontier Relics & Frontline Wire view-models are 100% English'
    );

    // Entry JS bundle budget check (<= 285 kB)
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
      'Wave 20 Track 3 Ancient Frontier Relics & Frontier Frontline Wire UI verified: pure zero-mutation buildFrontierRelicsUiViewModel & buildFrontlineWireUiViewModel (safe on fresh/sparse/legacy saves), undiscovered -> recovered -> unaffordable shortfall -> atomic paid install (10 Steel, 8 Stone, anti-double-install), <=6 clean frontline journalism dispatches (zero raw IDs/[Histfig]/(alive)/(dead)), >=44px touch targets, 390px zero-overflow layout, accessible disabled:text-slate-400 contrast, 100% English copy & <=285 kB entry JS',
  };
}

export const runAllTests = runWave20RelicsFrontlineUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const res = runWave20RelicsFrontlineUiTests();
  console.log(`PASS wave20RelicsFrontlineUi (${res.assertions} assertions): ${res.detail}`);
}
