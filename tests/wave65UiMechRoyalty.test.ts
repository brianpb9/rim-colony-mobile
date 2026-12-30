import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  WorldModal,
  WAVE65_ASSAULT_SILVER_COST,
  WAVE65_ASSAULT_STEEL_COST,
  WAVE65_CLUSTER_STRUCTURE_LABELS,
  WAVE65_MECH_MAX_PERSIST_BYTES,
  buildWave65MechClusterViewModel,
  executeWave65DisassembleWreckage,
  executeWave65EmpStrike,
  executeWave65SquadAssault,
} from '../src/components/WorldModal';
import {
  CharacterProfileModal,
  WAVE65_DEFAULT_TRIBUTE_SILVER,
  WAVE65_ROYALTY_MAX_PERSIST_BYTES,
  buildWave65RoyaltyPsycastViewModel,
  executeWave65CallImperialPermit,
  executeWave65CastPsycast,
  executeWave65HoldBestowingCeremony,
  executeWave65MeditateForPsyfocus,
  executeWave65PayHonorTribute,
} from '../src/components/CharacterProfileModal';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  CLUSTER_BUILDING_TYPES,
  MECHANOID_UNIT_CATALOG,
  MECHANOID_UNIT_TYPES,
  createMechanoidClustersState,
  deserializeMechanoidClustersFromSave,
  fireEmpStrikeOnCluster,
  serializeMechanoidClustersForSave,
  spawnMechanoidCluster,
  type MechanoidClustersState,
} from '../src/game/systems/rimworldMechanoidClusters';
import {
  IMPERIAL_PERMIT_CATALOG,
  IMPERIAL_PERMIT_COOLDOWN_DAYS,
  IMPERIAL_PERMIT_IDS,
  PSYCAST_CATALOG,
  PSYCAST_IDS,
  awardImperialHonor,
  conductBestowingCeremony,
  createRimworldRoyaltyPsycastsState,
  deserializeRoyaltyPsycastsFromSave,
  registerRoyaltyColonist,
  serializeRoyaltyPsycastsForSave,
  updateNobleCourtExpectations,
  type RimworldRoyaltyPsycastsState,
} from '../src/game/systems/rimworldRoyaltyPsycasts';
import type { GameState } from '../src/game/types';

export interface Wave65UiMechRoyaltyTestReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

type Wave65TestState = GameState & {
  livingExpansion?: {
    mechClusters?: unknown;
    royaltyPsycasts?: unknown;
    [key: string]: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|kapal|bintang|tutup|suasana|alasan|kelaparan|warga|bahaya|tidur|makan|muat|bantuan|perintah|kampung)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:auto_mortar|high_shield|low_shield|psychic_suppressor|defoliator_ship|toxic_spewer|centipede_blaster|emp_shell|emp_launcher|emp_grenade|direct_gunfire|mortar_barrage|melee_breach|combined_arms|proximity_activator|countdown_activator|proximity_breach|countdown_expired|combat_provocation|emp_provocation|prestige_armor|anima_tree|skip_teleport|berserk_pulse|imperial_food_drop|call_janissary_squad|orbital_salvo|tribute_silver|tribute_gold|tribute_relic|imperial_quest|royal_decree|raw_food)\b/;

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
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

function makeWave65TestColony(seed = 650201, day = 18): Wave65TestState {
  const s = runWithClock({ rng: seed, sequence: 6502, remainder: 0 }, () =>
    createInitialGameState(
      'Ironhold Bastion',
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
  ) as Wave65TestState;

  s.day = day;
  s.hour = 11;
  s.gameTime = day * SECONDS_PER_DAY;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: (day + 3) * SECONDS_PER_DAY };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');

  const ids = [
    'col-6502-elena-vance-0001',
    'col-6502-marcus-hale-0002',
    'col-6502-sera-lin-0000003',
    'col-6502-toby-reed-000004',
  ];
  const names = ['Elena Vance', 'Marcus Hale', 'Sera Lin', 'Toby Reed'];
  while (s.pawns.length < 4 && s.pawns.length > 0) {
    const base = s.pawns[0];
    s.pawns.push({
      ...base,
      id: ids[s.pawns.length] ?? `col-6502-extra-${s.pawns.length + 1}`,
      name: names[s.pawns.length] ?? `Settler ${s.pawns.length + 1}`,
      skills: { ...base.skills },
      roles: { ...base.roles },
      thoughts: [],
      memories: [],
    });
  }

  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.id = ids[i] ?? `col-6502-pawn-${i + 1}`;
    p.name = names[i] ?? p.name;
    p.dead = false;
    p.downed = false;
    p.isYouth = false;
    p.awayOnExpeditionId = undefined;
    p.hp = p.maxHp || 100;
    p.mood = 76;
    p.joy = 74;
    p.age = 28 + i * 3;
    p.skills.shooting = 12;
    p.skills.melee = 10;
    p.skills.construction = 11;
    p.skills.intellectual = 11;
    p.skills.medical = 10;
    p.weapon = 'rifle';
    p.hasArmor = true;
  }

  Object.assign(s.resources, {
    wood: 450,
    stone: 350,
    steel: 400,
    raw_food: 140,
    meal: 120,
    medicine: 24,
    silver: 6000,
    component: 24,
    chemfuel: 90,
  });

  // Ensure a machining table exists for realistic salvage tests
  if (s.tiles?.[8]?.[8]) {
    s.tiles[8][8].structure = { type: 'machining_table', hp: 140, maxHp: 140 };
  }

  return s;
}

function seedFullMechClusterState(
  status: 'dormant' | 'awakened' = 'dormant',
  day = 18
): MechanoidClustersState {
  let mech = createMechanoidClustersState({
    seed: 6501,
    day,
    stockpile: {
      empShells: 2,
      mortarShells: 4,
      components: 12,
      silver: 1200,
      steel: 250,
      plasteel: 20,
      subcores: 0,
    },
  });
  mech = spawnMechanoidCluster(mech, {
    id: 'mc-alpha-6501-rimworld-001',
    name: 'Obsidian Hive Drop',
    status,
    hasProximityActivator: true,
    proximityRadiusTiles: 9,
    hasCountdownActivator: true,
    countdownDaysRemaining: 4,
    distanceFromColonyTiles: 22,
    buildings: [
      'auto_mortar',
      'high_shield',
      'low_shield',
      'psychic_suppressor',
      'defoliator_ship',
      'toxic_spewer',
    ],
    units: ['pikeman', 'scyther', 'lancer', 'centipede_blaster'],
  }).state;

  // Add 2 pending wreckages from an earlier skirmish for salvage UI coverage
  mech.wreckages.push(
    {
      id: 'wrk-centipede-001',
      unitType: 'centipede_blaster',
      clusterId: 'mc-alpha-6501-rimworld-001',
      defeatedDay: day - 1,
      integrityPct: 86,
      disassembled: false,
    },
    {
      id: 'wrk-scyther-002',
      unitType: 'scyther',
      clusterId: 'mc-alpha-6501-rimworld-001',
      defeatedDay: day - 1,
      integrityPct: 92,
      disassembled: false,
    }
  );

  return mech;
}

