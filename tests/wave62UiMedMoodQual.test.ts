import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  CharacterProfileModal,
  buildWave62ColonistMedMoodViewModel,
  executeWave62BionicSurgery,
  executeWave62TendColonistDisease,
} from '../src/components/CharacterProfileModal';
import {
  TileContextCard,
  buildTileContextViewModel,
  buildWave62TileRoomQualityViewModel,
} from '../src/components/TileContextCard';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  BIONIC_IMPLANT_CATALOG,
  BIONIC_IMPLANT_IDS,
  createRimworldMedicalQualityState,
  createSurgerySupplyPool,
  performBionicSurgery,
  rollCraftQualityWithEngraving,
  serializeMedicalQualityForSave,
  triggerDiseaseOutbreak,
} from '../src/game/systems/rimworldMedicalQuality';
import {
  INSPIRATION_CATALOG,
  INSPIRATION_IDS,
  JOY_KIND_CATALOG,
  JOY_KINDS,
  createRimworldMoodMentalState,
  recordColonistJoyActivity,
  registerColonyRoom,
  serializeMoodMentalForSave,
} from '../src/game/systems/rimworldMoodMental';
import type { GameState } from '../src/game/types';

export interface Wave62UiMedMoodQualTestReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

type Wave62TestState = GameState & {
  livingExpansion?: {
    rimworldMedQual?: unknown;
    rimworldMoodMental?: unknown;
    structuresTemp?: unknown;
    [key: string]: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|kapal|bintang|tutup|suasana|alasan|kelaparan|warga|bahaya|tidur|makan|muat|bantuan|perintah|kampung)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:gut_worms|muscle_parasites|bionic_heart|bionic_spine|bionic_eyes|bionic_arm|bionic_leg|archotech_neural_core|social_hearth|solitary_walk|dexterity_games|cerebral_chess|tavern_brew|art_gallery|cosmic_dream_dome|sad_wander|food_binge|hide_in_room|insulting_spree|berserk_rage|inspired_creativity|inspired_surgery|inspired_taming|go_frenzy|shoot_frenzy|inspired_trade|slightly_impressive|very_impressive|unbelievably_impressive|dining_room|rec_room|throne_room|hospital_bed|vitals_monitor|weapon_rack|wood_wall|stone_wall|bio_alloy_wall|raw_food)\b/;

function makeWave62TestColony(seed = 620201, day = 16): Wave62TestState {
  const s = runWithClock({ rng: seed, sequence: 6202, remainder: 0 }, () =>
    createInitialGameState(
      'Suncrest Haven',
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
  ) as Wave62TestState;

  s.day = day;
  s.hour = 11;
  s.gameTime = day * SECONDS_PER_DAY;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: (day + 3) * SECONDS_PER_DAY };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');

  const names = ['Elena Vance', 'Marcus Hale', 'Sera Lin', 'Toby Reed'];
  while (s.pawns.length < 4 && s.pawns.length > 0) {
    const base = s.pawns[0];
    s.pawns.push({
      ...base,
      id: `w62-col-${s.pawns.length + 1}`,
      name: names[s.pawns.length] ?? `Settler ${s.pawns.length + 1}`,
      skills: { ...base.skills },
      roles: { ...base.roles },
      thoughts: [],
      memories: [],
    });
  }

  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.id = `w62-col-${i + 1}`;
    p.name = names[i] ?? p.name;
    p.dead = false;
    p.downed = false;
    p.isYouth = false;
    p.awayOnExpeditionId = undefined;
    p.hp = p.maxHp || 100;
    p.mood = 72;
    p.joy = 74;
    p.age = 28 + i * 4;
    p.x = 12.5 + i;
    p.y = 12.5;
    p.illness = undefined;
    p.hasBionic = false;
    p.mentalBreakUntil = 0;
    p.thoughts = [];
    p.skills.medical = i === 1 ? 14 : 6;
    p.skills.construction = 11;
    p.skills.intellectual = 10;
  }

  Object.assign(s.resources, {
    wood: 600,
    stone: 400,
    steel: 450,
    raw_food: 120,
    meal: 160,
    medicine: 20,
    silver: 2200,
    component: 24,
    chemfuel: 90,
  });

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
      tile.filth = undefined;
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
  floorTerrain: 'grass' | 'wood_floor' | 'stone_floor' = 'stone_floor',
  wallType: 'wood_wall' | 'stone_wall' = 'stone_wall'
): void {
  const doorX = Math.floor((x0 + x1) / 2);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.blueprint = null;
      tile.zone = 'none';
      tile.designation = 'none';
      tile.fire = 0;
      tile.filth = undefined;
      const isEdge = x === x0 || x === x1 || y === y0 || y === y1;
      if (isEdge) {
        if (y === y1 && x === doorX) {
          tile.structure = { type: 'door', hp: 110, maxHp: 110 };
        } else {
          const maxHp = STRUCTURES[wallType].maxHp;
          tile.structure = { type: wallType, hp: maxHp, maxHp };
        }
      } else {
        tile.terrain = floorTerrain;
        tile.structure = null;
      }
    }
  }
  markGridDirty(state);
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

function renderProfileMarkup(
  state: GameState,
  pawnId: string,
  initialTab: 'overview' | 'health' | 'mind' = 'overview'
): string {
  return renderToStaticMarkup(
    React.createElement(CharacterProfileModal, {
      state,
      pawnId,
      initialTab,
      onSelectPawn: () => {},
      onLocate: () => {},
      onClose: () => {},
      onMutate: () => {},
    })
  );
}

