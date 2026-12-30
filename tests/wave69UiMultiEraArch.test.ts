import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  EraForgeRoadmapModal,
  buildMultiEraArchitectureViewModel,
} from '../src/components/EraForgeRoadmapModal';
import {
  TileContextCard,
  buildTileContextViewModel,
  buildTileMultiEraArchInfo,
} from '../src/components/TileContextCard';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  CIVILIZATION_WING_CATALOG,
  CIVILIZATION_WING_IDS,
  MULTI_ERA_MATERIAL_TIERS,
  MULTI_ERA_MATERIAL_TIER_ORDER,
  commissionWingConstruction,
  createMultiEraArchitectureState,
  serializeMultiEraArchitectureForSave,
  stepMultiEraArchitectureDaily,
  type CivilizationWingId,
  type MultiEraArchitectureState,
  type MultiEraBiome,
  type MultiEraMaterialTierId,
} from '../src/game/systems/architecturalEvolution';
import type { GameState, StructureType } from '../src/game/types';

export interface Wave69UiMultiEraArchTestReport {
  passed: number;
  assertions: number;
  summary: string;
}

type Wave69TestState = GameState & {
  livingExpansion?: {
    multiEraArch?: unknown;
    crossDlcSynergy?: unknown;
    [key: string]: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|sekolah|anak|kampung|rumah)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:bio_alloy|crystal_alloy|xeno_bio|photonic_ascension|hospital_wing|throne_sanctuary|academy_university|biotech_gene_lab|orbital_spaceport|not_started|under_construction|signal_chip|nano_structuring_chip|xeno_decoding|alien_xeno_decoding|zero_point|zero_point_generator|alien_tech|medicine_craft|sacred_doctrines|grand_architecture|biotech_gestation|biotech_mechs|mechanized_farming|transport_pods|insulate_biome_rooms|upgrade_material_tier|commission_wing|continue_wing_construction|unlock_prerequisite|expand_power_grid|expand_citadel_district|wood_wall|stone_wall|steel_wall|plasteel_wall|bio_alloy_wall|wood_floor|stone_floor|raw_food|school_desk|xeno_lab|xeno_forge|android_cradle|synth_kitchen|zero_point_gen|ship_reactor|ship_beam|ship_engine|ship_ai_core|ship_casket|med_bed|research_bench|multi_analyzer)\b/;

const GENERIC_SNAKE_CASE_RE = /\b[a-z]{2,}_[a-z0-9_]{2,}\b/;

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

function makeTestColony(
  seed: number,
  opts?: { day?: number; biome?: MultiEraBiome; name?: string }
): Wave69TestState {
  const biome = opts?.biome ?? 'temperate';
  const day = opts?.day ?? 12;
  const s = runWithClock({ rng: seed, sequence: 6902, remainder: 0 }, () =>
    createInitialGameState(
      opts?.name ?? 'Aurora Bastion',
      biome,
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
  ) as Wave69TestState;

  s.day = day;
  s.hour = 11.5;
  s.gameTime = day * 240;
  s.season = biome === 'tundra' ? 'winter' : biome === 'desert' ? 'summer' : 'spring';
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.nextEventAt = 1e7;
  s.crashPods = [];
  s.alerts = [];
  s.eventHistory = [];
  s.eventLog = [];
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 4);

  const names = ['Elena Vance', 'Marcus Cole', 'Talia Reid', 'Owen Frost'];
  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.name = names[i] ?? `Colonist ${i + 1}`;
    p.dead = false;
    p.downed = false;
    p.isYouth = false;
    p.age = 26 + i * 3;
    p.awayOnExpeditionId = undefined;
    p.x = 12 + i;
    p.y = 12;
    p.hp = p.maxHp;
    p.skills.construction = 12;
    p.skills.intellectual = 12;
    p.skills.medical = 10;
  }

  for (let y = 0; y < s.height; y += 1) {
    for (let x = 0; x < s.width; x += 1) {
      const tile = s.tiles[y][x];
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.structure = null;
      tile.blueprint = null;
      tile.zone = 'none';
      tile.designation = 'none';
      tile.fire = 0;
      tile.filth = 0;
    }
  }

  s.landing = { x: 14, y: 14, landform: 'plains' };
  s.resources.wood = 200;
  s.resources.stone = 200;
  s.resources.steel = 200;
  s.resources.component = 15;
  s.resources.silver = 500;
  s.resources.meal = 40;
  s.resources.raw_food = 40;
  s.resources.medicine = 12;

  markGridDirty(s);
  return s;
}

function placeStructure(
  state: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const tile = state.tiles[y]?.[x];
  if (!tile) return;
  const maxHp = STRUCTURES[type].maxHp;
  tile.structure = { type, hp: maxHp, maxHp };
}

function buildEnclosedRoom(
  state: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall' | 'bio_alloy_wall' = 'stone_wall',
  floor: 'wood_floor' | 'stone_floor' = 'stone_floor'
): void {
  const doorDx = Math.floor(w / 2);
  for (let dy = 0; dy < h; dy += 1) {
    for (let dx = 0; dx < w; dx += 1) {
      const x = x0 + dx;
      const y = y0 + dy;
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      tile.terrain = floor;
      const isEdge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      if (isEdge) {
        placeStructure(state, x, y, dy === h - 1 && dx === doorDx ? 'door' : wall);
      } else {
        tile.structure = null;
      }
    }
  }
  markGridDirty(state);
}

function renderEraModal(
  state: GameState,
  callbacks?: {
    onUpgradeMaterialTier?: (tier: MultiEraMaterialTierId) => void;
    onCommissionWing?: (wingId: CivilizationWingId) => void;
    onInsulateBiomeRooms?: () => void;
  }
): string {
  return renderToStaticMarkup(
    React.createElement(EraForgeRoadmapModal, {
      state,
      open: true,
      onClose: () => {},
      onChange: () => {},
      ...(callbacks ?? {}),
    })
  );
}

function renderTileCard(
  state: GameState,
  tx: number,
  ty: number,
  opts?: {
    compactLandscape?: boolean;
    onUpgradeMaterialTier?: (tier: MultiEraMaterialTierId) => void;
    onInsulateBiomeRooms?: () => void;
  }
): string {
  return renderToStaticMarkup(
    React.createElement(TileContextCard, {
      state,
      tx,
      ty,
      compactLandscape: opts?.compactLandscape ?? false,
      onClose: () => {},
      onOpenDepotLedger: () => {},
      onDeconstruct: () => {},
      onLaunchStarship: () => {},
      ...(opts?.onUpgradeMaterialTier ? { onUpgradeMaterialTier: opts.onUpgradeMaterialTier } : {}),
      ...(opts?.onInsulateBiomeRooms ? { onInsulateBiomeRooms: opts.onInsulateBiomeRooms } : {}),
    })
  );
}