function seedNobleRoyaltyState(
  pawnId: string,
  pawnName: string,
  opts: {
    targetRank?: 'yeoman' | 'acolyte' | 'knight' | 'praetor' | 'baron' | 'count';
    satisfiedCourt?: boolean;
    psyfocus?: number;
    neuralHeat?: number;
    psychicComaDays?: number;
    day?: number;
  } = {}
): RimworldRoyaltyPsycastsState {
  const day = opts.day ?? 18;
  const targetRank = opts.targetRank ?? 'count';
  const satisfied = opts.satisfiedCourt ?? true;
  let state = createRimworldRoyaltyPsycastsState({ seed: 6502, day });

  state = registerRoyaltyColonist(state, {
    id: pawnId,
    name: pawnName,
    meditationFocus: 'throne',
    psyfocus: opts.psyfocus ?? 80,
    neuralHeat: opts.neuralHeat ?? 12,
    psychicSensitivity: 1.0,
    courtRooms: satisfied
      ? {
          hasThrone: true,
          throneRoomImpressiveness: 94,
          throneRoomAreaTiles: 80,
          hasRoyalBed: true,
          bedroomImpressiveness: 92,
          bedroomAreaTiles: 42,
        }
      : {
          hasThrone: false,
          throneRoomImpressiveness: 20,
          throneRoomAreaTiles: 10,
          hasRoyalBed: false,
          bedroomImpressiveness: 20,
          bedroomAreaTiles: 10,
        },
    wearingCrown: satisfied,
    wearingPrestigeArmor: satisfied,
  }).state;

  const rankSteps: Array<'yeoman' | 'acolyte' | 'knight' | 'praetor' | 'baron' | 'count'> = [
    'yeoman',
    'acolyte',
    'knight',
    'praetor',
    'baron',
    'count',
  ];
  const targetIdx = rankSteps.indexOf(targetRank);
  // Award enough paid tribute honor to ascend through targetRank + keep 10 extra Honor
  state = awardImperialHonor(state, {
    colonistId: pawnId,
    colonistName: pawnName,
    source: 'tribute_silver',
    amount: 250 * 80,
    tributeCollectorPresent: true,
  }).state;

  for (let i = 0; i <= targetIdx; i += 1) {
    state = conductBestowingCeremony(state, {
      colonistId: pawnId,
      bestowerPresent: true,
    }).state;
  }

  state = updateNobleCourtExpectations(state, {
    colonistId: pawnId,
    hasThrone: satisfied,
    throneRoomImpressiveness: satisfied ? 94 : 20,
    throneRoomAreaTiles: satisfied ? 80 : 10,
    hasRoyalBed: satisfied,
    bedroomImpressiveness: satisfied ? 92 : 20,
    bedroomAreaTiles: satisfied ? 42 : 10,
    wearingCrown: satisfied,
    wearingPrestigeArmor: satisfied,
  }).state;

  const rec = state.colonists.find((c) => c.id === pawnId)!;
  rec.psyfocus = opts.psyfocus ?? 80;
  rec.neuralHeat = opts.neuralHeat ?? 12;
  rec.psychicComaDays = opts.psychicComaDays ?? 0;
  rec.psychicHeatstrokeActive = (opts.psychicComaDays ?? 0) > 0;
  return state;
}