function renderTileMarkup(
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

export function runWave62UiMedMoodQualTests(): Wave62UiMedMoodQualTestReport {
  let assertions = 0;
  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 62 Track 2 UI test failed (#${assertions}): ${message}`);
    }
  };

  // =========================================================================
  // 1. Calm State & Sparse Legacy Safety (Zero Mutation, Zero Crash, 0 NaN)
  // =========================================================================
  {
    const calm = makeWave62TestColony(620205, 4);
    delete calm.livingExpansion;
    const heroId = calm.pawns[0].id;
    const snapBefore = JSON.stringify(calm);

    const vm = buildWave62ColonistMedMoodViewModel(calm, heroId);
    check(JSON.stringify(calm) === snapBefore, 'Calm buildWave62ColonistMedMoodViewModel performs ZERO mutation');
    check(vm.hasLiveMedQualState === false && vm.hasLiveMoodMentalState === false, 'Day 4 sparse state cleanly reports non-live fallback');
    check(vm.clinic.hasActiveDisease === false && vm.clinic.activeDiseases.length === 0, 'Calm colonist has 0 active diseases');
    check(vm.clinic.careBreakdown.bonusPills.length >= 4, 'Care breakdown exposes Bed Rest, Hospital Bed, Vitals Monitor & Clean Room pills');
    check(vm.bionics.installedCount === 0 && vm.bionics.actions.length === 6, 'All 6 Bionic Surgery actions exposed with 0 installed initially');
    check(
      BIONIC_IMPLANT_IDS.every((id) => vm.bionics.actions.some((a) => a.implantId === id)),
      'All 6 RimWorld bionic organ implants present (heart, spine, eyes, arm, leg, archotech neural core)'
    );
    check(vm.mental.breakRiskTier === 'stable' && vm.mental.breakRiskLabel === 'Stable Mood', 'Calm colonist at 72% mood reports Stable Mood');
    check(vm.mental.joyKinds.length === 7, 'All 7 RimWorld Joy Kinds rendered in calm view-model');
    check(vm.mental.boredomWarning === null && vm.mental.activeBreak === null && vm.mental.catharsis === null && vm.mental.inspiration === null, 'Calm colonist has no break, catharsis, boredom warning, or inspiration');
    check(vm.craftedWorks.items.length === 0, 'Calm colonist starts with 0 authored masterwork/legendary engravings');

    // Calm SSR (Overview + Health tabs)
    const calmHtml = renderProfileMarkup(calm, heroId, 'overview');
    const calmText = stripTags(calmHtml);
    check(JSON.stringify(calm) === snapBefore, 'Calm CharacterProfileModal SSR performs ZERO mutation');
    check(
      calmHtml.includes('data-testid="wave62-med-mood-card"') &&
        calmHtml.includes('data-testid="wave62-disease-race-section"') &&
        calmHtml.includes('data-testid="wave62-bionic-surgery-section"') &&
        calmHtml.includes('data-testid="wave62-mental-joy-section"') &&
        calmHtml.includes('data-testid="wave62-authored-works-section"'),
      'Calm CharacterProfileModal SSR renders wave62-med-mood-card and all 4 subsections'
    );
    check(
      calmText.includes('Clinic Clear') &&
        calmText.includes('Bionic Heart') &&
        calmText.includes('Archotech Neural Core') &&
        calmText.includes('Minor <35') &&
        calmText.includes('Major <22') &&
        calmText.includes('Extreme <10'),
      'Calm CharacterProfileModal SSR displays plain-English clinic status, bionic catalog & break thresholds'
    );
    check(
      !calmText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(calmText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(calmText),
      'Calm CharacterProfileModal SSR has 0 NaN, 100% English, and 0 raw snake_case leaks'
    );

    // Sparse / malformed legacy inputs never crash
    const sparse = {} as unknown as GameState;
    const sparseVm = buildWave62ColonistMedMoodViewModel(sparse, 'missing-id');
    check(
      sparseVm.bionics.actions.length === 6 &&
        sparseVm.mental.joyKinds.length === 7 &&
        sparseVm.clinic.hasActiveDisease === false,
      'Sparse legacy empty object safely returns complete default colonist view-model'
    );
    check(
      buildWave62TileRoomQualityViewModel(sparse, 0, 0) === null &&
        buildWave62TileRoomQualityViewModel(calm, -1, 0) === null &&
        buildWave62TileRoomQualityViewModel(calm, 999, 999) === null,
      'Sparse / out-of-bounds inputs safely return null from buildWave62TileRoomQualityViewModel'
    );
  }

  // =========================================================================
  // 2. Active Disease & Immunity Race + Hospital/Vitals/Cleanliness Breakdown + Paid Tending
  // =========================================================================
  {
    const sick = makeWave62TestColony(620210, 14);
    const hero = sick.pawns[0];
    clearArea(sick, 8, 8, 16, 16);
    buildEnclosedRoom(sick, 8, 8, 15, 15, 'stone_floor', 'stone_wall');
    sick.tiles[11][11].structure = { type: 'med_bed', hp: 120, maxHp: 120 };
    markGridDirty(sick);

    hero.x = 11.5;
    hero.y = 11.5;
    hero.job = { type: 'sleep', tx: 11, ty: 11, label: 'Resting in Hospital Bed' };
    sick.livingExpansion = {
      structuresTemp: {
        day: 14,
        hour: 11,
        rooms: [],
        placements: [
          { uid: 'hosp-1', id: 'hospital_bed', x: 11, y: 11, roomId: 'r-hosp', linkedRoomId: null, quality: 'normal', hp: 150, isOpen: false, fuelWood: 0 },
          { uid: 'vit-1', id: 'vitals_monitor', x: 12, y: 11, roomId: 'r-hosp', linkedRoomId: null, quality: 'normal', hp: 100, isOpen: false, fuelWood: 0 },
        ],
      },
    };

    const med = createRimworldMedicalQualityState(620211, 14, 'Suncrest Haven');
    triggerDiseaseOutbreak(med, {
      colonistId: hero.id,
      colonistName: hero.name,
      diseaseId: 'plague',
      day: 14,
      initialSeverity: 0.64,
      initialImmunity: 0.58,
      ageYears: hero.age,
    });
    triggerDiseaseOutbreak(med, {
      colonistId: hero.id,
      colonistName: hero.name,
      diseaseId: 'gut_worms',
      day: 14,
      initialSeverity: 0.42,
      initialImmunity: 0.20,
      ageYears: hero.age,
    });

    // Store in compact JSON object format matching Wave 62 Track 1 (#580)
    sick.livingExpansion.rimworldMedQual = JSON.parse(serializeMedicalQualityForSave(med));

    const snapBefore = JSON.stringify(sick);
    const vm = buildWave62ColonistMedMoodViewModel(sick, hero.id);
    check(JSON.stringify(sick) === snapBefore, 'Diseased buildWave62ColonistMedMoodViewModel performs ZERO mutation');
    check(vm.hasLiveMedQualState === true, 'Compact JSON object rimworldMedQual decoded cleanly');
    check(vm.clinic.hasActiveDisease === true && vm.clinic.hasLethalDisease === true, 'Detects active lethal Plague outbreak');
    check(vm.clinic.activeDiseases.length === 2, 'Tracks both Plague and Gut Worms simultaneously');
    check(
      vm.clinic.activeDiseases[0].diseaseId === 'plague' &&
        vm.clinic.activeDiseases[0].severityPct === 64 &&
        vm.clinic.activeDiseases[0].immunityPct === 58 &&
        vm.clinic.activeDiseases[0].lethal === true &&
        vm.clinic.activeDiseases[0].tendedToday === false,
      'Plague leads list with exact 64% Severity vs 58% Immunity, lethal badge, and untended status'
    );
    check(
      vm.clinic.activeDiseases[1].diseaseId === 'gut_worms' &&
        vm.clinic.activeDiseases[1].lethal === false &&
        vm.clinic.activeDiseases[1].diseaseLabel === 'Gut Worms',
      'Gut Worms renders as non-lethal chronic illness in plain English'
    );
    check(
      vm.clinic.careBreakdown.inBedRest === true &&
        vm.clinic.careBreakdown.inHospitalBed === true &&
        vm.clinic.careBreakdown.hasVitalsMonitor === true &&
        vm.clinic.careBreakdown.cleanRoom === true &&
        vm.clinic.careBreakdown.immunityGainPct >= 134,
      `Hospital Bed (+11%) + Vitals Monitor (+7%) + Clean Room (+6%) + Bed Rest (+10%) yields >= 134% immunity rate (got ${vm.clinic.careBreakdown.immunityGainPct}%)`
    );
    check(vm.clinic.canTendDisease === true, 'Tend Disease CTA enabled when Medicine >= 1');

    // SSR check on Health tab
    const sickHtml = renderProfileMarkup(sick, hero.id, 'health');
    const sickText = stripTags(sickHtml);
    check(JSON.stringify(sick) === snapBefore, 'Diseased CharacterProfileModal Health tab SSR performs ZERO mutation');
    check(
      sickHtml.includes('data-testid="wave62-disease-card-plague"') &&
        sickHtml.includes('data-testid="wave62-disease-lethal-plague"') &&
        sickHtml.includes('data-testid="wave62-care-breakdown"') &&
        sickHtml.includes('data-testid="wave62-tend-disease-btn"'),
      'Health tab SSR renders Plague race card, lethal badge, care breakdown & Tend button'
    );
    check(
      sickText.includes('Plague') &&
        sickText.includes('Lethal Threat') &&
        sickText.includes('64%') &&
        sickText.includes('58%') &&
        sickText.includes('Hospital Bed +11% Active') &&
        sickText.includes('Vitals Monitor +7% Active') &&
        sickText.includes('Clean Room +6% Active') &&
        sickText.includes('Untended — Needs Medical Care'),
      'Health tab SSR displays exact Severity vs Immunity %, Lethal pill & Hospital/Vitals/Cleanliness breakdown'
    );
    check(
      !sickText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(sickText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(sickText),
      'Diseased SSR output has 0 NaN, 100% English, and 0 raw snake_case leaks'
    );

    // Paid tending deducts exactly 1 real Medicine and updates tend status
    const medBefore = sick.resources.medicine;
    const tendRes = executeWave62TendColonistDisease(sick, hero.id, 'industrial');
    check(
      tendRes.ok === true &&
        tendRes.medicineSpent === 1 &&
        sick.resources.medicine === medBefore - 1 &&
        tendRes.tendQualityPct >= 60,
      `executeWave62TendColonistDisease spends 1 real Medicine (${medBefore} -> ${sick.resources.medicine}) and applies ${tendRes.tendQualityPct}% quality tend`
    );
    const afterTendVm = buildWave62ColonistMedMoodViewModel(sick, hero.id);
    check(
      afterTendVm.clinic.activeDiseases[0].tendedToday === true &&
        afterTendVm.clinic.activeDiseases[0].tendStatusLabel.includes('Tended Today'),
      'Post-tend view-model shows Tended Today status'
    );

    // Zero-freebie Medicine shortfall guard
    sick.resources.medicine = 0;
    const noMedVm = buildWave62ColonistMedMoodViewModel(sick, hero.id);
    check(
      noMedVm.clinic.canTendDisease === false && noMedVm.clinic.tendDisabledReason === 'Need 1 Medicine',
      '0 Medicine cleanly disables Tend Illness with Need 1 Medicine reason'
    );
    const noMedSnap = JSON.stringify(sick);
    const failTend = executeWave62TendColonistDisease(sick, hero.id, 'industrial');
    check(
      failTend.ok === false && failTend.medicineSpent === 0 && JSON.stringify(sick) === noMedSnap,
      'Shortfall tend attempt fails atomically with 0 freebies and 0 mutation'
    );
  }

  // =========================================================================
  // 3. Bionic Organs Installed + 6 Bionic Surgery Actions + Shortfall & Paid Execution
  // =========================================================================
  {
    const bio = makeWave62TestColony(620220, 18);
    const hero = bio.pawns[0];
    const med = createRimworldMedicalQualityState(6101, 18, 'Suncrest Haven');

    // Pre-install Bionic Heart deterministically
    const seedSupplies = createSurgerySupplyPool({ steel: 500, component: 40, medicine: 20, silver: 4000 });
    const preInstall = performBionicSurgery(med, {
      colonistId: hero.id,
      colonistName: hero.name,
      implantId: 'bionic_heart',
      doctorSkill: 20,
      doctorName: 'Marcus Hale',
      supplies: seedSupplies,
      inHospitalBed: true,
      hasVitalsMonitor: true,
      roomCleanliness: 0.8,
      roomLight: 1.0,
      medicineTier: 'glitterworld',
      inspiredSurgery: true,
      day: 18,
    });
    check(preInstall.installed === true, 'Seeded Bionic Heart installed cleanly');

    // Store as JSON string format to also test string decoding path
    bio.livingExpansion = {
      rimworldMedQual: serializeMedicalQualityForSave(med),
    };

    // Give enough resources for Bionic Arm (70 Steel, 4 Comp, 2 Med, 230 Silver)
    // but SHORT for Archotech Neural Core (90 Steel, 8 Comp, 4 Med, 650 Silver)
    bio.resources.steel = 75;
    bio.resources.component = 5;
    bio.resources.medicine = 2;
    bio.resources.silver = 300;

    const snapBefore = JSON.stringify(bio);
    const vm = buildWave62ColonistMedMoodViewModel(bio, hero.id);
    check(JSON.stringify(bio) === snapBefore, 'Bionic buildWave62ColonistMedMoodViewModel performs ZERO mutation');
    check(
      vm.bionics.installedCount === 1 &&
        vm.bionics.installed[0].id === 'bionic_heart' &&
        vm.bionics.bonuses.immunity >= 0.12 &&
        vm.bionics.bonuses.moving >= 0.10,
      'Installed Bionic Heart listed with exact +10% Moving & +12% Immunity bonuses'
    );

    // Verify all 6 bionic implant catalog rows expose exact real costs & valid bounded surgical success %
    for (const implantId of BIONIC_IMPLANT_IDS) {
      const act = vm.bionics.actions.find((a) => a.implantId === implantId)!;
      const spec = BIONIC_IMPLANT_CATALOG[implantId];
      check(
        Boolean(act) &&
          act.label === spec.label &&
          act.bodySlotLabel === spec.bodySlotLabel &&
          act.cost.steel === spec.cost.steel &&
          act.cost.component === spec.cost.component &&
          act.cost.medicine === spec.cost.medicine &&
          act.cost.silver === spec.cost.silver &&
          act.successChancePct >= 5 &&
          act.successChancePct <= 98,
        `${spec.label} row matches exact catalog costs (${act?.costLabel}) and bounded success (${act?.successChancePct}%)`
      );
    }

    const heartAct = vm.bionics.actions.find((a) => a.implantId === 'bionic_heart')!;
    const armAct = vm.bionics.actions.find((a) => a.implantId === 'bionic_arm')!;
    const archoAct = vm.bionics.actions.find((a) => a.implantId === 'archotech_neural_core')!;

    check(
      heartAct.installed === true && heartAct.canInstall === false && heartAct.disabledReason === 'Already installed',
      'Already-installed Bionic Heart disables re-implant cleanly'
    );
    check(
      armAct.canInstall === true &&
        armAct.cost.steel === BIONIC_IMPLANT_CATALOG.bionic_arm.cost.steel &&
        armAct.cost.component === BIONIC_IMPLANT_CATALOG.bionic_arm.cost.component &&
        armAct.cost.medicine === BIONIC_IMPLANT_CATALOG.bionic_arm.cost.medicine &&
        armAct.cost.silver === BIONIC_IMPLANT_CATALOG.bionic_arm.cost.silver &&
        armAct.successChancePct >= 50 &&
        armAct.successChancePct <= 98,
      `Bionic Arm shows exact costs and bounded surgical success (${armAct.successChancePct}%)`
    );
    check(
      archoAct.canInstall === false &&
        archoAct.shortfalls.length === 4 &&
        Boolean(archoAct.disabledReason?.includes('15 Steel')) &&
        Boolean(archoAct.disabledReason?.includes('3 Components')) &&
        Boolean(archoAct.disabledReason?.includes('2 Medicine')) &&
        Boolean(archoAct.disabledReason?.includes('350 Silver')),
      `Archotech Neural Core accurately computes all 4 resource shortfalls (${archoAct.disabledReason})`
    );

    // SSR check verifies installed badge, exact cost, shortfall disabled button & disabled:text-slate-400
    const bioHtml = renderProfileMarkup(bio, hero.id, 'health');
    const bioText = stripTags(bioHtml);
    check(JSON.stringify(bio) === snapBefore, 'Bionic CharacterProfileModal SSR performs ZERO mutation');
    check(
      bioHtml.includes('data-testid="wave62-installed-bionics"') &&
        bioHtml.includes('data-testid="wave62-bionic-btn-bionic_heart"') &&
        bioHtml.includes('data-testid="wave62-bionic-btn-bionic_spine"') &&
        bioHtml.includes('data-testid="wave62-bionic-btn-bionic_eyes"') &&
        bioHtml.includes('data-testid="wave62-bionic-btn-bionic_arm"') &&
        bioHtml.includes('data-testid="wave62-bionic-btn-bionic_leg"') &&
        bioHtml.includes('data-testid="wave62-bionic-btn-archotech_neural_core"'),
      'SSR renders installed bionics and all 6 bionic surgery action buttons'
    );
    check(
      bioText.includes('Bionic Heart (Heart)') &&
        bioText.includes('90 Steel · 8 Components · 4 Medicine · 650 Silver') &&
        bioText.includes('Need 15 Steel, 3 Components, 2 Medicine, 350 Silver'),
      'SSR renders installed Bionic Heart, exact Archotech Neural Core cost & shortfall label'
    );
    check(
      !bioText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(bioText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(bioText),
      'Bionic SSR has 0 NaN, 100% English, and 0 raw snake_case leaks'
    );

    // Atomic shortfall rejection (zero freebies)
    const rejectArcho = executeWave62BionicSurgery(bio, hero.id, 'archotech_neural_core');
    check(
      rejectArcho.ok === false &&
        rejectArcho.installed === false &&
        rejectArcho.costPaid.steel === 0 &&
        JSON.stringify(bio) === snapBefore,
      'Shortfall bionic surgery rejects atomically with 0 resource deduction'
    );

    // Paid Bionic Arm surgery deducts exact real Steel/Component/Medicine/Silver
    const steel0 = bio.resources.steel;
    const comp0 = bio.resources.component ?? 0;
    const med0 = bio.resources.medicine;
    const silver0 = bio.resources.silver;
    const armRes = executeWave62BionicSurgery(bio, hero.id, 'bionic_arm');
    check(
      armRes.costPaid.steel === 70 &&
        armRes.costPaid.component === 4 &&
        armRes.costPaid.medicine === 2 &&
        armRes.costPaid.silver === 230 &&
        bio.resources.steel === steel0 - 70 &&
        (bio.resources.component ?? 0) === comp0 - 4 &&
        bio.resources.medicine === med0 - 2 &&
        bio.resources.silver === silver0 - 230,
      'Paid Bionic Arm surgery atomically deducts exact 70 Steel, 4 Components, 2 Medicine, 230 Silver'
    );
  }

  // =========================================================================
  // 4. Mental Health (Minor/Major/Extreme Break Risk, Active Break, Catharsis +25),
  //    7-Kind Joy Boredom Tolerance, High-Mood Inspiration & Masterwork/Legendary Engravings
  // =========================================================================
  {
    const mindState = makeWave62TestColony(620230, 20);
    const hero = mindState.pawns[0];
    const second = mindState.pawns[1];

    // Setup MoodMental state:
    // - hero: High-Mood Inspired Creativity + Catharsis (+25 mood) + high boredom on Social Hearth
    // - second: Extreme break risk (mood 8%) + active Berserk Rage mental break
    let mood = createRimworldMoodMentalState({
      seed: 620231,
      day: 20,
      colonists: [
        { id: hero.id, name: hero.name, joyLevel: 62 },
        { id: second.id, name: second.name, joyLevel: 18 },
      ],
    });
    // Repeat social_hearth to drive boredom tolerance high (>= 75% Bored)
    for (let k = 0; k < 5; k += 1) {
      mood = recordColonistJoyActivity(mood, {
        colonistId: hero.id,
        colonistName: hero.name,
        joyKind: 'social_hearth',
        durationHours: 1.5,
      }).state;
    }
    const heroRec = mood.colonists.find((c) => c.id === hero.id)!;
    heroRec.catharsis = {
      moodBonus: 25,
      remainingDays: 2.2,
      sourceBreakId: 'sad_wander',
      grantedDay: 19,
    };
    heroRec.inspiration = {
      id: 'inspired_creativity',
      label: 'Inspired Creativity',
      remainingDays: 3.5,
      grantedDay: 20,
    };

    const secondRec = mood.colonists.find((c) => c.id === second.id)!;
    secondRec.activeBreak = {
      id: 'berserk_rage',
      severity: 'extreme',
      label: 'Berserk Rage',
      remainingDays: 1.2,
      startedDay: 20,
      mealsConsumed: 0,
      structureDamageHp: 95,
    };
    hero.mood = 88;
    second.mood = 8;

    // Seed Masterwork & Legendary authored engravings by hero
    const med = createRimworldMedicalQualityState(620232, 20, 'Suncrest Haven');
    rollCraftQualityWithEngraving(med, {
      itemName: 'Charge Rifle',
      itemCategory: 'weapon',
      crafterSkill: 20,
      crafterName: hero.name,
      inspiredCreativity: true,
      colonyName: 'Suncrest Haven',
      day: 19,
      milestone: 'the winter raid defense',
      commemoratedColonist: hero.name,
      rollSeedOverride: 77777,
    });
    rollCraftQualityWithEngraving(med, {
      itemName: 'Grand Marble Sculpture',
      itemCategory: 'sculpture',
      crafterSkill: 18,
      crafterName: hero.name,
      inspiredCreativity: true,
      colonyName: 'Suncrest Haven',
      day: 20,
      milestone: 'the solstice feast',
      commemoratedColonist: 'Marcus Hale',
      rollSeedOverride: 99999,
    });

    // Store in compact wrapper { v, d, p } format to test wrapper decoding too!
    mindState.livingExpansion = {
      rimworldMedQual: { v: 1, d: 20, p: JSON.parse(serializeMedicalQualityForSave(med)) },
      rimworldMoodMental: JSON.parse(serializeMoodMentalForSave(mood)),
    };

    const snapBefore = JSON.stringify(mindState);
    const heroVm = buildWave62ColonistMedMoodViewModel(mindState, hero.id);
    const secondVm = buildWave62ColonistMedMoodViewModel(mindState, second.id);
    check(JSON.stringify(mindState) === snapBefore, 'Mental/Inspiration/Works view-model performs ZERO mutation');

    // Hero checks: Catharsis + Inspiration + Boredom Warning + Authored Masterwork/Legendary works
    check(
      heroVm.mental.catharsis !== null &&
        heroVm.mental.catharsis.badgeText === 'Catharsis (+25 mood)',
      'Catharsis (+25 mood) badge populated accurately'
    );
    check(
      heroVm.mental.inspiration !== null &&
        heroVm.mental.inspiration.id === 'inspired_creativity' &&
        heroVm.mental.inspiration.bonusBadge === 'Inspired Creativity +2 Quality',
      'Active High-Mood Inspiration displays Inspired Creativity +2 Quality'
    );
    check(
      heroVm.mental.topBoredomKind !== null &&
        heroVm.mental.topBoredomKind.id === 'social_hearth' &&
        heroVm.mental.topBoredomKind.tolerancePct >= 75 &&
        Boolean(heroVm.mental.boredomWarning?.includes('Social Hearth')),
      `Top Boredom Tolerance warning flags Social Hearth (${heroVm.mental.topBoredomKind?.tolerancePct}%)`
    );
    check(
      heroVm.craftedWorks.items.length >= 1 &&
        heroVm.craftedWorks.items.every((w) => w.quality === 'masterwork' || w.quality === 'legendary'),
      `Authored Masterwork/Legendary engravings loaded (${heroVm.craftedWorks.items.length} works)`
    );

    // Second colonist checks: Extreme Break Risk + Active Berserk Rage
    check(
      secondVm.mental.breakRiskTier === 'extreme' &&
        secondVm.mental.breakRiskLabel === 'Extreme Break Risk (<10)' &&
        secondVm.mental.activeBreak?.id === 'berserk_rage' &&
        secondVm.mental.activeBreak?.label === 'Berserk Rage',
      'Extreme Break Risk (<10) and active Berserk Rage break reported accurately'
    );

    // Verify Minor (<35) & Major (<22) break risk thresholds too
    const tierCheckState = makeWave62TestColony(620233, 12);
    tierCheckState.pawns[0].mood = 28;
    const minorVm = buildWave62ColonistMedMoodViewModel(tierCheckState, tierCheckState.pawns[0].id);
    tierCheckState.pawns[0].mood = 16;
    const majorVm = buildWave62ColonistMedMoodViewModel(tierCheckState, tierCheckState.pawns[0].id);
    check(
      minorVm.mental.breakRiskTier === 'minor' &&
        minorVm.mental.breakRiskLabel === 'Minor Break Risk (<35)' &&
        majorVm.mental.breakRiskTier === 'major' &&
        majorVm.mental.breakRiskLabel === 'Major Break Risk (<22)',
      'Break risk thresholds accurately distinguish Minor (<35) and Major (<22)'
    );

    // SSR check on Overview + Mind tabs
    const heroHtml = renderProfileMarkup(mindState, hero.id, 'overview');
    const heroText = stripTags(heroHtml);
    const heroMindHtml = renderProfileMarkup(mindState, hero.id, 'mind');
    const secondHtml = renderProfileMarkup(mindState, second.id, 'mind');
    const secondText = stripTags(secondHtml);

    check(JSON.stringify(mindState) === snapBefore, 'Inspired/Break CharacterProfileModal SSR performs ZERO mutation');
    check(
      heroHtml.includes('data-testid="wave62-catharsis-badge"') &&
        heroHtml.includes('data-testid="wave62-inspiration-banner"') &&
        heroHtml.includes('data-testid="wave62-boredom-warning"') &&
        heroHtml.includes('data-testid="wave62-joy-kinds-grid"') &&
        heroMindHtml.includes('data-testid="wave62-mind-mood-card"'),
      'SSR renders Catharsis badge, Inspiration banner, Boredom warning, 7 Joy Kinds grid & Mind tab card'
    );
    check(
      heroText.includes('Catharsis (+25 mood)') &&
        heroText.includes('Inspired Creativity +2 Quality') &&
        heroText.includes('Boredom Tolerance Warning') &&
        heroText.includes('Social Hearth') &&
        heroText.includes('Cosmic Dream Dome') &&
        JOY_KINDS.every((jk) => heroHtml.includes(`data-testid="wave62-joy-kind-${jk}"`)),
      'SSR displays Catharsis (+25 mood), Inspired Creativity +2 Quality, Boredom Warning & all 7 Joy Kinds'
    );
    check(
      secondHtml.includes('data-testid="wave62-active-break-banner"') &&
        secondText.includes('Extreme Break Risk (<10)') &&
        secondText.includes('Berserk Rage'),
      'Mind tab SSR displays Extreme Break Risk (<10) and active Berserk Rage mental break'
    );
    check(
      !heroText.includes('NaN') &&
        !secondText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(heroText) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(secondText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(heroText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(secondText),
      'Inspired & Break SSR outputs have 0 NaN, 100% English, and 0 raw snake_case leaks'
    );
  }

  // =========================================================================
  // 5. TileContextCard: Filthy Room Bottleneck vs Cleaned Room Upgrade + All Room Types
  // =========================================================================
  {
    const roomState = makeWave62TestColony(620240, 16);
    clearArea(roomState, 6, 6, 26, 24);

    // Build spacious enclosed 7x7 stone-floored Dining Hall (interior 5x5 = 25 tiles)
    buildEnclosedRoom(roomState, 8, 8, 14, 14, 'stone_floor', 'stone_wall');
    roomState.tiles[11][11].structure = { type: 'table', hp: 100, maxHp: 100 };
    roomState.tiles[10][10].structure = { type: 'lamp', hp: 80, maxHp: 80 };
    roomState.tiles[10][12].structure = { type: 'heater', hp: 90, maxHp: 90 };

    // Dirty every interior tile heavily -> filthy floor MUST drag room down to Awful/Dull!
    for (let y = 9; y <= 13; y += 1) {
      for (let x = 9; x <= 13; x += 1) {
        roomState.tiles[y][x].filth = 0.88;
      }
    }
    markGridDirty(roomState);

    const filthyBefore = JSON.stringify(roomState);
    const filthyVm = buildWave62TileRoomQualityViewModel(roomState, 11, 11);
    check(JSON.stringify(roomState) === filthyBefore, 'Filthy-room buildWave62TileRoomQualityViewModel performs ZERO mutation');
    check(
      filthyVm !== null &&
        filthyVm.room !== null &&
        filthyVm.room.roomCategoryLabel === 'Dining Hall' &&
        (filthyVm.room.tier === 'awful' || filthyVm.room.tier === 'dull') &&
        filthyVm.room.filthBottleneckActive === true &&
        filthyVm.room.bottleneckAlert === 'Filthy floor dragging room down — clean for instant mood boost!',
      `Filthy Dining Hall dragged down to ${filthyVm?.room?.tierLabel} with exact filth bottleneck alert`
    );

    // SSR of TileContextCard on filthy dining hall table (portrait & compactLandscape)
    const filthyHtml = renderTileMarkup(roomState, 11, 11, false);
    const filthyLandHtml = renderTileMarkup(roomState, 11, 11, true);
    const filthyText = stripTags(filthyHtml);
    check(JSON.stringify(roomState) === filthyBefore, 'Filthy-room TileContextCard SSR performs ZERO mutation');
    check(
      filthyHtml.includes('data-testid="wave62-room-quality-card"') &&
        filthyHtml.includes('data-testid="wave62-room-tier-badge"') &&
        filthyHtml.includes('data-testid="wave62-room-factors-grid"') &&
        filthyHtml.includes('data-testid="wave62-room-bottleneck-alert"') &&
        filthyHtml.includes('data-testid="wave62-room-bonuses"') &&
        filthyHtml.includes('data-testid="wave62-room-details-toggle"') &&
        filthyLandHtml.includes('data-testid="wave62-room-quality-card"'),
      'Filthy-room TileContextCard SSR renders wave62-room-quality-card cleanly in both portrait & 844x390 landscape'
    );
    check(
      filthyText.includes('Filthy floor dragging room down — clean for instant mood boost!') &&
        filthyText.includes('Dining Hall') &&
        filthyText.includes('Space') &&
        filthyText.includes('Wealth') &&
        filthyText.includes('Beauty') &&
        filthyText.includes('Cleanliness'),
      'Filthy-room SSR displays bottleneck alert and all 4 RimWorld room factors'
    );
    check(
      !filthyText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(filthyText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(filthyText),
      'Filthy-room SSR has 0 NaN, 100% English, and 0 raw snake_case leaks'
    );

    // Clean the floor -> room impressiveness immediately jumps UP with positive mood bonus!
    for (let y = 9; y <= 13; y += 1) {
      for (let x = 9; x <= 13; x += 1) {
        roomState.tiles[y][x].filth = 0;
      }
    }
    const cleanVm = buildWave62TileRoomQualityViewModel(roomState, 11, 11);
    check(
      cleanVm !== null &&
        cleanVm.room !== null &&
        cleanVm.room.score > filthyVm!.room!.score + 25 &&
        cleanVm.room.tierIndex >= 3 &&
        cleanVm.room.filthBottleneckActive === false &&
        cleanVm.room.moodDelta > 0,
      `Cleaning floor lifts Dining Hall from ${filthyVm!.room!.tierLabel} (${filthyVm!.room!.score}) to ${cleanVm?.room?.tierLabel} (${cleanVm?.room?.score}) with +${cleanVm?.room?.moodDelta} mood`
    );

    // Verify Bedroom, Tavern, Hospital, Workshop enclosed rooms all classify cleanly
    buildEnclosedRoom(roomState, 16, 8, 21, 13, 'stone_floor', 'stone_wall');
    roomState.tiles[10][18].structure = { type: 'med_bed', hp: 120, maxHp: 120 };
    const hospVm = buildWave62TileRoomQualityViewModel(roomState, 18, 10);
    check(
      hospVm?.room?.role === 'hospital' && hospVm.room.roomCategoryLabel === 'Hospital',
      'Enclosed med_bed room evaluates as Hospital'
    );

    roomState.tiles[10][18].structure = { type: 'tavern_bar', hp: 120, maxHp: 120 };
    const tavernVm = buildWave62TileRoomQualityViewModel(roomState, 18, 10);
    check(
      tavernVm?.room?.role === 'rec_room' && tavernVm.room.roomCategoryLabel === 'Frontier Tavern',
      'Enclosed tavern_bar room evaluates as Frontier Tavern (Recreation Room)'
    );

    roomState.tiles[10][18].structure = { type: 'forge', hp: 150, maxHp: 150 };
    const workVm = buildWave62TileRoomQualityViewModel(roomState, 18, 10);
    check(
      workVm?.room?.roomCategoryLabel === 'Workshop',
      'Enclosed forge room evaluates as Workshop'
    );

    roomState.tiles[10][18].structure = { type: 'bed', hp: 100, maxHp: 100 };
    const bedVm = buildWave62TileRoomQualityViewModel(roomState, 18, 10);
    check(
      bedVm?.room?.role === 'bedroom' && bedVm.room.roomCategoryLabel === 'Bedroom',
      'Enclosed bed room evaluates as Bedroom'
    );
  }

  // =========================================================================
  // 6. Masterwork / Legendary Room & Art Engraving Inspector (Sculpture, Bed & Weapon Rack)
  // =========================================================================
  {
    const mwState = makeWave62TestColony(620250, 22);
    clearArea(mwState, 5, 5, 22, 22);

    // Build grand 9x9 stone-floored room (interior 7x7 = 49 tiles)
    buildEnclosedRoom(mwState, 6, 6, 14, 14, 'stone_floor', 'stone_wall');
    mwState.tiles[10][10].structure = {
      type: 'art_bench',
      hp: 160,
      maxHp: 160,
      quality: 'masterwork',
      qualityTitle: 'Dawn Over Suncrest',
      history: { id: 'h-art-1', builtByName: 'Elena Vance', builtDay: 21 },
    };
    mwState.tiles[9][9].structure = { type: 'tavern_bar', hp: 140, maxHp: 140, quality: 'masterwork' };
    mwState.tiles[9][11].structure = { type: 'game_hall', hp: 140, maxHp: 140, quality: 'masterwork' };
    mwState.tiles[11][11].structure = { type: 'lamp', hp: 80, maxHp: 80 };

    // Also place a Masterwork Royal Bed & Legendary Weapon Rack inside
    const med = createRimworldMedicalQualityState(620251, 22, 'Suncrest Haven');
    const legSculpture = rollCraftQualityWithEngraving(med, {
      itemName: 'Jade Grand Sculpture',
      itemCategory: 'sculpture',
      crafterSkill: 20,
      crafterName: 'Elena Vance',
      inspiredCreativity: true,
      colonyName: 'Suncrest Haven',
      day: 21,
      milestone: 'the grand frontier peace',
      commemoratedColonist: 'Elena Vance',
      rollSeedOverride: 77777,
    });
    const mwWeapon = rollCraftQualityWithEngraving(med, {
      itemName: 'Plasma Lance',
      itemCategory: 'weapon',
      crafterSkill: 18,
      crafterName: 'Marcus Hale',
      inspiredCreativity: true,
      colonyName: 'Suncrest Haven',
      day: 22,
      milestone: 'the mech bastion siege',
      commemoratedColonist: 'Sera Lin',
      rollSeedOverride: 88888,
    });
    check(
      (legSculpture.quality === 'masterwork' || legSculpture.quality === 'legendary') &&
        (mwWeapon.quality === 'masterwork' || mwWeapon.quality === 'legendary'),
      'Seeded authentic Masterwork/Legendary sculpture & weapon engravings'
    );

    const mood = registerColonyRoom(
      createRimworldMoodMentalState({ seed: 620252, day: 22 }),
      {
        id: 'grand-hall',
        name: 'Grand Gallery',
        role: 'rec_room',
        area: 49,
        wealth: 5200,
        beauty: 16,
        cleanliness: 0.9,
      }
    ).state;

    mwState.livingExpansion = {
      rimworldMedQual: JSON.parse(serializeMedicalQualityForSave(med)),
      rimworldMoodMental: JSON.parse(serializeMoodMentalForSave(mood)),
    };
    markGridDirty(mwState);

    const mwBefore = JSON.stringify(mwState);
    const artVm = buildWave62TileRoomQualityViewModel(mwState, 10, 10);
    check(JSON.stringify(mwState) === mwBefore, 'Masterwork-room buildWave62TileRoomQualityViewModel performs ZERO mutation');
    check(
      artVm !== null &&
        artVm.room !== null &&
        (artVm.room.tier === 'very_impressive' || artVm.room.tier === 'unbelievably_impressive') &&
        artVm.room.moodDelta >= 6 &&
        artVm.engraving !== null &&
        (artVm.engraving.quality === 'masterwork' || artVm.engraving.quality === 'legendary'),
      `Masterwork room achieved ${artVm?.room?.tierLabel} (${artVm?.room?.score}/100, +${artVm?.room?.moodDelta} mood) with ${artVm?.engraving?.qualityLabel} engraving`
    );

    const artHtml = renderTileMarkup(mwState, 10, 10, false);
    const artText = stripTags(artHtml);
    check(JSON.stringify(mwState) === mwBefore, 'Masterwork-room TileContextCard SSR performs ZERO mutation');
    check(
      artHtml.includes('data-testid="wave62-room-quality-card"') &&
        artHtml.includes('data-testid="wave62-tile-engraving-card"'),
      'Masterwork-room TileContextCard SSR renders both room impressiveness and engraving card'
    );
    check(
      artText.includes(artVm!.room!.tierLabel) &&
        artText.includes(artVm!.engraving!.title) &&
        artText.includes(artVm!.engraving!.crafterName) &&
        artText.includes('Silver'),
      'Masterwork-room SSR displays 7-tier label, engraving title, crafter name, and market value'
    );
    check(
      !artText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(artText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(artText),
      'Masterwork-room SSR has 0 NaN, 100% English, and 0 raw snake_case leaks'
    );

    // Weapon Rack tile engraving lookup
    (mwState.tiles[12][10] as unknown as { structure: Record<string, unknown> }).structure = {
      type: 'weapon_rack',
      hp: 120,
      maxHp: 120,
      quality: 'masterwork',
    };
    const rackVm = buildWave62TileRoomQualityViewModel(mwState, 10, 12);
    check(
      rackVm !== null &&
        rackVm.engraving !== null &&
        rackVm.engraving.itemName === 'Plasma Lance',
      'Weapon Rack tile surfaces linked Masterwork/Legendary weapon engraving'
    );

    // Masterwork Bed tile engraving fallback
    mwState.tiles[12][12].structure = {
      type: 'bed',
      hp: 120,
      maxHp: 120,
      quality: 'masterwork',
      qualityTitle: 'Sovereign Cedar Bed',
      history: { id: 'h-bed-1', builtByName: 'Sera Lin', builtDay: 20 },
    };
    const bedEngVm = buildWave62TileRoomQualityViewModel(mwState, 12, 12);
    check(
      bedEngVm !== null &&
        bedEngVm.engraving !== null &&
        bedEngVm.engraving.quality === 'masterwork' &&
        bedEngVm.engraving.title === 'Sovereign Cedar Bed' &&
        bedEngVm.engraving.crafterName === 'Sera Lin',
      'Masterwork Bed tile surfaces its quality tier, title, and crafter engraving'
    );
  }

  // =========================================================================
  // 7. Regression Guards (Suites 211/224/266/282) + Static Architecture & Mobile Hygiene Audits
  // =========================================================================
  {
    // Regression guards: outdoor plain bed, Day-1 wood_wall, table, stove & empty grass MUST still return null from buildTileContextViewModel
    const day1 = makeWave62TestColony(620260, 1);
    clearArea(day1, 4, 4, 12, 12);
    day1.tiles[6][6].structure = { type: 'bed', hp: 100, maxHp: 100 };
    day1.tiles[7][6].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
    day1.tiles[8][6].structure = { type: 'table', hp: 100, maxHp: 100 };
    day1.tiles[9][6].structure = { type: 'stove', hp: 120, maxHp: 120 };
    markGridDirty(day1);

    check(buildTileContextViewModel(day1, 6, 6) === null, 'Regression guard: plain bed STILL returns null from buildTileContextViewModel');
    check(buildTileContextViewModel(day1, 6, 7) === null, 'Regression guard: Day-1 wood_wall STILL returns null from buildTileContextViewModel');
    check(buildTileContextViewModel(day1, 6, 8) === null, 'Regression guard: table STILL returns null from buildTileContextViewModel');
    check(buildTileContextViewModel(day1, 6, 9) === null, 'Regression guard: healthy stove STILL returns null from buildTileContextViewModel');
    check(buildTileContextViewModel(day1, 5, 5) === null, 'Regression guard: empty grass STILL returns null from buildTileContextViewModel');
    check(
      buildWave62TileRoomQualityViewModel(day1, 5, 5) === null &&
        renderTileMarkup(day1, 5, 5) === '',
      'Outdoor empty grass returns null from buildWave62TileRoomQualityViewModel and empty SSR from TileContextCard'
    );

    // Static architecture & mobile layout audits
    const root = process.cwd();
    const profilePath = path.resolve(root, 'src', 'components', 'CharacterProfileModal.tsx');
    const tilePath = path.resolve(root, 'src', 'components', 'TileContextCard.tsx');
    const selfPath = path.resolve(root, 'tests', 'wave62UiMedMoodQual.test.ts');

    const profileSrc = fs.readFileSync(profilePath, 'utf8');
    const tileSrc = fs.readFileSync(tilePath, 'utf8');
    const selfSrc = fs.readFileSync(selfPath, 'utf8');

    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenRng = ['Math', '.random('].join('');

    check(
      !profileSrc.includes(forbiddenBridge) &&
        profileSrc.includes("from '../game/systems/rimworldMedicalQuality'") &&
        profileSrc.includes("from '../game/systems/rimworldMoodMental'"),
      'CharacterProfileModal.tsx imports purely from rimworldMedicalQuality & rimworldMoodMental with 0 liveRuntimeBridge imports'
    );
    check(
      !tileSrc.includes(forbiddenBridge) &&
        tileSrc.includes("from '../game/systems/rimworldMedicalQuality'") &&
        tileSrc.includes("from '../game/systems/rimworldMoodMental'"),
      'TileContextCard.tsx imports purely from rimworldMedicalQuality & rimworldMoodMental with 0 liveRuntimeBridge imports'
    );
    check(
      !profileSrc.includes(forbiddenRng) && !tileSrc.includes(forbiddenRng) && !selfSrc.includes(forbiddenRng),
      '0 non-deterministic RNG calls in CharacterProfileModal.tsx, TileContextCard.tsx & wave62UiMedMoodQual.test.ts'
    );

    // Audit Wave 62 JSX card slices for mobile responsiveness & >=44px + disabled:text-slate-400
    const profileCardStart = profileSrc.indexOf('data-testid="wave62-med-mood-card"');
    const profileCardEnd = profileSrc.indexOf('return (', profileCardStart);
    check(profileCardStart > 0 && profileCardEnd > profileCardStart, 'Located wave62-med-mood-card JSX cleanly');
    const profileCardSlice = profileSrc.slice(profileCardStart, profileCardEnd);
    check(
      profileCardSlice.includes('flex-col sm:flex-row') &&
        profileCardSlice.includes('min-w-0') &&
        profileCardSlice.includes('break-words') &&
        profileCardSlice.includes('disabled:text-slate-400'),
      'wave62-med-mood-card enforces flex-col sm:flex-row, min-w-0, break-words & disabled:text-slate-400'
    );
    const profileWave62Buttons = extractJsxButtonOpenTags(profileCardSlice);
    check(profileWave62Buttons.length >= 2, `Audited Wave 62 buttons in CharacterProfileModal (${profileWave62Buttons.length})`);
    for (let i = 0; i < profileWave62Buttons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(profileWave62Buttons[i]) &&
          profileWave62Buttons[i].includes('disabled:text-slate-400'),
        `wave62-med-mood-card button #${i + 1} enforces >= 44px tap target and disabled:text-slate-400`
      );
    }

    const tileCardStart = tileSrc.indexOf('data-testid="wave62-room-quality-card"');
    const tileCardEnd = tileSrc.indexOf('if (!vm)', tileCardStart);
    check(tileCardStart > 0 && tileCardEnd > tileCardStart, 'Located wave62-room-quality-card JSX cleanly');
    const tileCardSlice = tileSrc.slice(tileCardStart, tileCardEnd);
    check(
      tileCardSlice.includes('flex-col sm:flex-row') &&
        tileCardSlice.includes('min-w-0') &&
        tileCardSlice.includes('break-words') &&
        tileCardSlice.includes('disabled:text-slate-400'),
      'wave62-room-quality-card enforces flex-col sm:flex-row, min-w-0, break-words & disabled:text-slate-400'
    );
    const tileWave62Buttons = extractJsxButtonOpenTags(tileCardSlice);
    check(tileWave62Buttons.length >= 1, `Audited Wave 62 buttons in TileContextCard (${tileWave62Buttons.length})`);
    for (let i = 0; i < tileWave62Buttons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(tileWave62Buttons[i]) &&
          tileWave62Buttons[i].includes('disabled:text-slate-400'),
        `wave62-room-quality-card button #${i + 1} enforces >= 44px tap target and disabled:text-slate-400`
      );
    }

    // Full-file 100% English audit (comments stripped)
    const cleanProfile = profileSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const cleanTile = tileSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(cleanProfile), 'CharacterProfileModal.tsx remains 100% English');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(cleanTile), 'TileContextCard.tsx remains 100% English');
  }

  // =========================================================================
  // 8. All 6 High-Mood Inspirations, All 7 Joy Kinds & 4 Persistence Formats
  // =========================================================================
  {
    const base = makeWave62TestColony(620270, 20);
    const heroId = base.pawns[0].id;
    const heroName = base.pawns[0].name;

    for (const inspId of INSPIRATION_IDS) {
      const mood = createRimworldMoodMentalState({
        seed: 620271,
        day: 20,
        colonists: [{ id: heroId, name: heroName, joyLevel: 85 }],
      });
      mood.colonists[0].inspiration = {
        id: inspId,
        label: INSPIRATION_CATALOG[inspId].label,
        remainingDays: 3.0,
        grantedDay: 20,
      };
      base.livingExpansion = { rimworldMoodMental: mood }; // Direct object format
      const vm = buildWave62ColonistMedMoodViewModel(base, heroId);
      check(
        vm.mental.inspiration !== null &&
          vm.mental.inspiration.id === inspId &&
          vm.mental.inspiration.label === INSPIRATION_CATALOG[inspId].label &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(vm.mental.inspiration.bonusBadge) &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(vm.mental.inspiration.description),
        `Inspiration ${INSPIRATION_CATALOG[inspId].label} renders cleanly as "${vm.mental.inspiration?.bonusBadge}"`
      );
    }

    // All 7 Joy Kinds render with exact plain-English catalog labels & bounded multipliers
    const joyBase = makeWave62TestColony(620272, 18);
    const joyHero = joyBase.pawns[0];
    let joyMood = createRimworldMoodMentalState({
      seed: 620273,
      day: 18,
      colonists: [{ id: joyHero.id, name: joyHero.name, joyLevel: 60 }],
    });
    joyMood = recordColonistJoyActivity(joyMood, {
      colonistId: joyHero.id,
      colonistName: joyHero.name,
      joyKind: 'tavern_brew',
      durationHours: 2.0,
    }).state;
    // Test compact JSON string format for rimworldMoodMental
    joyBase.livingExpansion = {
      rimworldMoodMental: serializeMoodMentalForSave(joyMood),
    };
    const joyVm = buildWave62ColonistMedMoodViewModel(joyBase, joyHero.id);
    for (const jk of JOY_KINDS) {
      const row = joyVm.mental.joyKinds.find((r) => r.id === jk)!;
      check(
        Boolean(row) &&
          row.label === JOY_KIND_CATALOG[jk].label &&
          row.multiplier >= 0.15 &&
          row.multiplier <= 1.0 &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(row.label),
        `Joy Kind "${row?.label}" reports ${row?.freshness} (${row?.tolerancePct}% · ${row?.multiplierLabel})`
      );
    }

    // Parity across all 4 storage shapes: direct object, compact JSON object, compact JSON string, { v, d, p } wrapper
    const fmtMed = createRimworldMedicalQualityState(6101, 16, 'Suncrest Haven');
    triggerDiseaseOutbreak(fmtMed, {
      colonistId: heroId,
      colonistName: heroName,
      diseaseId: 'malaria',
      day: 16,
      initialSeverity: 0.51,
      initialImmunity: 0.44,
    });
    const medJson = serializeMedicalQualityForSave(fmtMed);
    const shapes: Array<[string, unknown]> = [
      ['direct object', fmtMed],
      ['compact JSON object', JSON.parse(medJson)],
      ['compact JSON string', medJson],
      ['{v,d,p} wrapper', { v: 1, d: 16, p: JSON.parse(medJson) }],
    ];
    for (const [shapeLabel, payload] of shapes) {
      const st = makeWave62TestColony(620274, 16);
      st.livingExpansion = { rimworldMedQual: payload };
      const before = JSON.stringify(st);
      const vm = buildWave62ColonistMedMoodViewModel(st, heroId);
      check(
        vm.hasLiveMedQualState === true &&
          vm.clinic.activeDiseases.length === 1 &&
          vm.clinic.activeDiseases[0].diseaseId === 'malaria' &&
          vm.clinic.activeDiseases[0].severityPct === 51 &&
          vm.clinic.activeDiseases[0].immunityPct === 44 &&
          JSON.stringify(st) === before,
        `rimworldMedQual ${shapeLabel} decodes Malaria (51% vs 44%) with strictly 0 mutation`
      );
    }
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 62 Track 2 Mobile Medical/Bionics/Mood/Inspiration & 1-Tap Room Impressiveness/Engraving UI verified (${assertions} assertions): pure zero-mutation buildWave62ColonistMedMoodViewModel & buildWave62TileRoomQualityViewModel, react-dom/server.browser SSR across calm/diseased/bionic/inspired/break/catharsis/filthy-room/masterwork-room/sparse-legacy states, atomic paid disease tending & 6 bionic surgery actions, >=44px tap targets, flex-col sm:flex-row, disabled:text-slate-400, 0 raw snake_case, 100% English, 0 runtime bridge imports & 0 unseeded RNG.`,
  };
}

export const runAllTests = runWave62UiMedMoodQualTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /wave62UiMedMoodQual(?:\.test)?\.(?:ts|mjs|js)$/.test(path.resolve(process.argv[1]))
) {
  const res = runWave62UiMedMoodQualTests();
  console.log(`PASS wave62UiMedMoodQual (${res.assertions} assertions): ${res.summary}`);
}