export function runWave69UiMultiEraArchTests(): Wave69UiMultiEraArchTestReport {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`wave69UiMultiEraArch failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Absent & Idle { v: 1 } Graceful Wood-Tier Fallback + Zero-Mutation
  // =========================================================================
  {
    const absent = makeTestColony(6901, { day: 3, biome: 'temperate' });
    absent.resources.stone = 20;
    absent.resources.silver = 10;
    absent.research.unlocked = {};
    const beforeAbsent = JSON.stringify(absent);
    const frozenAbsent = deepFreeze(structuredClone(absent));

    const vmAbsent = buildMultiEraArchitectureViewModel(frozenAbsent);
    const htmlAbsent = renderEraModal(frozenAbsent);
    const textAbsent = stripHtmlTags(htmlAbsent);

    check(JSON.stringify(absent) === beforeAbsent, 'Absent state causes ZERO GameState mutation');
    check(vmAbsent.persistedFormat === 'absent', 'Absent livingExpansion.multiEraArch reports absent format');
    check(vmAbsent.currentTier === 'wood' && vmAbsent.currentTierRank === 1, 'Absent falls back to Tier 1 wood');
    check(vmAbsent.currentTierLabel === 'Timber Frontier', 'Absent displays Timber Frontier label');
    check(vmAbsent.wallHp === 140 && vmAbsent.wallHpLabel === '140 HP', 'Absent Wood tier reports 140 HP');
    check(vmAbsent.tiers.length === 5, 'Material evolution ladder renders all 5 material tiers');
    check(vmAbsent.wings.length === 5, 'Megastructure wings deck renders all 5 specialized wings');
    check(vmAbsent.operationalWingTypesCount === 0, 'Fresh colony reports 0/5 wings operational');
    check(
      vmAbsent.nextTierUpgrade !== null &&
        vmAbsent.nextTierUpgrade.targetTier === 'stone' &&
        vmAbsent.nextTierUpgrade.canUpgrade === false &&
        Boolean(vmAbsent.nextTierUpgrade.disabledReason?.includes('Stonecutting')),
      'Wood -> Stone upgrade honestly locks when Stonecutting prerequisite is missing'
    );
    check(
      htmlAbsent.includes('data-testid="wave69-multi-era-arch-panel"') &&
        htmlAbsent.includes('data-testid="wave69-material-ladder"') &&
        htmlAbsent.includes('data-testid="wave69-megastructure-wings-grid"') &&
        htmlAbsent.includes('data-testid="wave69-biome-thermal-blueprint-card"') &&
        htmlAbsent.includes('data-testid="wave69-upgrade-material-tier-btn"') &&
        htmlAbsent.includes('data-testid="wave69-upgrade-tier-hint"'),
      'EraForgeRoadmapModal SSR renders full Wave 69 Multi-Era panel testids cleanly'
    );
    check(
      textAbsent.includes('Multi-Era Architecture & Megastructure Wings') &&
        textAbsent.includes('Timber Frontier') &&
        textAbsent.includes('Masonry Keep') &&
        textAbsent.includes('Reinforced Citadel') &&
        textAbsent.includes('Living Bio-Alloy Bulwark') &&
        textAbsent.includes('Photonic Crystal-Alloy Bastion'),
      'EraForgeRoadmapModal SSR displays all 5 canonical material tier labels'
    );
    check(
      textAbsent.includes('Upgrade to Masonry Keep') &&
        textAbsent.includes('Stonecutting') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(textAbsent) &&
        !GENERIC_SNAKE_CASE_RE.test(textAbsent) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(textAbsent),
      'Absent Wood SSR is 100% plain English with 0 raw snake_case leaks'
    );

    // Idle stub { v: 1 } (both object & JSON string)
    const idleObj = makeTestColony(6902, { day: 4, biome: 'temperate' });
    idleObj.livingExpansion = { multiEraArch: { v: 1 } };
    const vmIdleObj = buildMultiEraArchitectureViewModel(deepFreeze(structuredClone(idleObj)));
    check(
      vmIdleObj.persistedFormat === 'idle' &&
        vmIdleObj.currentTier === 'wood' &&
        vmIdleObj.wallHp === 140 &&
        vmIdleObj.hasExplicitMultiEraArch === false,
      'Idle object stub { v: 1 } gracefully falls back to fresh Wood-tier state'
    );

    const idleStr = makeTestColony(6903, { day: 4, biome: 'temperate' });
    idleStr.livingExpansion = { multiEraArch: JSON.stringify({ v: 1 }) };
    const vmIdleStr = buildMultiEraArchitectureViewModel(deepFreeze(structuredClone(idleStr)));
    check(
      vmIdleStr.persistedFormat === 'idle' &&
        vmIdleStr.currentTier === 'wood' &&
        vmIdleStr.wallHp === 140,
      'Idle string stub "{\"v\":1}" gracefully falls back to fresh Wood-tier state'
    );
  }

  // =========================================================================
  // 2. 5-Tier Material Evolution Ladder SSR: Wood -> Stone -> Bio-Alloy -> Photonic Crystal-Alloy
  // =========================================================================
  {
    // 2a. Wood funded + Stonecutting unlocked -> Upgrade to Masonry Keep ENABLED
    const woodReady = makeTestColony(6910, { day: 12, biome: 'temperate' });
    woodReady.research.unlocked.stonecutting = true;
    woodReady.resources.stone = 250;
    woodReady.resources.silver = 120;
    const vmWoodReady = buildMultiEraArchitectureViewModel(woodReady);
    const htmlWoodReady = renderEraModal(woodReady, {
      onUpgradeMaterialTier: () => {},
    });
    check(
      vmWoodReady.nextTierUpgrade?.canUpgrade === true &&
        vmWoodReady.nextTierUpgrade.disabledReason === null &&
        vmWoodReady.nextTierUpgrade.cost.stone === 144 &&
        vmWoodReady.nextTierUpgrade.cost.silver === 48,
      'Funded Wood colony with Stonecutting enables 24-tile upgrade to Masonry Keep (144 Stone, 48 Silver)'
    );
    check(
      htmlWoodReady.includes('data-testid="wave69-upgrade-material-tier-btn"') &&
        !htmlWoodReady.includes('data-testid="wave69-upgrade-tier-hint"'),
      'Enabled Wood -> Stone upgrade renders active button with no blocked hint'
    );

    // 2b. Wood with Stonecutting unlocked but resource shortfall -> honest shortfall hint
    const woodBroke = makeTestColony(6911, { day: 12, biome: 'temperate' });
    woodBroke.research.unlocked.stonecutting = true;
    woodBroke.resources.stone = 44;
    woodBroke.resources.silver = 10;
    const vmWoodBroke = buildMultiEraArchitectureViewModel(woodBroke);
    const htmlWoodBroke = renderEraModal(woodBroke);
    const textWoodBroke = stripHtmlTags(htmlWoodBroke);
    check(
      vmWoodBroke.nextTierUpgrade?.canUpgrade === false &&
        vmWoodBroke.nextTierUpgrade.shortfall.stone === 100 &&
        vmWoodBroke.nextTierUpgrade.shortfall.silver === 38 &&
        Boolean(vmWoodBroke.nextTierUpgrade.disabledReason?.includes('100 Stone')) &&
        Boolean(vmWoodBroke.nextTierUpgrade.disabledReason?.includes('38 Silver')),
      'Wood -> Stone shortfall reports exact 100 Stone, 38 Silver shortage'
    );
    check(
      htmlWoodBroke.includes('disabled=""') &&
        htmlWoodBroke.includes('disabled:text-slate-400') &&
        textWoodBroke.includes('100 Stone'),
      'Shortfall renders disabled upgrade button with disabled:text-slate-400 and shortfall text'
    );

    // 2c. Stone Tier (Masonry Keep, 320 HP) -> next Reinforced Citadel (460 HP)
    const stoneColony = makeTestColony(6912, { day: 34, biome: 'temperate' });
    const stoneArch = createMultiEraArchitectureState({
      day: 34,
      biome: 'temperate',
      currentMaterialTier: 'stone',
      upgradedTileCount: 20,
      unlockedTech: ['stonecutting', 'electricity', 'metallurgy'],
    });
    stoneColony.livingExpansion = {
      multiEraArch: serializeMultiEraArchitectureForSave(stoneArch, { compact: true }),
    };
    stoneColony.resources.steel = 300;
    stoneColony.resources.component = 25;
    stoneColony.resources.silver = 400;
    const vmStone = buildMultiEraArchitectureViewModel(deepFreeze(structuredClone(stoneColony)));
    const htmlStone = renderEraModal(stoneColony);
    const textStone = stripHtmlTags(htmlStone);
    check(
      vmStone.currentTier === 'stone' &&
        vmStone.currentTierRank === 2 &&
        vmStone.wallHp === 320 &&
        vmStone.nextTierUpgrade?.targetTier === 'steel' &&
        vmStone.nextTierUpgrade.canUpgrade === true &&
        vmStone.nextTierUpgrade.cost.steel === 200 &&
        vmStone.nextTierUpgrade.cost.component === 20,
      'Stone colony (20 tiles) computes exact Steel Citadel upgrade (200 Steel, 20 Components, 120 Silver)'
    );
    check(
      textStone.includes('Tier 2/5 · 320 HP') &&
        textStone.includes('Upgrade to Reinforced Citadel') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(textStone),
      'Stone colony SSR shows Tier 2/5 · 320 HP and Upgrade to Reinforced Citadel cleanly'
    );

    // 2d. Living Bio-Alloy Bulwark (580 HP, +3 HP/s self-repair) — missing boss chip locks Crystal-Alloy
    const bioLocked = makeTestColony(6913, { day: 120, biome: 'temperate' });
    const bioArch = createMultiEraArchitectureState({
      day: 120,
      biome: 'temperate',
      currentMaterialTier: 'bio_alloy',
      upgradedTileCount: 16,
      unlockedTech: ['stonecutting', 'electricity', 'metallurgy', 'xeno_decoding', 'zero_point'],
      bossChips: { signal_chip: 0, nano_structuring_chip: 0 },
    });
    bioLocked.livingExpansion = {
      multiEraArch: serializeMultiEraArchitectureForSave(bioArch, { compact: true }),
    };
    bioLocked.resources.steel = 600;
    bioLocked.resources.component = 80;
    bioLocked.resources.silver = 2000;
    const vmBioLocked = buildMultiEraArchitectureViewModel(deepFreeze(structuredClone(bioLocked)));
    const htmlBioLocked = renderEraModal(bioLocked);
    const textBioLocked = stripHtmlTags(htmlBioLocked);
    check(
      vmBioLocked.currentTier === 'bio_alloy' &&
        vmBioLocked.wallHp === 580 &&
        vmBioLocked.selfRepairHpPerSec === 3 &&
        vmBioLocked.nextTierUpgrade?.targetTier === 'crystal_alloy' &&
        vmBioLocked.nextTierUpgrade.canUpgrade === false &&
        Boolean(vmBioLocked.nextTierUpgrade.disabledReason?.includes('Nano Structuring Chip or Signal Chip')),
      'Bio-Alloy tier shows 580 HP, +3 HP/s self-repair, and locks Crystal-Alloy without a Mechanoid Boss Chip'
    );
    check(
      textBioLocked.includes('Living Bio-Alloy Bulwark') &&
        textBioLocked.includes('+3 HP/s') &&
        textBioLocked.includes('Nano Structuring Chip or Signal Chip') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(textBioLocked) &&
        !GENERIC_SNAKE_CASE_RE.test(textBioLocked),
      'Bio-Alloy SSR renders plain-English boss chip requirement with 0 raw snake_case'
    );

    // Unlock Crystal-Alloy via signal_chip in livingExpansion.crossDlcSynergy!
    bioLocked.livingExpansion = {
      ...bioLocked.livingExpansion,
      crossDlcSynergy: { chips: { signal_chip: 1, nano_structuring_chip: 0 } },
    };
    const vmBioUnlocked = buildMultiEraArchitectureViewModel(bioLocked);
    check(
      vmBioUnlocked.nextTierUpgrade?.canUpgrade === true &&
        vmBioUnlocked.nextTierUpgrade.missingPrerequisites.length === 0,
      'Signal Chip in crossDlcSynergy unlocks Photonic Crystal-Alloy Bastion upgrade'
    );

    // 2e. Photonic Crystal-Alloy Bastion (Tier 5/5, 740 HP, +4 HP/s, +12% Thermal Insulation, +8% Room Impressiveness)
    const crystalColony = makeTestColony(6914, { day: 210, biome: 'tundra' });
    const crystalArch = createMultiEraArchitectureState({
      day: 210,
      biome: 'tundra',
      currentMaterialTier: 'crystal_alloy',
      upgradedTileCount: 32,
      insulatedRoomCount: 6,
      totalRoomCount: 6,
      unlockedTech: [
        'stonecutting',
        'electricity',
        'metallurgy',
        'xeno_decoding',
        'zero_point',
      ],
      bossChips: { signal_chip: 1, nano_structuring_chip: 1 },
    });
    crystalColony.livingExpansion = {
      multiEraArch: serializeMultiEraArchitectureForSave(crystalArch, { mode: 'rich' }),
    };
    const vmCrystal = buildMultiEraArchitectureViewModel(deepFreeze(structuredClone(crystalColony)));
    const htmlCrystal = renderEraModal(crystalColony);
    const textCrystal = stripHtmlTags(htmlCrystal);
    check(
      vmCrystal.persistedFormat === 'rich' &&
        vmCrystal.currentTier === 'crystal_alloy' &&
        vmCrystal.currentTierRank === 5 &&
        vmCrystal.wallHp === 740 &&
        vmCrystal.selfRepairHpPerSec === 4 &&
        vmCrystal.thermalInsulationBonusPct === 12 &&
        vmCrystal.roomImpressivenessBonusPct === 8 &&
        vmCrystal.nextTierUpgrade === null &&
        vmCrystal.tiers.every((t) => t.reached),
      'Photonic Crystal-Alloy Bastion reaches Tier 5/5 (740 HP, +4 HP/s, +12% Thermal, +8% Impressiveness, no next tier)'
    );
    check(
      htmlCrystal.includes('data-testid="wave69-max-tier-banner"') &&
        !htmlCrystal.includes('data-testid="wave69-upgrade-material-tier-btn"') &&
        textCrystal.includes('Photonic Crystal-Alloy Bastion') &&
        textCrystal.includes('+4 HP/s') &&
        textCrystal.includes('+12% Thermal Insulation') &&
        textCrystal.includes('+8% Room Impressiveness') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(textCrystal) &&
        !GENERIC_SNAKE_CASE_RE.test(textCrystal),
      'Photonic Crystal-Alloy SSR displays peak bastion banner, all bonuses, and 0 raw snake_case'
    );
  }

  // =========================================================================
  // 3. All 5 Specialized Megastructure Wings (Not Started, Under Construction, Operational N/3, Max 3/3)
  // =========================================================================
  {
    const wingColony = makeTestColony(6920, { day: 150, biome: 'temperate' });
    let arch = createMultiEraArchitectureState({
      day: 140,
      biome: 'temperate',
      currentMaterialTier: 'bio_alloy',
      upgradedTileCount: 24,
      resources: { wood: 1000, stone: 1000, steel: 3000, component: 120, silver: 6000 },
      unlockedTech: [
        'stonecutting',
        'electricity',
        'metallurgy',
        'medicine_craft',
        'sacred_doctrines',
        'grand_architecture',
        'biotech_gestation',
        'transport_pods',
        'starship',
        'xeno_decoding',
      ],
    });
    // Hospital Wing -> Operational 1/3
    arch = commissionWingConstruction(arch, 'hospital_wing', { day: 140 }).state;
    arch = stepMultiEraArchitectureDaily(arch, { days: 4, powered: true }).state;
    // Throne Sanctuary -> Operational 2/3 (verify stacked bonus +23%!)
    arch = commissionWingConstruction(arch, 'throne_sanctuary', { day: 144 }).state;
    arch = stepMultiEraArchitectureDaily(arch, { days: 5, powered: true }).state;
    arch = commissionWingConstruction(arch, 'throne_sanctuary', { day: 149 }).state;
    arch = stepMultiEraArchitectureDaily(arch, { days: 5, powered: true }).state;
    // Academy University -> Under Construction 2/5 steps
    arch = commissionWingConstruction(arch, 'academy_university', { day: 154 }).state;
    arch = stepMultiEraArchitectureDaily(arch, { days: 2, powered: true }).state;
    // Biotech Gene Lab -> Not Started (eligible & affordable)
    // Orbital Spaceport -> Not Started (unaffordable shortfall test)

    wingColony.livingExpansion = {
      multiEraArch: serializeMultiEraArchitectureForSave(arch, { compact: true }),
    };
    wingColony.resources.wood = 200;
    wingColony.resources.stone = 200;
    wingColony.resources.steel = 300; // enough for biotech_gene_lab (240) but short for orbital_spaceport (380)
    wingColony.resources.component = 15; // enough for biotech_gene_lab (12) but short for orbital_spaceport (20)
    wingColony.resources.silver = 500; // enough for biotech_gene_lab (420) but short for orbital_spaceport (750)

    const vmWings = buildMultiEraArchitectureViewModel(deepFreeze(structuredClone(wingColony)));
    const htmlWings = renderEraModal(wingColony, { onCommissionWing: () => {} });
    const textWings = stripHtmlTags(htmlWings);

    check(
      vmWings.operationalWingTypesCount === 2 &&
        vmWings.totalOperationalWings === 3 &&
        vmWings.underConstructionWingsCount === 1,
      'Wing counters accurately report 2/5 distinct operational types, 3 total operational, 1 under construction'
    );

    const hosp = vmWings.wings.find((w) => w.wingId === 'hospital_wing')!;
    const throne = vmWings.wings.find((w) => w.wingId === 'throne_sanctuary')!;
    const acad = vmWings.wings.find((w) => w.wingId === 'academy_university')!;
    const gene = vmWings.wings.find((w) => w.wingId === 'biotech_gene_lab')!;
    const space = vmWings.wings.find((w) => w.wingId === 'orbital_spaceport')!;

    check(
      hosp.status === 'operational' &&
        hosp.statusLabel === 'Operational 1/3' &&
        hosp.powerDrawW === 220 &&
        hosp.canCommission === true,
      'Hospital Wing reports Operational 1/3, 220W, and allows commissioning expansion copy'
    );
    check(
      throne.status === 'operational' &&
        throne.statusLabel === 'Operational 2/3' &&
        throne.powerDrawW === 80 &&
        throne.activeBonusSummary.includes('+23% majesty'),
      'Throne Sanctuary reports Operational 2/3, 80W, and +23% scaled majesty bonus'
    );
    check(
      acad.status === 'under_construction' &&
        acad.statusLabel === 'Under Construction 2/5 steps' &&
        acad.powerDrawW === 240 &&
        acad.canCommission === false &&
        Boolean(acad.disabledReason?.includes('2/5 steps')),
      'Grand Academy Wing reports Under Construction 2/5 steps, 240W, and disables re-commissioning'
    );
    check(
      gene.status === 'not_started' &&
        gene.statusLabel === 'Not Started' &&
        gene.powerDrawW === 380 &&
        gene.canCommission === true,
      'Biotech Gene Lab reports Not Started, 380W, and enables Commission Wing when affordable'
    );
    check(
      space.status === 'not_started' &&
        space.statusLabel === 'Not Started' &&
        space.powerDrawW === 520 &&
        space.canCommission === false &&
        space.shortfall.steel === 80 &&
        space.shortfall.component === 5 &&
        space.shortfall.silver === 250,
      'Orbital Spaceport reports Not Started, 520W, and exact shortfall (80 Steel, 5 Components, 250 Silver)'
    );

    for (const wingId of CIVILIZATION_WING_IDS) {
      const spec = CIVILIZATION_WING_CATALOG[wingId];
      const testid = `data-testid="wave69-wing-${wingId.replace(/_/g, '-')}"`;
      const btnId = `data-testid="wave69-commission-wing-${wingId.replace(/_/g, '-')}"`;
      check(
        htmlWings.includes(testid) && htmlWings.includes(btnId) && textWings.includes(spec.label),
        `EraForgeRoadmapModal SSR renders ${spec.label} card and Commission Wing button`
      );
    }
    check(
      textWings.includes('Operational 1/3') &&
        textWings.includes('Operational 2/3') &&
        textWings.includes('Under Construction 2/5 steps') &&
        textWings.includes('Not Started') &&
        textWings.includes('220W') &&
        textWings.includes('80W') &&
        textWings.includes('240W') &&
        textWings.includes('380W') &&
        textWings.includes('520W') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(textWings) &&
        !GENERIC_SNAKE_CASE_RE.test(textWings),
      'All 5 Megastructure Wings render statuses, wattages, and bonuses with 0 raw snake_case'
    );

    // Maxed wing (3/3 copies) disables Commission Wing cleanly
    let maxedArch = createMultiEraArchitectureState({
      day: 160,
      biome: 'temperate',
      currentMaterialTier: 'stone',
      resources: { wood: 1000, stone: 1000, steel: 2000, component: 80, silver: 4000 },
      unlockedTech: ['stonecutting', 'electricity', 'medicine_craft'],
    });
    for (let copy = 0; copy < 3; copy += 1) {
      maxedArch = commissionWingConstruction(maxedArch, 'hospital_wing', { day: 160 + copy * 5 }).state;
      maxedArch = stepMultiEraArchitectureDaily(maxedArch, { days: 4, powered: true }).state;
    }
    const maxColony = makeTestColony(6921, { day: 180, biome: 'temperate' });
    maxColony.livingExpansion = {
      multiEraArch: serializeMultiEraArchitectureForSave(maxedArch, { compact: true }),
    };
    maxColony.resources.stone = 500;
    maxColony.resources.steel = 500;
    maxColony.resources.component = 30;
    maxColony.resources.silver = 1000;
    const vmMaxed = buildMultiEraArchitectureViewModel(maxColony);
    const maxedHosp = vmMaxed.wings.find((w) => w.wingId === 'hospital_wing')!;
    check(
      maxedHosp.statusLabel === 'Operational 3/3' &&
        maxedHosp.canCommission === false &&
        Boolean(maxedHosp.disabledReason?.includes('Maximum 3/3')),
      'Maxed 3/3 Operational Hospital Wing disables Commission Wing cleanly'
    );
  }

  // =========================================================================
  // 4. Biome Thermal Resilience (Tundra & Desert Alerts, 1-Tap Insulate CTA, Zero-Stall Blueprint)
  // =========================================================================
  {
    // 4a. Uninsulated Tundra colony -> thermal warning alert + paid Insulate Rooms CTA
    const tundra = makeTestColony(6930, { day: 18, biome: 'tundra' });
    const tundraArch = createMultiEraArchitectureState({
      day: 18,
      biome: 'tundra',
      currentMaterialTier: 'wood',
      insulatedRoomCount: 1,
      totalRoomCount: 4,
    });
    tundra.livingExpansion = {
      multiEraArch: serializeMultiEraArchitectureForSave(tundraArch, { compact: true }),
    };
    tundra.resources.wood = 100;
    tundra.resources.stone = 60;
    tundra.resources.steel = 20;
    tundra.resources.silver = 50;

    const vmTundra = buildMultiEraArchitectureViewModel(deepFreeze(structuredClone(tundra)));
    const htmlTundra = renderEraModal(tundra, { onInsulateBiomeRooms: () => {} });
    const textTundra = stripHtmlTags(htmlTundra);

    check(
      vmTundra.biomeThermal.biome === 'tundra' &&
        vmTundra.biomeThermal.biomeLabel === 'Frozen Tundra' &&
        vmTundra.biomeThermal.coverageLabel === 'Insulated 1/4 Rooms' &&
        vmTundra.biomeThermal.thermalRiskActive === true &&
        vmTundra.biomeThermal.thermalBadge === 'Needs Insulation' &&
        vmTundra.biomeThermal.canInsulate === true &&
        vmTundra.biomeThermal.insulationCost.wood === 36 &&
        vmTundra.biomeThermal.insulationCost.stone === 18 &&
        vmTundra.biomeThermal.insulationCost.steel === 6 &&
        vmTundra.biomeThermal.insulationCost.silver === 15,
      'Uninsulated Tundra colony computes exact 3-room thermal retrofit cost (36 Wood, 18 Stone, 6 Steel, 15 Silver)'
    );
    check(
      htmlTundra.includes('data-testid="wave69-biome-thermal-alert"') &&
        htmlTundra.includes('data-testid="wave69-insulate-rooms-btn"') &&
        textTundra.includes('Insulated 1/4 Rooms') &&
        textTundra.includes('Frozen Tundra') &&
        textTundra.includes('Tundra freeze exposure') &&
        textTundra.includes('Insulate Rooms') &&
        textTundra.includes('Recommended Blueprint:') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(textTundra) &&
        !GENERIC_SNAKE_CASE_RE.test(textTundra),
      'Tundra SSR renders thermal alert, Insulated 1/4 Rooms badge, Insulate Rooms CTA & blueprint with 0 snake_case'
    );

    // 4b. Uninsulated Tundra shortfall disables Insulate Rooms CTA honestly
    const tundraBroke = makeTestColony(6931, { day: 18, biome: 'tundra' });
    tundraBroke.livingExpansion = {
      multiEraArch: serializeMultiEraArchitectureForSave(tundraArch, { compact: true }),
    };
    tundraBroke.resources.wood = 5;
    tundraBroke.resources.stone = 0;
    tundraBroke.resources.steel = 0;
    tundraBroke.resources.silver = 0;
    const vmTundraBroke = buildMultiEraArchitectureViewModel(tundraBroke);
    check(
      vmTundraBroke.biomeThermal.canInsulate === false &&
        vmTundraBroke.biomeThermal.insulationShortfall.wood === 31 &&
        Boolean(vmTundraBroke.biomeThermal.insulateDisabledReason?.includes('31 Wood')),
      'Broke Tundra colony disables Insulate Rooms CTA with exact shortfall hint'
    );

    // 4c. Uninsulated Desert colony (zero timber needed!)
    const desert = makeTestColony(6932, { day: 22, biome: 'desert' });
    const desertArch = createMultiEraArchitectureState({
      day: 22,
      biome: 'desert',
      currentMaterialTier: 'stone',
      insulatedRoomCount: 0,
      totalRoomCount: 3,
    });
    desert.livingExpansion = {
      multiEraArch: serializeMultiEraArchitectureForSave(desertArch, { compact: true }),
    };
    desert.resources.wood = 0;
    desert.resources.stone = 60;
    desert.resources.steel = 20;
    desert.resources.silver = 30;
    const vmDesert = buildMultiEraArchitectureViewModel(deepFreeze(structuredClone(desert)));
    const htmlDesert = renderEraModal(desert);
    const textDesert = stripHtmlTags(htmlDesert);
    check(
      vmDesert.biomeThermal.biome === 'desert' &&
        vmDesert.biomeThermal.coverageLabel === 'Insulated 0/3 Rooms' &&
        vmDesert.biomeThermal.thermalRiskActive === true &&
        vmDesert.biomeThermal.insulationCost.wood === 0 &&
        vmDesert.biomeThermal.canInsulate === true &&
        textDesert.includes('Desert heatwave exposure') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(textDesert),
      'Desert colony supports zero-timber stone sun-shield insulation with Desert heatwave alert'
    );
  }

  // =========================================================================
  // 5. Lossless Wire Format Parity Across All 6 Persistence Shapes
  // =========================================================================
  {
    let srcArch: MultiEraArchitectureState = createMultiEraArchitectureState({
      seed: 6940,
      day: 130,
      biome: 'tundra',
      currentMaterialTier: 'bio_alloy',
      upgradedTileCount: 28,
      insulatedRoomCount: 2,
      totalRoomCount: 5,
      resources: { wood: 300, stone: 300, steel: 900, component: 40, silver: 2400 },
      unlockedTech: [
        'stonecutting',
        'electricity',
        'metallurgy',
        'medicine_craft',
        'sacred_doctrines',
        'xeno_decoding',
        'zero_point',
      ],
      bossChips: { signal_chip: 1, nano_structuring_chip: 0 },
    });
    srcArch = commissionWingConstruction(srcArch, 'hospital_wing', { day: 120 }).state;
    srcArch = stepMultiEraArchitectureDaily(srcArch, { days: 4, powered: true }).state;
    srcArch = commissionWingConstruction(srcArch, 'throne_sanctuary', { day: 128 }).state;
    srcArch = stepMultiEraArchitectureDaily(srcArch, { days: 2, powered: true }).state;

    const compactStr = serializeMultiEraArchitectureForSave(srcArch, { compact: true });
    const richStr = serializeMultiEraArchitectureForSave(srcArch, { mode: 'rich' });
    const wireVariants: Array<{
      name: string;
      expectedFormat: 'compact' | 'rich' | 'hydrated';
      payload: unknown;
    }> = [
      { name: 'compact JSON string', expectedFormat: 'compact', payload: compactStr },
      { name: 'compact wire object', expectedFormat: 'compact', payload: JSON.parse(compactStr) },
      { name: 'rich JSON string', expectedFormat: 'rich', payload: richStr },
      { name: 'rich wire object', expectedFormat: 'rich', payload: JSON.parse(richStr) },
      {
        name: '{v,d,p} compact wrapper',
        expectedFormat: 'compact',
        payload: { v: 1, d: 130, p: JSON.parse(compactStr) },
      },
      { name: 'hydrated MultiEraArchitectureState', expectedFormat: 'hydrated', payload: srcArch },
    ];

    for (const variant of wireVariants) {
      const col = makeTestColony(6941, { day: 130, biome: 'tundra' });
      buildEnclosedRoom(col, 8, 8, 5, 5, 'bio_alloy_wall', 'stone_floor');
      col.livingExpansion = { multiEraArch: variant.payload };
      const snap = JSON.stringify(col);
      const frozen = deepFreeze(structuredClone(col));

      const eraVm = buildMultiEraArchitectureViewModel(frozen);
      const tileInfo = buildTileMultiEraArchInfo(frozen, 8, 8);

      check(
        JSON.stringify(col) === snap &&
          eraVm.persistedFormat === variant.expectedFormat &&
          eraVm.currentTier === 'bio_alloy' &&
          eraVm.wallHp === 580 &&
          eraVm.selfRepairHpPerSec === 3 &&
          eraVm.operationalWingTypesCount === 1 &&
          eraVm.underConstructionWingsCount === 1 &&
          eraVm.biomeThermal.insulatedRoomCount === 2 &&
          eraVm.biomeThermal.totalRoomCount === 5 &&
          eraVm.biomeThermal.thermalRiskActive === true,
        `EraForgeRoadmapModal ViewModel decodes ${variant.name} identically with 0 mutation`
      );
      check(
        tileInfo !== null &&
          tileInfo.persistedFormat === variant.expectedFormat &&
          tileInfo.currentTier === 'bio_alloy' &&
          tileInfo.wallHp === 580 &&
          tileInfo.selfRepairHpPerSec === 3 &&
          tileInfo.operationalWingTypesCount === 1 &&
          tileInfo.underConstructionWingsCount === 1 &&
          tileInfo.thermalStatusBadge === 'Needs Insulation',
        `TileContextCard ViewModel decodes ${variant.name} identically with 0 mutation`
      );
    }
  }

  // =========================================================================
  // 6. TileContextCard Contextual "Citadel Material Era & Thermal Status" Strip
  // =========================================================================
  {
    const tileState = makeTestColony(6950, { day: 145, biome: 'tundra' });
    buildEnclosedRoom(tileState, 6, 6, 6, 6, 'stone_wall', 'stone_floor');
    placeStructure(tileState, 8, 8, 'med_bed');
    placeStructure(tileState, 16, 16, 'bio_alloy_wall');
    markGridDirty(tileState);

    let tileArch = createMultiEraArchitectureState({
      day: 145,
      biome: 'tundra',
      currentMaterialTier: 'bio_alloy',
      upgradedTileCount: 20,
      insulatedRoomCount: 1,
      totalRoomCount: 4,
      resources: { wood: 500, stone: 500, steel: 1500, component: 80, silver: 4000 },
      unlockedTech: [
        'stonecutting',
        'electricity',
        'metallurgy',
        'medicine_craft',
        'xeno_decoding',
        'zero_point',
      ],
      bossChips: { signal_chip: 1, nano_structuring_chip: 1 },
    });
    tileArch = commissionWingConstruction(tileArch, 'hospital_wing', { day: 138 }).state;
    tileArch = stepMultiEraArchitectureDaily(tileArch, { days: 4, powered: true }).state;
    tileState.livingExpansion = {
      multiEraArch: serializeMultiEraArchitectureForSave(tileArch, { compact: true }),
    };
    tileState.resources.wood = 200;
    tileState.resources.stone = 200;
    tileState.resources.steel = 600;
    tileState.resources.component = 70;
    tileState.resources.silver = 2000;

    const beforeTile = JSON.stringify(tileState);
    const frozenTile = deepFreeze(structuredClone(tileState));

    // 6a. Inspect Stone Perimeter Wall (6, 6) in Portrait & Landscape
    const wallInfo = buildTileMultiEraArchInfo(frozenTile, 6, 6);
    check(
      wallInfo !== null &&
        wallInfo.contextKind === 'wall' &&
        wallInfo.currentTier === 'bio_alloy' &&
        wallInfo.currentTierLabel === 'Living Bio-Alloy Bulwark' &&
        wallInfo.wallHp === 580 &&
        wallInfo.selfRepairHpPerSec === 3 &&
        wallInfo.thermalStatusBadge === 'Needs Insulation' &&
        wallInfo.operationalWingTypesCount === 1 &&
        wallInfo.canUpgradeTier === true &&
        wallInfo.canInsulateRooms === true,
      'Wall TileMultiEraArchInfo reports Bio-Alloy 580 HP, +3 HP/s, Needs Insulation, 1/5 Wings & enabled CTAs'
    );

    const wallPortraitHtml = renderTileCard(frozenTile, 6, 6, {
      compactLandscape: false,
      onUpgradeMaterialTier: () => {},
      onInsulateBiomeRooms: () => {},
    });
    const wallLandscapeHtml = renderTileCard(frozenTile, 6, 6, {
      compactLandscape: true,
      onUpgradeMaterialTier: () => {},
      onInsulateBiomeRooms: () => {},
    });
    const wallText = stripHtmlTags(wallPortraitHtml);

    check(JSON.stringify(tileState) === beforeTile, 'TileContextCard SSR causes ZERO GameState mutation');
    check(
      wallPortraitHtml.includes('data-testid="wave69-tile-arch-strip"') &&
        wallPortraitHtml.includes('data-testid="wave69-tile-arch-tier-badge"') &&
        wallPortraitHtml.includes('data-testid="wave69-tile-arch-thermal-badge"') &&
        wallPortraitHtml.includes('data-testid="wave69-tile-arch-wings-badge"') &&
        wallPortraitHtml.includes('data-testid="wave69-tile-upgrade-tier-btn"') &&
        wallPortraitHtml.includes('data-testid="wave69-tile-insulate-rooms-btn"') &&
        wallLandscapeHtml.includes('data-testid="wave69-tile-arch-strip"'),
      'TileContextCard Portrait & Landscape SSR render wave69-tile-arch-strip and both >=44px action CTAs'
    );
    check(
      wallText.includes('Citadel Material Era & Thermal Status') &&
        wallText.includes('Living Bio-Alloy Bulwark') &&
        wallText.includes('580 HP') &&
        wallText.includes('+3 HP/s Self-Repair') &&
        wallText.includes('Needs Insulation') &&
        wallText.includes('1/5 Wings Operational') &&
        wallText.includes('Upgrade to Photonic Crystal-Alloy Bastion') &&
        wallText.includes('Insulate Rooms') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(wallText) &&
        !GENERIC_SNAKE_CASE_RE.test(wallText) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(wallText),
      'TileContextCard wall SSR displays all Wave 69 fields in 100% plain English with 0 snake_case'
    );

    // 6b. Inspect Enclosed Room Interior tile (7, 7) and Wing Structure (med_bed at 8, 8) and Bio-Alloy Wall (16, 16)
    const roomInfo = buildTileMultiEraArchInfo(frozenTile, 7, 7);
    const wingTileInfo = buildTileMultiEraArchInfo(frozenTile, 8, 8);
    const bioWallInfo = buildTileMultiEraArchInfo(frozenTile, 16, 16);
    check(
      roomInfo !== null && roomInfo.contextKind === 'room',
      'Enclosed indoor floor tile resolves as room context in buildTileMultiEraArchInfo'
    );
    check(
      wingTileInfo !== null && wingTileInfo.contextKind === 'wing',
      'Medical bed tile resolves as wing context in buildTileMultiEraArchInfo'
    );
    check(
      bioWallInfo !== null && bioWallInfo.contextKind === 'wall',
      'Bio-Alloy wall tile resolves as wall context in buildTileMultiEraArchInfo'
    );

    const roomHtml = renderTileCard(frozenTile, 7, 7);
    const medHtml = renderTileCard(frozenTile, 8, 8);
    check(
      roomHtml.includes('data-testid="wave69-tile-arch-strip"') &&
        medHtml.includes('data-testid="wave69-tile-arch-strip"'),
      'Both enclosed room interior and wing structure TileContextCard renders include wave69-tile-arch-strip'
    );

    // 6c. Insulated Crystal-Alloy Wall -> Insured badge 'Insulated', no Insulate CTA, no Upgrade CTA
    const crystalTileState = makeTestColony(6951, { day: 220, biome: 'tundra' });
    buildEnclosedRoom(crystalTileState, 6, 6, 5, 5, 'stone_wall', 'stone_floor');
    const cArch = createMultiEraArchitectureState({
      day: 220,
      biome: 'tundra',
      currentMaterialTier: 'crystal_alloy',
      insulatedRoomCount: 4,
      totalRoomCount: 4,
    });
    crystalTileState.livingExpansion = {
      multiEraArch: serializeMultiEraArchitectureForSave(cArch, { compact: true }),
    };
    const cHtml = renderTileCard(crystalTileState, 6, 6);
    const cText = stripHtmlTags(cHtml);
    check(
      cHtml.includes('data-testid="wave69-tile-arch-strip"') &&
        !cHtml.includes('data-testid="wave69-tile-upgrade-tier-btn"') &&
        !cHtml.includes('data-testid="wave69-tile-insulate-rooms-btn"') &&
        cText.includes('Photonic Crystal-Alloy Bastion') &&
        cText.includes('740 HP') &&
        cText.includes('+4 HP/s Self-Repair') &&
        cText.includes('Insulated') &&
        !cText.includes('Needs Insulation'),
      'Insulated Photonic Crystal-Alloy tile renders Insulated badge, 740 HP, +4 HP/s and omits unnecessary CTAs'
    );

    // 6d. Outdoor bare grass, invalid coords & Day-1 plain wood_wall regression guard
    const bare = makeTestColony(6952, { day: 1, biome: 'temperate' });
    placeStructure(bare, 5, 5, 'wood_wall');
    markGridDirty(bare);
    check(
      buildTileMultiEraArchInfo(bare, 2, 2) === null &&
        buildTileMultiEraArchInfo(bare, -1, 0) === null &&
        buildTileMultiEraArchInfo(bare, 999, 999) === null &&
        buildTileMultiEraArchInfo(bare, 2.5, 2) === null,
      'Bare grass and invalid coordinates cleanly return null from buildTileMultiEraArchInfo'
    );
    check(
      renderTileCard(bare, 2, 2) === '' &&
        buildTileContextViewModel(bare, 5, 5) === null &&
        renderTileCard(bare, 5, 5) === '',
      'Day-1 bare grass and plain Day-1 wood_wall without multiEraArch preserve null/empty regression guards'
    );
  }

  // =========================================================================
  // 7. Per-Tier & Per-Wing Detail Matrix + Static Architecture & Mobile UX Audits
  // =========================================================================
  {
    // Verify all 5 material tiers individually in EraForgeRoadmapModal SSR
    const matrixColony = makeTestColony(6960, { day: 185, biome: 'desert' });
    const matrixArch = createMultiEraArchitectureState({
      day: 185,
      biome: 'desert',
      currentMaterialTier: 'steel',
      upgradedTileCount: 24,
      insulatedRoomCount: 1,
      totalRoomCount: 4,
      unlockedTech: ['stonecutting', 'electricity', 'metallurgy', 'xeno_decoding'],
    });
    matrixColony.livingExpansion = {
      multiEraArch: serializeMultiEraArchitectureForSave(matrixArch, { compact: true }),
    };
    matrixColony.resources.wood = 0;
    matrixColony.resources.stone = 120;
    matrixColony.resources.steel = 400;
    matrixColony.resources.component = 60;
    matrixColony.resources.silver = 900;
    const matrixVm = buildMultiEraArchitectureViewModel(deepFreeze(structuredClone(matrixColony)));
    const matrixHtml = renderEraModal(matrixColony);
    const matrixText = stripHtmlTags(matrixHtml);

    check(
      matrixVm.currentTier === 'steel' &&
        matrixVm.currentTierRank === 3 &&
        matrixVm.wallHp === 460 &&
        matrixVm.nextTierUpgrade?.targetTier === 'bio_alloy' &&
        matrixVm.nextTierUpgrade.canUpgrade === true,
      'Steel tier (460 HP) with Xeno-Decoding & funds enables Upgrade to Living Bio-Alloy Bulwark'
    );
    check(
      matrixVm.stallDetected === true &&
        Boolean(matrixVm.stallReason) &&
        matrixText.includes('Zero-Stall Alert:'),
      'Day 185 Steel Desert colony surfaces Zero-Stall Alert cleanly in blueprint card'
    );

    for (const tierId of MULTI_ERA_MATERIAL_TIER_ORDER) {
      const spec = MULTI_ERA_MATERIAL_TIERS[tierId];
      const row = matrixVm.tiers.find((t) => t.id === tierId)!;
      const testid = `data-testid="wave69-tier-${tierId.replace(/_/g, '-')}"`;
      check(
        Boolean(row) &&
          row.label === spec.label &&
          row.wallHp === spec.wallHp &&
          row.selfRepairHpPerSec === spec.selfRepairHpPerSec &&
          row.thermalInsulationBonusPct === spec.thermalInsulationBonusPct,
        `Tier ${spec.tierRank} (${spec.label}) ViewModel matches catalog (${spec.wallHp} HP)`
      );
      check(
        matrixHtml.includes(testid) && matrixText.includes(spec.label) && matrixText.includes(`${spec.wallHp} HP`),
        `EraForgeRoadmapModal SSR renders ${spec.label} (${spec.wallHp} HP) row with kebab-case testid`
      );
    }

    // Verify all 5 wings' metadata, footprints, power draws & prerequisite hints
    for (const wingId of CIVILIZATION_WING_IDS) {
      const spec = CIVILIZATION_WING_CATALOG[wingId];
      const w = matrixVm.wings.find((item) => item.wingId === wingId)!;
      check(
        Boolean(w) &&
          w.label === spec.label &&
          w.powerDrawW === spec.powerDrawW &&
          w.dimensionsLabel === `${spec.width}×${spec.height}` &&
          w.prerequisiteBadges.length >= 2,
        `Wing ${spec.label} ViewModel exposes exact ${spec.width}x${spec.height}, ${spec.powerDrawW}W, and prerequisites`
      );
    }

    // Verify Desert tile context card (door + heater + school_desk + ship_reactor)
    buildEnclosedRoom(matrixColony, 10, 10, 5, 5, 'stone_wall', 'stone_floor');
    placeStructure(matrixColony, 11, 11, 'heater');
    placeStructure(matrixColony, 12, 11, 'school_desk');
    placeStructure(matrixColony, 18, 18, 'ship_reactor');
    markGridDirty(matrixColony);

    const doorInfo = buildTileMultiEraArchInfo(matrixColony, 12, 14);
    const heaterInfo = buildTileMultiEraArchInfo(matrixColony, 11, 11);
    const schoolInfo = buildTileMultiEraArchInfo(matrixColony, 12, 11);
    const shipInfo = buildTileMultiEraArchInfo(matrixColony, 18, 18);
    check(doorInfo !== null && doorInfo.contextKind === 'wall', 'Colony door resolves as wall context');
    check(heaterInfo !== null && heaterInfo.contextKind === 'room', 'Indoor heater resolves as room context');
    check(schoolInfo !== null && schoolInfo.contextKind === 'wing', 'School desk resolves as wing context');
    check(shipInfo !== null && shipInfo.contextKind === 'wing', 'Ship reactor resolves as wing context');

    const desertDoorHtml = renderTileCard(matrixColony, 12, 14);
    const desertDoorText = stripHtmlTags(desertDoorHtml);
    check(
      desertDoorHtml.includes('data-testid="wave69-tile-arch-strip"') &&
        desertDoorText.includes('Scorching Desert') &&
        desertDoorText.includes('Needs Insulation') &&
        desertDoorText.includes('Reinforced Citadel') &&
        desertDoorText.includes('460 HP') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(desertDoorText) &&
        !GENERIC_SNAKE_CASE_RE.test(desertDoorText),
      'Desert colony door renders wave69-tile-arch-strip with Scorching Desert, Needs Insulation & 460 HP'
    );

    // Static architecture & mobile UX audits
    const root = resolveProjectRoot();
    const eraPath = path.resolve(root, 'src', 'components', 'EraForgeRoadmapModal.tsx');
    const tilePath = path.resolve(root, 'src', 'components', 'TileContextCard.tsx');
    const selfPath = path.resolve(root, 'tests', 'wave69UiMultiEraArch.test.ts');

    const eraSrc = fs.readFileSync(eraPath, 'utf8');
    const tileSrc = fs.readFileSync(tilePath, 'utf8');
    const selfSrc = fs.readFileSync(selfPath, 'utf8');

    const bridgeToken = ['liveRuntime', 'Bridge'].join('');
    const bridgeImportRe = new RegExp(`^\\s*import\\b.*${bridgeToken}|import\\s*\\([^)]*${bridgeToken}`, 'm');
    const rngToken = ['Math', '.random('].join('');
    const urlHelperToken = ['fileURL', 'ToPath'].join('');
    const strippedEra = eraSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const strippedTile = tileSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

    check(
      !bridgeImportRe.test(eraSrc) &&
        !strippedEra.includes(bridgeToken) &&
        !bridgeImportRe.test(tileSrc) &&
        !tileSrc.includes(bridgeToken),
      'EraForgeRoadmapModal.tsx and TileContextCard.tsx have ZERO liveRuntimeBridge imports or code references'
    );
    check(
      eraSrc.includes("from '../game/systems/architecturalEvolution'") &&
        tileSrc.includes("from '../game/systems/architecturalEvolution'"),
      'Both UI components import pure helpers directly from src/game/systems/architecturalEvolution'
    );
    check(
      !eraSrc.includes(rngToken) && !tileSrc.includes(rngToken) && !selfSrc.includes(rngToken),
      'Zero non-deterministic RNG calls across EraForgeRoadmapModal.tsx, TileContextCard.tsx, and test file'
    );
    check(
      !selfSrc.includes(urlHelperToken),
      'wave69UiMultiEraArch.test.ts resolves paths via path.resolve(process.cwd(), ...) cleanly'
    );

    // Responsive 390x844 & 844x390 layout guards on Wave 69 EraForgeRoadmapModal section
    const eraPanelMatch = eraSrc.match(/data-testid="wave69-multi-era-arch-panel"[\s\S]*?<\/section>/);
    check(Boolean(eraPanelMatch), 'Located wave69-multi-era-arch-panel section in EraForgeRoadmapModal.tsx');
    const eraPanel = eraPanelMatch![0];
    check(
      eraPanel.includes('flex-col sm:flex-row') &&
        eraPanel.includes('min-w-0') &&
        eraPanel.includes('break-words') &&
        eraPanel.includes('overflow-hidden'),
      'wave69-multi-era-arch-panel enforces flex-col sm:flex-row, min-w-0, break-words, and overflow-hidden'
    );

    const eraWave69Buttons = extractJsxButtonOpenTags(eraPanel);
    check(eraWave69Buttons.length >= 3, `Audited Wave 69 buttons in EraForgeRoadmapModal (${eraWave69Buttons.length})`);
    for (let i = 0; i < eraWave69Buttons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]/.test(eraWave69Buttons[i]) &&
          eraWave69Buttons[i].includes('disabled:text-slate-400'),
        `Wave 69 EraForgeRoadmapModal button #${i + 1} enforces min-h-[44px] and disabled:text-slate-400`
      );
    }

    // Responsive 390x844 & 844x390 layout guards on Wave 69 TileContextCard strip
    const tileStripStart = tileSrc.indexOf('data-testid="wave69-tile-arch-strip"');
    const tileStripEnd = tileSrc.indexOf('if (!vm)', tileStripStart);
    check(tileStripStart > 0 && tileStripEnd > tileStripStart, 'Located wave69-tile-arch-strip in TileContextCard.tsx');
    const tileStrip = tileSrc.slice(tileStripStart, tileStripEnd);
    check(
      tileStrip.includes('flex-col sm:flex-row') &&
        tileStrip.includes('min-w-0') &&
        tileStrip.includes('break-words'),
      'wave69-tile-arch-strip enforces flex-col sm:flex-row, min-w-0, and break-words'
    );

    const tileWave69Buttons = extractJsxButtonOpenTags(tileStrip);
    check(tileWave69Buttons.length >= 2, `Audited Wave 69 buttons in TileContextCard (${tileWave69Buttons.length})`);
    for (let i = 0; i < tileWave69Buttons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]/.test(tileWave69Buttons[i]) &&
          tileWave69Buttons[i].includes('disabled:text-slate-400'),
        `Wave 69 TileContextCard button #${i + 1} enforces min-h-[44px] and disabled:text-slate-400`
      );
    }

    // Full-file button tap-target & disabled contrast audits on BOTH EraForgeRoadmapModal & TileContextCard
    const allEraButtons = extractJsxButtonOpenTags(eraSrc);
    check(allEraButtons.length >= 12, `Audited all EraForgeRoadmapModal buttons (${allEraButtons.length})`);
    for (let i = 0; i < allEraButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(allEraButtons[i]),
        `EraForgeRoadmapModal button #${i + 1} enforces >=44px touch target`
      );
      if (allEraButtons[i].includes('disabled=')) {
        check(
          allEraButtons[i].includes('disabled:text-slate-400'),
          `EraForgeRoadmapModal disabled button #${i + 1} enforces disabled:text-slate-400`
        );
      }
    }

    const allTileButtons = extractJsxButtonOpenTags(tileSrc);
    check(allTileButtons.length >= 22, `Audited all TileContextCard buttons (${allTileButtons.length})`);
    for (let i = 0; i < allTileButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(allTileButtons[i]),
        `TileContextCard button #${i + 1} enforces >=44px touch target`
      );
      if (allTileButtons[i].includes('disabled=')) {
        check(
          allTileButtons[i].includes('disabled:text-slate-400'),
          `TileContextCard disabled button #${i + 1} enforces disabled:text-slate-400`
        );
      }
    }

    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(strippedEra) && !FORBIDDEN_NON_ENGLISH_UI.test(strippedTile),
      'EraForgeRoadmapModal.tsx and TileContextCard.tsx remain 100% English'
    );
    check(
      MULTI_ERA_MATERIAL_TIER_ORDER.length === 5 &&
        Object.keys(MULTI_ERA_MATERIAL_TIERS).length === 5 &&
        CIVILIZATION_WING_IDS.length === 5,
      'Catalog integrity confirmed: 5 material tiers and 5 megastructure wings'
    );
  }

  const summary =
    `Wave 69 Track 2 Mobile Multi-Era 5-Tier Architectural Evolution & 5 Megastructure Wings UI verified (${assertions} assertions): ` +
    'pure zero-mutation buildMultiEraArchitectureViewModel (EraForgeRoadmapModal) + buildTileMultiEraArchInfo (TileContextCard) across Wood/Stone/Steel/Bio-Alloy/Photonic Crystal-Alloy, all 5 Megastructure Wings (Not Started, Under Construction X/Y steps, Operational N/3, Max 3/3), Tundra/Desert thermal alerts & paid Insulate Rooms CTA, all 6 wire formats (absent, idle {v:1}, compact, rich, {v,d,p}, hydrated), react-dom/server.browser SSR (Portrait & Landscape), >=44px tap targets, flex-col sm:flex-row, disabled:text-slate-400, 100% Plain English, 0 raw snake_case, 0 Math.random & 0 runtime bridge imports.';

  return {
    passed: assertions,
    assertions,
    summary,
  };
}

export const runAllTests = runWave69UiMultiEraArchTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /wave69UiMultiEraArch(?:\.test)?\.(?:ts|mjs|js)$/.test(path.resolve(process.argv[1]))
) {
  const res = runWave69UiMultiEraArchTests();
  console.log(`PASS wave69UiMultiEraArch (${res.passed} assertions): ${res.summary}`);
  process.exit(0);
}