export function runWave65UiMechRoyaltyTests(): Wave65UiMechRoyaltyTestReport {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) {
      throw new Error(`Wave65UiMechRoyaltyTest FAILED: ${msg}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. Sparse / Legacy / Calm States & Zero-Mutation SSR Verification
  // =========================================================================
  {
    const sparse = makeWave65TestColony(650210, 1);
    delete sparse.livingExpansion;
    const hero = sparse.pawns[0];

    const snapBefore = JSON.stringify(sparse);
    const mechVm = buildWave65MechClusterViewModel(sparse);
    const royaltyVm = buildWave65RoyaltyPsycastViewModel(sparse, hero.id);

    check(JSON.stringify(sparse) === snapBefore, 'Sparse ViewModel builds cause ZERO state mutation');
    check(
      mechVm.persistedPresent === false &&
        mechVm.hasActiveCluster === false &&
        mechVm.activeCluster === null &&
        mechVm.pendingWreckageCount === 0,
      'Sparse/legacy state yields calm sector-clear Mechanoid Cluster ViewModel'
    );
    check(
      mechVm.structureRadar.length === 6 &&
        CLUSTER_BUILDING_TYPES.every((t) =>
          mechVm.structureRadar.some(
            (r) => r.type === t && r.label === WAVE65_CLUSTER_STRUCTURE_LABELS[t] && r.status === 'clear'
          )
        ),
      'Calm Mechanoid Cluster radar exposes all 6 plain-English cluster structure classes cleanly'
    );
    check(
      !mechVm.empStrike.canExecute &&
        !mechVm.squadAssault.canExecute &&
        !mechVm.salvageWreckage.canExecute,
      'All 3 Mechanoid strike/salvage actions disable cleanly when sector is clear'
    );

    check(
      royaltyVm.persistedPresent === false &&
        royaltyVm.isTracked === false &&
        royaltyVm.title === 'none' &&
        royaltyVm.titleLabel === 'Untracked' &&
        royaltyVm.nextTitleLabel === 'Yeoman' &&
        royaltyVm.honor === 0 &&
        royaltyVm.psylinkLevel === 0 &&
        royaltyVm.psycasts.length === 8 &&
        royaltyVm.unlockedPsycastCount === 0 &&
        royaltyVm.permits.length === 3 &&
        royaltyVm.unlockedPermitCount === 0,
      'Sparse/legacy state yields clean Untracked Royalty & Psycasts ViewModel (8 psycasts, 3 permits)'
    );
    check(
      royaltyVm.payHonorTribute.canExecute === true &&
        royaltyVm.bestowingCeremony.canExecute === false &&
        royaltyVm.meditatePsyfocus.canExecute === false,
      'Untracked colonist with sufficient Silver can Pay Honor Tribute, while Bestowing & Meditation remain gated'
    );

    // Malformed payloads fail gracefully without throwing or mutating
    const malformed = makeWave65TestColony(650211, 5);
    malformed.livingExpansion = {
      mechClusters: '{not-valid-json',
      royaltyPsycasts: 'corrupted-wire',
    };
    const malSnap = JSON.stringify(malformed);
    const malMech = buildWave65MechClusterViewModel(malformed);
    const malRoy = buildWave65RoyaltyPsycastViewModel(malformed, malformed.pawns[0].id);
    check(
      JSON.stringify(malformed) === malSnap &&
        malMech.persistedPresent === false &&
        malRoy.persistedPresent === false,
      'Malformed wire payloads fall back cleanly with ZERO mutation'
    );

    // SSR calm WorldModal & Untracked CharacterProfileModal (overview + mind)
    const worldCalmHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: sparse,
        initialTab: 'atlas',
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const profileOverviewHtml = renderToStaticMarkup(
      React.createElement(CharacterProfileModal, {
        state: sparse,
        pawnId: hero.id,
        initialTab: 'overview',
        onSelectPawn: () => {},
        onLocate: () => {},
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const profileMindHtml = renderToStaticMarkup(
      React.createElement(CharacterProfileModal, {
        state: sparse,
        pawnId: hero.id,
        initialTab: 'mind',
        onSelectPawn: () => {},
        onLocate: () => {},
        onClose: () => {},
        onMutate: () => {},
      })
    );
    check(JSON.stringify(sparse) === snapBefore, 'Calm SSR of WorldModal & CharacterProfileModal causes ZERO state mutation');

    const worldCalmText = stripTags(worldCalmHtml);
    const profileOverviewText = stripTags(profileOverviewHtml);
    const profileMindText = stripTags(profileMindHtml);

    check(
      worldCalmHtml.includes('data-testid="wave65-mech-cluster-panel"') &&
        worldCalmHtml.includes('data-testid="wave65-sector-clear-strip"') &&
        worldCalmText.includes('Mechanoid Cluster Tactical Radar') &&
        worldCalmText.includes('Sector Clear') &&
        worldCalmText.includes('Auto-Mortar') &&
        worldCalmText.includes('High Bullet Shield') &&
        worldCalmText.includes('Low Bullet Shield') &&
        worldCalmText.includes('Psychic Suppressor') &&
        worldCalmText.includes('Defoliator Ship') &&
        worldCalmText.includes('Toxic Spewer'),
      'Calm WorldModal SSR renders Mechanoid Cluster Tactical Radar with Sector Clear and all 6 structure classes'
    );
    check(
      profileOverviewHtml.includes('data-testid="wave65-royalty-psycasts-card"') &&
        profileMindHtml.includes('data-testid="wave65-mind-royalty-psycasts-card"') &&
        profileOverviewText.includes('Untracked') &&
        profileOverviewText.includes('Pay Honor Tribute') &&
        profileOverviewText.includes('Hold Bestowing Ceremony') &&
        profileOverviewText.includes('Meditate for Psyfocus'),
      'Untracked CharacterProfileModal SSR renders Royalty & Psycasts Deck on both overview and mind tabs'
    );
    check(
      !worldCalmText.includes('NaN') &&
        !profileOverviewText.includes('NaN') &&
        !profileMindText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(worldCalmText) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(profileOverviewText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(worldCalmText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(profileOverviewText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(profileMindText),
      'Calm SSR output has 0 NaN, 100% English, and 0 raw snake_case leaks'
    );
  }

  // =========================================================================
  // 2. All 5 Wire Format Parity Tests (mechClusters & royaltyPsycasts)
  // =========================================================================
  {
    const baseMech = seedFullMechClusterState('awakened', 20);
    const mechJson = serializeMechanoidClustersForSave(baseMech);
    const mechCompactObj = JSON.parse(mechJson) as Record<string, unknown>;
    const mechFormats: Array<[string, unknown]> = [
      ['compact object', { ...mechCompactObj, ld: 20, lc: 14 }],
      ['{p} string wrapper', { v: 1, d: 20, ld: 20, p: mechJson }],
      ['{p} object wrapper', { v: 1, d: 20, p: mechCompactObj }],
      ['JSON string', mechJson],
      ['full state object', baseMech],
    ];
    for (const [label, payload] of mechFormats) {
      const st = makeWave65TestColony(650220, 20);
      st.livingExpansion = { mechClusters: payload };
      const before = JSON.stringify(st);
      const vm = buildWave65MechClusterViewModel(st);
      check(
        vm.persistedPresent === true &&
          vm.hasAwakenedCluster === true &&
          vm.activeCluster?.id === 'mc-alpha-6501-rimworld-001' &&
          vm.activeCluster.buildings.length === 6 &&
          vm.activeCluster.units.length === 4 &&
          vm.pendingWreckageCount === 2 &&
          JSON.stringify(st) === before,
        `mechClusters wire format (${label}) decodes 6 buildings, 4 mechs & 2 wreckages with ZERO mutation`
      );
    }

    const sampleColony = makeWave65TestColony(650221, 20);
    const heroId = sampleColony.pawns[0].id;
    const baseRoyalty = seedNobleRoyaltyState(heroId, sampleColony.pawns[0].name, {
      targetRank: 'praetor',
      satisfiedCourt: true,
      psyfocus: 65,
      neuralHeat: 24,
      day: 20,
    });
    const royJson = serializeRoyaltyPsycastsForSave(baseRoyalty);
    const royCompactObj = JSON.parse(royJson) as Record<string, unknown>;
    const royFormats: Array<[string, unknown]> = [
      ['compact object', { ...royCompactObj, ld: 20 }],
      ['{p} string wrapper', { v: 1, d: 20, ld: 20, p: royJson }],
      ['{p} object wrapper', { v: 1, d: 20, p: royCompactObj }],
      ['JSON string', royJson],
      ['full state object', baseRoyalty],
    ];
    for (const [label, payload] of royFormats) {
      const st = makeWave65TestColony(650222, 20);
      st.livingExpansion = { royaltyPsycasts: payload };
      const before = JSON.stringify(st);
      const vm = buildWave65RoyaltyPsycastViewModel(st, heroId);
      check(
        vm.persistedPresent === true &&
          vm.isTracked === true &&
          vm.title === 'praetor' &&
          vm.titleLabel === 'Praetor' &&
          vm.psylinkLevel === 4 &&
          vm.psyfocusPct === 65 &&
          vm.neuralHeat === 24 &&
          vm.unlockedPsycastCount === 6 &&
          vm.unlockedPermitCount === 2 &&
          JSON.stringify(st) === before,
        `royaltyPsycasts wire format (${label}) decodes Praetor (Lv 4, 6 psycasts, 2 permits) with ZERO mutation`
      );
    }
  }

  // =========================================================================
  // 3. Dormant & Awakened Mechanoid Cluster SSR Verification (WorldModal)
  // =========================================================================
  {
    const dormantState = makeWave65TestColony(650230, 18);
    dormantState.livingExpansion = {
      mechClusters: JSON.parse(serializeMechanoidClustersForSave(seedFullMechClusterState('dormant', 18))),
    };
    const dormantSnap = JSON.stringify(dormantState);
    const dormantHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: dormantState,
        initialTab: 'atlas',
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const dormantText = stripTags(dormantHtml);
    check(JSON.stringify(dormantState) === dormantSnap, 'Dormant cluster WorldModal SSR performs ZERO mutation');
    check(
      dormantHtml.includes('data-testid="wave65-cluster-status-badge"') &&
        dormantHtml.includes('data-testid="wave65-activator-warning"') &&
        dormantText.includes('Dormant') &&
        dormantText.includes('Proximity Activator') &&
        dormantText.includes('Countdown Activator') &&
        dormantText.includes('Obsidian Hive Drop'),
      'Dormant WorldModal SSR displays Dormant badge, Proximity Activator & Countdown Activator warnings'
    );
    check(
      !FORBIDDEN_RAW_SNAKE_IDS.test(dormantText) && !FORBIDDEN_NON_ENGLISH_UI.test(dormantText),
      'Dormant WorldModal SSR is 100% plain English with 0 raw snake_case'
    );

    // Awakened cluster with EMP-disabled shield + EMP-stunned & EMP-adapted mechs
    let awakenedMech = seedFullMechClusterState('awakened', 18);
    awakenedMech = fireEmpStrikeOnCluster(awakenedMech, {
      clusterId: 'mc-alpha-6501-rimworld-001',
      deliveryMode: 'emp_shell',
      shooterName: 'Elena Vance',
    }).state;
    const awakenedState = makeWave65TestColony(650231, 18);
    awakenedState.livingExpansion = {
      mechClusters: JSON.parse(serializeMechanoidClustersForSave(awakenedMech)),
    };
    const awakenedHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: awakenedState,
        initialTab: 'atlas',
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const awakenedText = stripTags(awakenedHtml);
    check(
      awakenedText.includes('Awakened') &&
        awakenedText.includes('EMP Disabled') &&
        awakenedText.includes('EMP Stunned') &&
        awakenedText.includes('Fire EMP Strike') &&
        awakenedText.includes('Launch Squad Assault') &&
        awakenedText.includes('Disassemble Mech Wreckage') &&
        awakenedText.includes('2 Wreckage'),
      'Awakened WorldModal SSR renders Awakened status, EMP-disabled shields, EMP-stunned units, wreckage count & 3 action buttons'
    );
    for (const bType of CLUSTER_BUILDING_TYPES) {
      check(
        awakenedHtml.includes(`data-testid="wave65-structure-${bType.replace(/_/g, '-')}"`) &&
          awakenedText.includes(WAVE65_CLUSTER_STRUCTURE_LABELS[bType]),
        `Awakened WorldModal SSR renders cluster structure "${WAVE65_CLUSTER_STRUCTURE_LABELS[bType]}"`
      );
    }
    for (const uType of MECHANOID_UNIT_TYPES) {
      check(
        awakenedHtml.includes(`data-testid="wave65-mech-unit-${uType.replace(/_/g, '-')}"`) &&
          awakenedText.includes(MECHANOID_UNIT_CATALOG[uType].label),
        `Awakened WorldModal SSR renders mechanoid unit "${MECHANOID_UNIT_CATALOG[uType].label}"`
      );
    }
    check(
      !awakenedText.includes('NaN') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(awakenedText) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(awakenedText),
      'Awakened WorldModal SSR has 0 NaN, 0 raw snake_case & 100% English'
    );
  }

  // =========================================================================
  // 4. Atomic Paid Mechanoid Actions, Shortfall Guards & <= 850 B Persistence
  // =========================================================================
  {
    // 4a. EMP Strike shortfall guard (0 components -> ZERO mutation)
    const poorEmpState = makeWave65TestColony(650240, 18);
    poorEmpState.livingExpansion = {
      mechClusters: {
        ...(JSON.parse(serializeMechanoidClustersForSave(seedFullMechClusterState('dormant', 18))) as Record<string, unknown>),
        ld: 18,
        lc: 14,
      },
    };
    poorEmpState.resources.component = 0;
    const poorEmpSnap = JSON.stringify(poorEmpState);
    const poorEmpRes = executeWave65EmpStrike(poorEmpState);
    check(
      !poorEmpRes.ok &&
        poorEmpRes.code === 'insufficient_resources' &&
        JSON.stringify(poorEmpState) === poorEmpSnap,
      'executeWave65EmpStrike rejects on Component shortfall with ZERO state mutation'
    );

    // 4b. EMP Strike silver shortfall guard -> ZERO mutation
    poorEmpState.resources.component = 10;
    poorEmpState.resources.silver = 10;
    const poorSilverSnap = JSON.stringify(poorEmpState);
    const poorSilverRes = executeWave65EmpStrike(poorEmpState);
    check(
      !poorSilverRes.ok &&
        poorSilverRes.code === 'insufficient_resources' &&
        JSON.stringify(poorEmpState) === poorSilverSnap,
      'executeWave65EmpStrike rejects on Silver shortfall with ZERO state mutation'
    );

    // 4c. Real Paid EMP Strike (pops High & Low Shields, pauses Auto-Mortar, stuns mechs, persists <= 850 B)
    const mechState = makeWave65TestColony(650241, 18);
    mechState.livingExpansion = {
      mechClusters: {
        ...(JSON.parse(serializeMechanoidClustersForSave(seedFullMechClusterState('dormant', 18))) as Record<string, unknown>),
        ld: 18,
        lc: 14,
      },
    };
    const compBefore = mechState.resources.component;
    const silverBefore = mechState.resources.silver;
    const empRes = executeWave65EmpStrike(mechState);
    check(
      empRes.ok &&
        empRes.highShieldsPopped >= 1 &&
        empRes.lowShieldsPopped >= 1 &&
        empRes.autoMortarsPaused >= 1 &&
        empRes.stunnedCount >= 1 &&
        empRes.componentsSpent > 0 &&
        empRes.silverSpent > 0 &&
        mechState.resources.component === compBefore - empRes.componentsSpent &&
        mechState.resources.silver === silverBefore - empRes.silverSpent &&
        empRes.persistedBytes > 0 &&
        empRes.persistedBytes <= WAVE65_MECH_MAX_PERSIST_BYTES,
      `executeWave65EmpStrike deducts real Components (${empRes.componentsSpent}) & Silver (${empRes.silverSpent}), pops shields, pauses Auto-Mortar, stuns mechs & persists <= 850 B (${empRes.persistedBytes} B)`
    );
    const persistedEmp = mechState.livingExpansion.mechClusters as Record<string, unknown>;
    check(
      persistedEmp.ld === 18 &&
        persistedEmp.lc === 14 &&
        utf8Bytes(JSON.stringify(persistedEmp)) <= WAVE65_MECH_MAX_PERSIST_BYTES,
      'EMP Strike compact persistence preserves bridge metadata (ld/lc) and stays strictly <= 850 B'
    );

    // 4d. Second immediate EMP Strike respects EMP Adaptation anti-cheese
    const empRes2 = executeWave65EmpStrike(mechState);
    check(
      empRes2.ok &&
        empRes2.adaptedResistedCount >= 1 &&
        empRes2.persistedBytes <= WAVE65_MECH_MAX_PERSIST_BYTES,
      `Follow-up EMP Strike honors EMP Adaptation anti-cheese (${empRes2.adaptedResistedCount} resisted) & persists <= 850 B (${empRes2.persistedBytes} B)`
    );

    // 4e. Squad Assault shortfall guards (low Steel / low Silver / 0 colonists -> ZERO mutation)
    const poorAssault = makeWave65TestColony(650242, 18);
    poorAssault.livingExpansion = {
      mechClusters: JSON.parse(serializeMechanoidClustersForSave(seedFullMechClusterState('awakened', 18))),
    };
    poorAssault.resources.steel = WAVE65_ASSAULT_STEEL_COST - 1;
    const poorSteelSnap = JSON.stringify(poorAssault);
    const steelFail = executeWave65SquadAssault(poorAssault);
    check(
      !steelFail.ok &&
        steelFail.code === 'insufficient_resources' &&
        JSON.stringify(poorAssault) === poorSteelSnap,
      'executeWave65SquadAssault rejects on Steel shortfall with ZERO mutation'
    );
    poorAssault.resources.steel = 100;
    poorAssault.pawns.forEach((p) => {
      p.downed = true;
    });
    const noSquadSnap = JSON.stringify(poorAssault);
    const noSquadFail = executeWave65SquadAssault(poorAssault);
    check(
      !noSquadFail.ok &&
        noSquadFail.code === 'insufficient_colonists' &&
        JSON.stringify(poorAssault) === noSquadSnap,
      'executeWave65SquadAssault rejects when no healthy camp adults exist (ZERO mutation)'
    );

    // 4f. Real Paid Squad Assault (deducts Steel & Silver, preserves 32-char IDs, persists <= 850 B)
    const steelBeforeAssault = mechState.resources.steel;
    const silverBeforeAssault = mechState.resources.silver;
    const assaultRes = executeWave65SquadAssault(mechState);
    check(
      assaultRes.ok &&
        assaultRes.steelSpent === WAVE65_ASSAULT_STEEL_COST &&
        assaultRes.silverSpent === WAVE65_ASSAULT_SILVER_COST &&
        mechState.resources.steel === steelBeforeAssault - WAVE65_ASSAULT_STEEL_COST &&
        mechState.resources.silver === silverBeforeAssault - WAVE65_ASSAULT_SILVER_COST &&
        assaultRes.persistedBytes > 0 &&
        assaultRes.persistedBytes <= WAVE65_MECH_MAX_PERSIST_BYTES,
      `executeWave65SquadAssault deducts ${WAVE65_ASSAULT_STEEL_COST} Steel & ${WAVE65_ASSAULT_SILVER_COST} Silver and persists <= 850 B (${assaultRes.persistedBytes} B)`
    );
    const postAssaultReload = deserializeMechanoidClustersFromSave(mechState.livingExpansion.mechClusters);
    check(
      postAssaultReload.recentInjuries.every((inj) =>
        mechState.pawns.some((p) => p.id === inj.colonistId)
      ),
      'Squad assault preserves full 32-char colonist IDs across compact save/reload'
    );

    // 4g. Wreckage Disassembly shortfall guard -> ZERO mutation
    const salvageState = makeWave65TestColony(650243, 18);
    salvageState.livingExpansion = {
      mechClusters: JSON.parse(serializeMechanoidClustersForSave(seedFullMechClusterState('dormant', 18))),
    };
    salvageState.resources.silver = 5;
    const poorSalvageSnap = JSON.stringify(salvageState);
    const poorSalvageRes = executeWave65DisassembleWreckage(salvageState);
    check(
      !poorSalvageRes.ok &&
        poorSalvageRes.code === 'insufficient_silver' &&
        JSON.stringify(salvageState) === poorSalvageSnap,
      'executeWave65DisassembleWreckage rejects on Silver tooling shortfall with ZERO mutation'
    );

    // 4h. Real Paid Wreckage Disassembly (deducts tooling Silver, credits Steel & Components, zero arbitrage, <= 850 B)
    salvageState.resources.silver = 500;
    const steelBeforeSalv = salvageState.resources.steel;
    const compBeforeSalv = salvageState.resources.component;
    const salvRes = executeWave65DisassembleWreckage(salvageState, {
      wreckageId: 'wrk-centipede-001',
    });
    check(
      salvRes.ok &&
        salvRes.unitType === 'centipede_blaster' &&
        salvRes.toolingCostSilver === MECHANOID_UNIT_CATALOG.centipede_blaster.salvage.disassemblyToolingSilver &&
        salvRes.yield.steel > 0 &&
        salvRes.arbitrageValid === true &&
        salvageState.resources.silver === 500 - salvRes.toolingCostSilver &&
        salvageState.resources.steel === steelBeforeSalv + salvRes.yield.steel &&
        salvageState.resources.component === compBeforeSalv + salvRes.yield.components &&
        salvRes.persistedBytes > 0 &&
        salvRes.persistedBytes <= WAVE65_MECH_MAX_PERSIST_BYTES,
      `executeWave65DisassembleWreckage deducts ${salvRes.toolingCostSilver} Silver, credits +${salvRes.yield.steel} Steel / +${salvRes.yield.components} Comp (zero arbitrage) & persists <= 850 B (${salvRes.persistedBytes} B)`
    );

    // 4i. Stress compact persistence: 3 full clusters + 8 wreckages still compresses <= 850 B
    let stressMech = seedFullMechClusterState('awakened', 25);
    stressMech = spawnMechanoidCluster(stressMech, {
      id: 'mc-beta-6502-stress-00002',
      name: 'Secondary Crimson Drop Pod',
      status: 'dormant',
      buildings: ['auto_mortar', 'high_shield', 'toxic_spewer'],
      units: ['pikeman', 'lancer', 'scyther'],
    }).state;
    for (let i = 0; i < 6; i += 1) {
      stressMech.wreckages.push({
        id: `wrk-stress-long-id-000${i}`,
        unitType: MECHANOID_UNIT_TYPES[i % MECHANOID_UNIT_TYPES.length],
        clusterId: 'mc-alpha-6501-rimworld-001',
        defeatedDay: 24,
        integrityPct: 80,
        disassembled: i % 2 === 0,
      });
    }
    const stressState = makeWave65TestColony(650244, 25);
    stressState.livingExpansion = { mechClusters: stressMech };
    const stressEmp = executeWave65EmpStrike(stressState, { clusterId: 'mc-alpha-6501-rimworld-001' });
    check(
      stressEmp.ok &&
        stressEmp.persistedBytes <= WAVE65_MECH_MAX_PERSIST_BYTES &&
        utf8Bytes(JSON.stringify(stressState.livingExpansion.mechClusters)) <= WAVE65_MECH_MAX_PERSIST_BYTES,
      `Heavy multi-cluster stress payload persists strictly <= 850 B (${stressEmp.persistedBytes} B)`
    );
  }

  // =========================================================================
  // 5. Imperial Title, Throne Court, 8 Psycasts & 3 Permits SSR Verification
  // =========================================================================
  {
    // 5a. Satisfied Count (Royal Majesty +14, all 8 psycasts, all 3 permits)
    const nobleState = makeWave65TestColony(650250, 22);
    const noblePawn = nobleState.pawns[0];
    const countRoyalty = seedNobleRoyaltyState(noblePawn.id, noblePawn.name, {
      targetRank: 'count',
      satisfiedCourt: true,
      psyfocus: 84,
      neuralHeat: 18,
      day: 22,
    });
    nobleState.livingExpansion = {
      royaltyPsycasts: JSON.parse(serializeRoyaltyPsycastsForSave(countRoyalty)),
    };

    const nobleSnap = JSON.stringify(nobleState);
    const nobleVm = buildWave65RoyaltyPsycastViewModel(nobleState, noblePawn.id);
    check(
      nobleVm.title === 'count' &&
        nobleVm.titleLabel === 'Count' &&
        nobleVm.psylinkLevel === 6 &&
        nobleVm.court.statusLabel === 'Royal Majesty' &&
        nobleVm.court.totalRoyaltyMoodDelta === 14 &&
        nobleVm.unlockedPsycastCount === 8 &&
        nobleVm.unlockedPermitCount === 3 &&
        JSON.stringify(nobleState) === nobleSnap,
      'Count ViewModel reports Royal Majesty (+14), Psylink Lv 6, all 8 psycasts & all 3 permits with ZERO mutation'
    );

    const nobleHtml = renderToStaticMarkup(
      React.createElement(CharacterProfileModal, {
        state: nobleState,
        pawnId: noblePawn.id,
        initialTab: 'overview',
        onSelectPawn: () => {},
        onLocate: () => {},
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const nobleText = stripTags(nobleHtml);
    check(JSON.stringify(nobleState) === nobleSnap, 'Noble Count CharacterProfileModal SSR performs ZERO mutation');
    check(
      nobleHtml.includes('data-testid="wave65-royalty-psycasts-card"') &&
        nobleHtml.includes('data-testid="wave65-throne-court-section"') &&
        nobleHtml.includes('data-testid="wave65-psycasts-section"') &&
        nobleHtml.includes('data-testid="wave65-permits-section"') &&
        nobleText.includes('Count') &&
        nobleText.includes('Psylink Lv 6') &&
        nobleText.includes('+14 Royal Majesty') &&
        nobleText.includes('84%') &&
        nobleText.includes('45d Cooldown'),
      'Noble Count SSR renders Count title, Psylink Lv 6, +14 Royal Majesty, Psyfocus % & 45d permit cooldown readout'
    );

    for (const pid of PSYCAST_IDS) {
      check(
        nobleHtml.includes(`data-testid="wave65-psycast-btn-${pid.replace(/_/g, '-')}"`) &&
          nobleText.includes(PSYCAST_CATALOG[pid].label),
        `Noble Count SSR renders unlocked psycast button "${PSYCAST_CATALOG[pid].label}"`
      );
    }
    for (const pmid of IMPERIAL_PERMIT_IDS) {
      check(
        nobleHtml.includes(`data-testid="wave65-permit-btn-${pmid.replace(/_/g, '-')}"`) &&
          nobleText.includes(IMPERIAL_PERMIT_CATALOG[pmid].label),
        `Noble Count SSR renders unlocked permit button "${IMPERIAL_PERMIT_CATALOG[pmid].label}"`
      );
    }
    check(
      !nobleText.includes('NaN') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(nobleText) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(nobleText),
      'Noble Count SSR has 0 NaN, 0 raw snake_case & 100% English'
    );

    // 5b. Unmet Court Discontent + Psychic Coma Warning SSR
    const comaState = makeWave65TestColony(650251, 22);
    const comaPawn = comaState.pawns[1];
    const comaRoyalty = seedNobleRoyaltyState(comaPawn.id, comaPawn.name, {
      targetRank: 'praetor',
      satisfiedCourt: false,
      psyfocus: 40,
      neuralHeat: 96,
      psychicComaDays: 3,
      day: 22,
    });
    comaState.livingExpansion = {
      royaltyPsycasts: JSON.parse(serializeRoyaltyPsycastsForSave(comaRoyalty)),
    };
    const comaVm = buildWave65RoyaltyPsycastViewModel(comaState, comaPawn.id);
    check(
      comaVm.inPsychicComa === true &&
        comaVm.psychicComaDays === 3 &&
        comaVm.court.statusLabel === 'Psychic Coma' &&
        comaVm.court.throneRoomSatisfied === false &&
        comaVm.court.bedroomSatisfied === false &&
        comaVm.court.apparelSatisfied === false &&
        comaVm.court.totalRoyaltyMoodDelta < 0 &&
        comaVm.psycasts.every((p) => !p.canCast) &&
        comaVm.permits.every((pm) => !pm.canCall),
      'Psychic Coma & unmet Throne Court disables casting/permits and surfaces negative mood delta'
    );

    const comaHtml = renderToStaticMarkup(
      React.createElement(CharacterProfileModal, {
        state: comaState,
        pawnId: comaPawn.id,
        initialTab: 'overview',
        onSelectPawn: () => {},
        onLocate: () => {},
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const comaText = stripTags(comaHtml);
    check(
      comaHtml.includes('data-testid="wave65-psychic-coma-warning"') &&
        comaText.includes('Psychic Coma Active') &&
        comaText.includes('Unmet') &&
        comaText.includes('Imperial Crown') &&
        comaText.includes('Prestige Armor') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(comaText) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(comaText),
      'Psychic Coma & Discontent SSR renders Psychic Coma banner and unmet Throne/Bed/Apparel expectations in clean English'
    );
  }

  // =========================================================================
  // 6. Atomic Paid Royalty & Psycast Actions, Shortfall Guards, 32-Char IDs,
  //    Waterskip Fire Extinguish, Overload Coma & <= 850 B Persistence
  // =========================================================================
  {
    const progState = makeWave65TestColony(650260, 20);
    const hero = progState.pawns[0];
    check(hero.id.length >= 24 && hero.id.length <= 32, `Test hero ID tests full 24-32 char preservation (${hero.id})`);

    // 6a. Pay Honor Tribute shortfall guard (< 250 Silver -> ZERO mutation)
    progState.resources.silver = WAVE65_DEFAULT_TRIBUTE_SILVER - 1;
    const poorTribSnap = JSON.stringify(progState);
    const poorTrib = executeWave65PayHonorTribute(progState, hero.id);
    check(
      !poorTrib.ok &&
        poorTrib.code === 'insufficient_silver' &&
        JSON.stringify(progState) === poorTribSnap,
      'executeWave65PayHonorTribute rejects on Silver shortfall (< 250) with ZERO mutation'
    );

    // 6b. Real Paid Honor Tribute (1,500 Silver -> +6 Honor), preserving 32-char colonist ID & <= 850 B
    progState.resources.silver = 20000;
    const tribRes = executeWave65PayHonorTribute(progState, hero.id, 1500);
    check(
      tribRes.ok &&
        tribRes.silverSpent === 1500 &&
        tribRes.honorGained === 6 &&
        tribRes.honorTotal === 6 &&
        progState.resources.silver === 18500 &&
        tribRes.persistedBytes > 0 &&
        tribRes.persistedBytes <= WAVE65_ROYALTY_MAX_PERSIST_BYTES,
      `executeWave65PayHonorTribute deducts 1500 Silver for +6 Honor and persists <= 850 B (${tribRes.persistedBytes} B)`
    );
    const reloadedAfterTrib = deserializeRoyaltyPsycastsFromSave(progState.livingExpansion?.royaltyPsycasts);
    check(
      reloadedAfterTrib.colonists.some((c) => c.id === hero.id && c.honor === 6),
      'Full 25-char colonist ID survives Honor Tribute compact persistence intact'
    );

    // 6c. Hold Bestowing Ceremony (6 Honor -> Yeoman, Psylink Lv 1, Burden & Stun)
    const bestow1 = executeWave65HoldBestowingCeremony(progState, hero.id);
    check(
      bestow1.ok &&
        bestow1.newTitle === 'yeoman' &&
        bestow1.newPsylinkLevel === 1 &&
        bestow1.honorSpent === 6 &&
        bestow1.newlyUnlockedPsycasts.includes('burden') &&
        bestow1.newlyUnlockedPsycasts.includes('stun') &&
        bestow1.persistedBytes <= WAVE65_ROYALTY_MAX_PERSIST_BYTES,
      `executeWave65HoldBestowingCeremony crowns Yeoman (Psylink Lv 1, Burden & Stun) & persists <= 850 B (${bestow1.persistedBytes} B)`
    );

    // 6d. Second Bestowing Ceremony without Honor -> rejected with ZERO mutation
    const noHonorSnap = JSON.stringify(progState);
    const bestowFail = executeWave65HoldBestowingCeremony(progState, hero.id);
    check(
      !bestowFail.ok &&
        bestowFail.code === 'insufficient_honor' &&
        JSON.stringify(progState) === noHonorSnap,
      'executeWave65HoldBestowingCeremony rejects on insufficient Honor with ZERO mutation'
    );

    // 6e. Meditate for Psyfocus restores Psyfocus & persists <= 850 B
    const medRes = executeWave65MeditateForPsyfocus(progState, hero.id, { hours: 4 });
    check(
      medRes.ok &&
        medRes.psyfocusGained > 0 &&
        medRes.psyfocusAfter > medRes.psyfocusBefore &&
        medRes.persistedBytes <= WAVE65_ROYALTY_MAX_PERSIST_BYTES,
      `executeWave65MeditateForPsyfocus restores +${medRes.psyfocusGained}% Psyfocus and persists <= 850 B (${medRes.persistedBytes} B)`
    );

    // 6f. Locked Psycast (Waterskip Lv 2 on Yeoman Lv 1) rejected with ZERO mutation
    const lockedCastSnap = JSON.stringify(progState);
    const lockedCast = executeWave65CastPsycast(progState, hero.id, 'waterskip');
    check(
      !lockedCast.ok &&
        lockedCast.code === 'locked' &&
        JSON.stringify(progState) === lockedCastSnap,
      'executeWave65CastPsycast rejects locked Lv 2 psycast on Yeoman with ZERO mutation'
    );

    // 6g. Ascend to Count via real paid tribute & Bestowing Ceremonies
    const bigTrib = executeWave65PayHonorTribute(progState, hero.id, 250 * 70);
    check(bigTrib.ok && bigTrib.honorGained === 70, 'Paid Silver tribute funds full Imperial ascension');
    const expectedRanks: Array<'acolyte' | 'knight' | 'praetor' | 'baron' | 'count'> = [
      'acolyte',
      'knight',
      'praetor',
      'baron',
      'count',
    ];
    for (const rank of expectedRanks) {
      const b = executeWave65HoldBestowingCeremony(progState, hero.id);
      check(
        b.ok && b.newTitle === rank && b.persistedBytes <= WAVE65_ROYALTY_MAX_PERSIST_BYTES,
        `Bestowing Ceremony ascends smoothly to ${rank} (${b.persistedBytes} B)`
      );
    }

    // Meditate to full Psyfocus for full 8-psycast verification
    executeWave65MeditateForPsyfocus(progState, hero.id, { hours: 10 });

    // 6h. Cast Waterskip extinguishes real map fires
    progState.tiles[6][6].fire = 1;
    progState.tiles[6][7].fire = 1;
    const waterCast = executeWave65CastPsycast(progState, hero.id, 'waterskip');
    check(
      waterCast.ok &&
        waterCast.psyfocusSpent === PSYCAST_CATALOG.waterskip.psyfocusCost &&
        waterCast.neuralHeatAdded === PSYCAST_CATALOG.waterskip.neuralHeatGain &&
        waterCast.firesExtinguishedOnMap >= 2 &&
        progState.tiles[6][6].fire === 0 &&
        progState.tiles[6][7].fire === 0 &&
        waterCast.persistedBytes <= WAVE65_ROYALTY_MAX_PERSIST_BYTES,
      `executeWave65CastPsycast(waterskip) spends Psyfocus/Heat, extinguishes ${waterCast.firesExtinguishedOnMap} map fires & persists <= 850 B (${waterCast.persistedBytes} B)`
    );

    // 6i. Cast remaining psycasts + verify Neural Heat limiter & Psychic Coma trigger
    for (const pid of ['burden', 'stun', 'beckon', 'smokepop', 'skip_teleport', 'invisibility'] as const) {
      executeWave65MeditateForPsyfocus(progState, hero.id, { hours: 8 });
      const castRes = executeWave65CastPsycast(progState, hero.id, pid);
      check(
        castRes.ok &&
          castRes.psyfocusSpent === PSYCAST_CATALOG[pid].psyfocusCost &&
          castRes.persistedBytes <= WAVE65_ROYALTY_MAX_PERSIST_BYTES,
        `executeWave65CastPsycast(${PSYCAST_CATALOG[pid].label}) succeeds cleanly (${castRes.persistedBytes} B)`
      );
    }

    // Push Neural Heat high and verify safety limiter blocks Berserk Pulse with ZERO mutation
    const heatTest = makeWave65TestColony(650261, 22);
    const heatHero = heatTest.pawns[0];
    heatTest.livingExpansion = {
      royaltyPsycasts: JSON.parse(
        serializeRoyaltyPsycastsForSave(
          seedNobleRoyaltyState(heatHero.id, heatHero.name, {
            targetRank: 'count',
            satisfiedCourt: true,
            psyfocus: 90,
            neuralHeat: 100, // maxNeuralHeat = 140 (120 + 5 crown + 15 armor); Berserk Pulse adds +65 -> 165 > 140!
            day: 22,
          })
        )
      ),
    };
    const heatSnap = JSON.stringify(heatTest);
    const limitedCast = executeWave65CastPsycast(heatTest, heatHero.id, 'berserk_pulse');
    check(
      !limitedCast.ok &&
        limitedCast.code === 'heat_limited' &&
        JSON.stringify(heatTest) === heatSnap,
      'Neural Heat safety limiter blocks overloading Berserk Pulse with ZERO mutation'
    );
    const overloadCast = executeWave65CastPsycast(heatTest, heatHero.id, 'berserk_pulse', {
      allowOverload: true,
    });
    check(
      overloadCast.ok &&
        overloadCast.psychicComaTriggered === true &&
        overloadCast.psychicComaDays >= 2 &&
        overloadCast.persistedBytes <= WAVE65_ROYALTY_MAX_PERSIST_BYTES,
      `Overload Berserk Pulse triggers authentic Psychic Coma (${overloadCast.psychicComaDays}d) & persists <= 850 B (${overloadCast.persistedBytes} B)`
    );

    // 6j. Imperial Permits: Free 1st call sets 45d cooldown, 2nd call without emergency fails, emergency Honor succeeds!
    const mealsBeforeDrop = progState.resources.meal;
    const foodDrop = executeWave65CallImperialPermit(progState, hero.id, 'imperial_food_drop');
    check(
      foodDrop.ok &&
        foodDrop.usedEmergencyHonor === false &&
        foodDrop.cooldownDaysSet === IMPERIAL_PERMIT_COOLDOWN_DAYS &&
        foodDrop.mealsDropped === 20 &&
        progState.resources.meal === mealsBeforeDrop + 20 &&
        foodDrop.persistedBytes <= WAVE65_ROYALTY_MAX_PERSIST_BYTES,
      `executeWave65CallImperialPermit(Imperial Food Drop) drops 20 meals, sets 45d cooldown & persists <= 850 B (${foodDrop.persistedBytes} B)`
    );

    const cdSnap = JSON.stringify(progState);
    const cdReject = executeWave65CallImperialPermit(progState, hero.id, 'imperial_food_drop', {
      payHonorForEmergencyReuse: false,
    });
    check(
      !cdReject.ok && cdReject.code === 'on_cooldown' && JSON.stringify(progState) === cdSnap,
      'Imperial Permit rejects reuse during 45d cooldown when emergency Honor is not authorized (ZERO mutation)'
    );

    const emergDrop = executeWave65CallImperialPermit(progState, hero.id, 'imperial_food_drop', {
      payHonorForEmergencyReuse: true,
    });
    check(
      emergDrop.ok &&
        emergDrop.usedEmergencyHonor === true &&
        emergDrop.honorSpent === IMPERIAL_PERMIT_CATALOG.imperial_food_drop.emergencyHonorCost &&
        emergDrop.persistedBytes <= WAVE65_ROYALTY_MAX_PERSIST_BYTES,
      `Emergency Imperial Permit consumes ${emergDrop.honorSpent} Honor & persists <= 850 B (${emergDrop.persistedBytes} B)`
    );

    const janissary = executeWave65CallImperialPermit(progState, hero.id, 'call_janissary_squad');
    const orbital = executeWave65CallImperialPermit(progState, hero.id, 'orbital_salvo');
    check(
      janissary.ok &&
        janissary.troopsDeployed === 4 &&
        orbital.ok &&
        orbital.shellsFired === 6 &&
        orbital.persistedBytes <= WAVE65_ROYALTY_MAX_PERSIST_BYTES,
      `Call Janissary Squad (4 troops) & Orbital Salvo (6 shells) execute cleanly and persist <= 850 B (${orbital.persistedBytes} B)`
    );

    // 6k. Stress test: 8 nobles with 32-char IDs still compresses <= 850 B while keeping protected colonist ID intact!
    let stressRoy = createRimworldRoyaltyPsycastsState({ seed: 6599, day: 25 });
    for (let i = 0; i < 8; i += 1) {
      const cid = i === 0 ? hero.id : `col-stress-noble-32char-id-0000${i}`;
      stressRoy = registerRoyaltyColonist(stressRoy, {
        id: cid,
        name: `Noble Colonist ${i + 1}`,
        title: i === 0 ? 'count' : 'yeoman',
        honor: 10 + i,
        psylinkLevel: i === 0 ? 6 : 1,
      }).state;
    }
    const royStressState = makeWave65TestColony(650262, 25);
    royStressState.livingExpansion = { royaltyPsycasts: stressRoy };
    const royStressRes = executeWave65PayHonorTribute(royStressState, hero.id, 250);
    const royStressReload = deserializeRoyaltyPsycastsFromSave(
      royStressState.livingExpansion.royaltyPsycasts
    );
    check(
      royStressRes.ok &&
        royStressRes.persistedBytes <= WAVE65_ROYALTY_MAX_PERSIST_BYTES &&
        utf8Bytes(JSON.stringify(royStressState.livingExpansion.royaltyPsycasts)) <=
          WAVE65_ROYALTY_MAX_PERSIST_BYTES &&
        royStressReload.colonists.some((c) => c.id === hero.id),
      `8-noble stress payload trims cleanly to <= 850 B (${royStressRes.persistedBytes} B) while preserving protected 25-char colonist ID`
    );
  }

  // =========================================================================
  // 7. Static Architecture, Mobile UX 10/10 (>= 44px, flex-col sm:flex-row,
  //    min-w-0, break-words, disabled:text-slate-400), Zero RNG & Zero Bridge
  // =========================================================================
  {
    const worldPath = path.resolve(process.cwd(), 'src/components/WorldModal.tsx');
    const profilePath = path.resolve(process.cwd(), 'src/components/CharacterProfileModal.tsx');
    const selfPath = path.resolve(process.cwd(), 'tests/wave65UiMechRoyalty.test.ts');

    const worldSrc = fs.readFileSync(worldPath, 'utf8');
    const profileSrc = fs.readFileSync(profilePath, 'utf8');
    const selfSrc = fs.readFileSync(selfPath, 'utf8');

    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenRng = ['Math', '.random('].join('');
    const forbiddenFileUrl = ['fileURL', 'ToPath'].join('');

    check(
      worldSrc.includes("from '../game/systems/rimworldMechanoidClusters'") &&
        !worldSrc.includes(forbiddenBridge),
      'WorldModal.tsx imports purely from rimworldMechanoidClusters.ts with ZERO bridge references'
    );
    check(
      profileSrc.includes("from '../game/systems/rimworldRoyaltyPsycasts'") &&
        !profileSrc.includes(forbiddenBridge),
      'CharacterProfileModal.tsx imports purely from rimworldRoyaltyPsycasts.ts with ZERO bridge references'
    );
    check(
      !profileSrc.includes(forbiddenRng) && !selfSrc.includes(forbiddenRng),
      'ZERO non-seeded RNG calls in CharacterProfileModal.tsx & wave65UiMechRoyalty.test.ts'
    );
    check(
      !selfSrc.includes(forbiddenFileUrl),
      'tests/wave65UiMechRoyalty.test.ts uses path.resolve(process.cwd()) cleanly'
    );

    // Audit Wave 65 WorldModal logic & JSX slices
    const wLogicStart = worldSrc.indexOf('Wave 65 Track 2: Mobile Mechanoid Cluster Tactical Radar');
    const wLogicEnd = worldSrc.indexOf('export const WorldModal', wLogicStart);
    const wPanelStart = worldSrc.indexOf('data-testid="wave65-mech-cluster-panel"');
    const wPanelEnd = worldSrc.indexOf('TAB 1: SECTOR MAP', wPanelStart);
    check(
      wLogicStart > 0 && wLogicEnd > wLogicStart && wPanelStart > 0 && wPanelEnd > wPanelStart,
      'Located Wave 65 Mechanoid Cluster logic & JSX panel cleanly in WorldModal.tsx'
    );
    const wLogic = worldSrc.slice(wLogicStart, wLogicEnd);
    const wPanel = worldSrc.slice(wPanelStart, wPanelEnd);
    check(
      !wLogic.includes(forbiddenRng) && !wPanel.includes(forbiddenRng),
      'WorldModal.tsx Wave 65 logic & JSX contain ZERO non-seeded RNG calls'
    );
    check(
      wPanel.includes('flex-col sm:flex-row') &&
        wPanel.includes('min-w-0') &&
        wPanel.includes('break-words') &&
        wPanel.includes('grid-cols-1'),
      'wave65-mech-cluster-panel enforces flex-col sm:flex-row, min-w-0, break-words & grid-cols-1'
    );
    const wButtons = extractJsxButtonOpenTags(wPanel);
    check(wButtons.length >= 5, `Audited all ${wButtons.length} buttons in wave65-mech-cluster-panel`);
    for (let i = 0; i < wButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(wButtons[i]),
        `wave65-mech-cluster-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        wButtons[i].includes('disabled:text-slate-400') &&
          wButtons[i].includes('disabled:bg-slate-800/80') &&
          wButtons[i].includes('disabled:border-slate-700/80'),
        `wave65-mech-cluster-panel button #${i + 1} enforces accessible disabled contrast`
      );
    }

    // Audit Wave 65 CharacterProfileModal JSX slice
    const pCardStart = profileSrc.indexOf('const renderWave65RoyaltyPsycastsCard =');
    const pCardEnd = profileSrc.indexOf('const renderWave62MedMoodCard =', pCardStart);
    check(
      pCardStart > 0 && pCardEnd > pCardStart,
      'Located Wave 65 Royalty & Psycasts JSX card cleanly in CharacterProfileModal.tsx'
    );
    const pCard = profileSrc.slice(pCardStart, pCardEnd);
    check(
      pCard.includes('flex-col sm:flex-row') &&
        pCard.includes('min-w-0') &&
        pCard.includes('break-words') &&
        pCard.includes('grid-cols-1'),
      'renderWave65RoyaltyPsycastsCard enforces flex-col sm:flex-row, min-w-0, break-words & grid-cols-1'
    );
    const pButtons = extractJsxButtonOpenTags(pCard);
    check(pButtons.length >= 6, `Audited all ${pButtons.length} buttons in renderWave65RoyaltyPsycastsCard`);
    for (let i = 0; i < pButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(pButtons[i]),
        `renderWave65RoyaltyPsycastsCard button #${i + 1} enforces >= 44px tap target`
      );
      check(
        pButtons[i].includes('disabled:text-slate-400') &&
          pButtons[i].includes('disabled:bg-slate-800/80') &&
          pButtons[i].includes('disabled:border-slate-700/80'),
        `renderWave65RoyaltyPsycastsCard button #${i + 1} enforces accessible disabled contrast`
      );
    }

    // Full-file 100% English audit on both touched components (comments stripped)
    const cleanWorld = worldSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const cleanProfile = profileSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(cleanWorld), 'WorldModal.tsx remains 100% English');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(cleanProfile), 'CharacterProfileModal.tsx remains 100% English');
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 65 Track 2 Mobile Mechanoid Cluster Tactical Radar & Strike Deck (WorldModal.tsx) + Imperial Title, Throne Court & 8 Tactical Psycasts / 3 Imperial Permits Deck (CharacterProfileModal.tsx) verified (${assertions} assertions): pure zero-mutation ViewModels across all 5 wire formats and sparse legacy states, Dormant/Awakened clusters with Proximity/Countdown activators, all 6 cluster structures, all 4 mechanoid units, atomic paid EMP Strike (with EMP Adaptation), Squad Assault (with 32-char IDs & real risk), zero-arbitrage Wreckage Disassembly, Untracked->Count Imperial progression, Throne/Bed/Apparel Majesty/Discontent deltas, Psyfocus & Neural Heat meters + Psychic Coma warning, all 8 Tactical Psycasts (with Waterskip fire extinguishing & overload coma) and all 3 Imperial Permits (45d cooldown + emergency Honor), <= 850 B compact persistence, react-dom/server.browser SSR, >= 44px tap targets, flex-col sm:flex-row, disabled:text-slate-400, 100% English, 0 raw snake_case, 0 non-seeded RNG & 0 runtime bridge imports.`,
  };
}

export const runAllTests = runWave65UiMechRoyaltyTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /wave65UiMechRoyalty(?:\.test)?\.(?:ts|mjs|js)$/.test(path.resolve(process.argv[1]))
) {
  const res = runWave65UiMechRoyaltyTests();
  console.log(`PASS wave65UiMechRoyalty (${res.assertions} assertions): ${res.summary}`);
  process.exit(0);
}
