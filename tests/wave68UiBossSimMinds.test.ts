import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  AiMindFeedPanel,
  WAVE68_SIM_MINDS_MAX_PERSIST_BYTES,
  buildWave68SimMindsDebateViewModel,
  executeWave68ResolveSimProposal,
} from '../src/components/AiMindFeedPanel';
import {
  WorldModal,
  WAVE68_BOSS_ASSAULT_SILVER_COST,
  WAVE68_BOSS_ASSAULT_STEEL_COST,
  WAVE68_CROSS_DLC_MAX_PERSIST_BYTES,
  buildWave68CrossDlcBossViewModel,
  executeWave68BossAssault,
  executeWave68BossEmpStrike,
  executeWave68BossPsycast,
  executeWave68ConsecratePsychicWard,
  executeWave68ResolveCourtSchism,
  executeWave68SalvageBossWreckage,
  executeWave68SummonMechanoidBoss,
} from '../src/components/WorldModal';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { createAiMindStream, recordAiThought, recordInterAiDialogue } from '../src/game/systems/aiThoughtStream';
import {
  SIM_CAREER_STAGE_LABELS,
  SIM_CIVIC_FACTION_CATALOG,
  SIM_CIVIC_FACTION_IDS,
  SIM_LIFE_GOAL_CATALOG,
  SIM_LIFE_GOAL_IDS,
  assignOrEvolveColonistLifeGoal,
  createFreeThinkingSimMindsState,
  deliberateProposalAmongSims,
  deserializeFreeThinkingSimMindsFromSave,
  generateAutonomousSimProposal,
  serializeFreeThinkingSimMindsForSave,
  type FreeThinkingSimMindsState,
} from '../src/game/systems/freeThinkingSimMinds';
import {
  BOSS_CHIP_CATALOG,
  BOSS_CHIP_IDS,
  BOSS_TACTICAL_PSYCAST_IDS,
  MECHANOID_BOSS_CATALOG,
  MECHANOID_BOSS_IDS,
  SCHISM_RESOLUTION_CATALOG,
  VOID_WARD_BIOFERRITE_COST,
  VOID_WARD_DURATION_DAYS,
  VOID_WARD_SILVER_COST,
  createCrossDlcSynergyState,
  deserializeCrossDlcSynergyFromSave,
  registerCourtSchismCrisis,
  serializeCrossDlcSynergyForSave,
  summonMechanoidBoss,
  type CrossDlcSynergyState,
} from '../src/game/systems/rimworldCrossDlcSynergy';
import type { GameState } from '../src/game/types';

export interface Wave68UiBossSimMindsTestReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

type Wave68TestState = GameState & {
  livingExpansion?: {
    crossDlcSynergy?: unknown;
    freeSimMinds?: unknown;
    royaltyPsycasts?: unknown;
    ideologyPrecepts?: unknown;
    biotechXeno?: unknown;
    anomalyOdyssey?: unknown;
    rimworldMedQual?: unknown;
    norlandCourt?: unknown;
    commsOrbital?: unknown;
    aiMindStream?: unknown;
    [key: string]: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|kapal|bintang|tutup|suasana|alasan|kelaparan|warga|bahaya|tidur|makan|muat|bantuan|perintah|kampung)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:diabolus_boss|warqueen_boss|apocriton_boss|signal_chip|powerfocus_chip|nano_structuring_chip|emp_shell|emp_launcher|emp_grenade|centipede_blaster|war_urchin|moral_inquisition|throne_edict|honor_duel|succession_intrigue|heretic_schism|succession_heresy_schism|void_dread|eldritch_fascination|ward_calmed|flesh_purity|void_worship|master_architect|grand_artisan|imperial_diplomat|biotech_pioneer|void_scholar|frontier_marshal|dynasty_founder|star_voyager|expand_hydroponics_wing|reinforce_bastion_defenses|host_lantern_festival|fund_schoolhouse_expansion|commission_alien_xeno_forge|summon_diabolus_boss|found_daughter_colony|build_dyson_collector|bionic_eye|strong_melee|raw_food)\b/;

// Full 32-character uid('col') style IDs (must survive compact wire save without truncation!)
const COL_IDS_32 = [
  'col-w68-elena-vance-000000000001',
  'col-w68-marcus-hale-000000000002',
  'col-w68-sera-lin-000000000000003',
  'col-w68-toby-reed-00000000000004',
  'col-w68-naomi-kestrel-0000000005',
  'col-w68-gideon-cross-00000000006',
  'col-w68-clara-solis-000000000007',
  'col-w68-doran-frost-000000000008',
] as const;

const COL_NAMES = [
  'Elena Vance',
  'Marcus Hale',
  'Sera Lin',
  'Toby Reed',
  'Naomi Kestrel',
  'Gideon Cross',
  'Clara Solis',
  'Doran Frost',
] as const;

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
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
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth += 1;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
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

function makeWave68TestColony(seed = 680201, day = 24, colonistCount = 8): Wave68TestState {
  const s = runWithClock({ rng: seed, sequence: 6802, remainder: 0 }, () =>
    createInitialGameState(
      'Aegis Spire',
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
  ) as Wave68TestState;

  s.day = day;
  s.hour = 12;
  s.gameTime = day * SECONDS_PER_DAY;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: (day + 3) * SECONDS_PER_DAY };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');

  while (s.pawns.length < colonistCount && s.pawns.length > 0) {
    const base = s.pawns[0];
    const idx = s.pawns.length;
    s.pawns.push({
      ...base,
      id: COL_IDS_32[idx] ?? `col-w68-extra-00000000000000${idx}`,
      name: COL_NAMES[idx] ?? `Settler ${idx + 1}`,
      skills: { ...base.skills },
      roles: { ...base.roles },
      thoughts: [],
      memories: [],
    });
  }

  s.pawns = s.pawns.slice(0, colonistCount);
  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.id = COL_IDS_32[i] ?? p.id;
    p.name = COL_NAMES[i] ?? p.name;
    p.dead = false;
    p.downed = false;
    p.isYouth = false;
    p.awayOnExpeditionId = undefined;
    p.hp = p.maxHp || 100;
    p.mood = 78;
    p.joy = 75;
    p.age = 26 + i * 2;
    p.skills.shooting = 12;
    p.skills.melee = 11;
    p.skills.construction = 11;
    p.skills.intellectual = 12;
    p.skills.medical = 10;
    p.weapon = 'rifle';
    p.hasArmor = true;
  }

  Object.assign(s.resources, {
    wood: 520,
    stone: 360,
    steel: 480,
    raw_food: 160,
    meal: 140,
    medicine: 26,
    silver: 4200,
    component: 30,
    chemfuel: 90,
  });

  if (s.tiles?.[8]?.[8]) {
    s.tiles[8][8].structure = { type: 'xeno_lab', hp: 160, maxHp: 160 };
  }

  return s;
}

function attachFullDlcContext(state: Wave68TestState): void {
  state.livingExpansion = {
    ...(state.livingExpansion ?? {}),
    rimworldMedQual: {
      colonistBionics: {
        [COL_IDS_32[0]]: ['bionic_eye', 'bionic_arm'],
        [COL_IDS_32[1]]: ['bionic_heart', 'archotech_spine'],
      },
      colonistGear: {
        [COL_IDS_32[0]]: { weaponQuality: 'masterwork', armorQuality: 'legendary' },
        [COL_IDS_32[1]]: { weaponQuality: 'excellent', armorQuality: 'masterwork' },
      },
    },
    royaltyPsycasts: {
      v: 1,
      s: 6801,
      d: state.day,
      q: 5,
      st: [0, 0, 0, 0, 0],
      nb: [
        [
          COL_IDS_32[0],
          COL_NAMES[0],
          6, // Count
          12, // Honor
          18,
          6,
          6, // Psylink Lv 6
          255,
          0,
          92, // Psyfocus
          10, // Neural Heat
          1.2, // Sensitivity -> maxHeat = round((30+72)*1.2) = 122
          0,
          1 | 2 | 4 | 8, // Throne + RoyalBed + Crown + PrestigeArmor
          94,
          80,
          92,
          42,
          [0, 0, 0],
        ],
        [
          COL_IDS_32[1],
          COL_NAMES[1],
          3, // Knight
          4,
          6,
          2,
          2,
          7,
          0,
          55,
          12,
          1.0,
          0,
          1,
          70,
          40,
          70,
          24,
          [0, 0, 0],
        ],
      ],
      ef: [],
      cq: [],
      ch: [],
    },
    ideologyPrecepts: {
      v: 1,
      s: 6802,
      d: state.day,
      cr: ['creed-aegis', 'Order of the Hearth', [1, 4], [0, 0, 0, 0, 0, 0, 0, 0], 10, 1], // flesh_purity + collectivist
      mg: [COL_IDS_32[2], state.day - 2], // Sera Lin = Moral Guide (full 32-char ID!)
      al: [1, 1, 3, 3],
      fs: [20, 40, 100, 10],
      rc: [0, 0, 0, 0],
      rl: [
        [4, 3, [1, 2, 3], 10, 14, 15], // Enshrined Relic #1
        [4, 3, [4, 5, 6], 12, 16, 17], // Enshrined Relic #2
        [1, 1, [7], 18, 0, 0],
      ],
      pg: 72,
      hi: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      st: [2, 2, 0, 2, 1, 1, 7, 2],
      cp: [['creed-aegis', 'Order of the Hearth']],
      co: [
        [COL_IDS_32[0], COL_NAMES[0], 0, 92, 0, 0, 0],
        [COL_IDS_32[1], COL_NAMES[1], 0, 32, 0, 0, 0],
      ],
      ch: [],
    },
    biotechXeno: {
      v: 1,
      s: 6803,
      d: state.day,
      st: [2, 1, 1, 4, 20, 1, -8, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0],
      co: [
        [COL_IDS_32[0], COL_NAMES[0], 'Vanguard', 1 | 32, 0, 0, 0, 0, 1 | 2, 2, 2, 0], // Robust + Strong Melee + Mechanitor
      ],
      gp: [],
      xg: [],
      mc: [
        ['mech-tun-01', 'Aegis Tunneler', 2, 0, 100, 95, 0, 16], // Tunneler active
        ['mech-mil-02', 'Scout Militor', 0, 0, 100, 90, 0, 15], // Militor active
      ],
      ch: [],
    },
    anomalyOdyssey: {
      monolith: {
        level: 2,
        maxLevel: 3,
        label: 'Awakened Void Monolith',
        summary: 'Void harmonics ripple across the sanctuary.',
        totalStudiesCompleted: 4,
        ambientVoidPressure: 34,
        darkResearchMultiplier: 1.4,
        bioferriteMultiplier: 1.35,
      },
      bioferriteStock: 42,
      structures: [
        { id: 'bh-1', type: 'bioferrite_harvester', built: true },
        { id: 'bh-2', type: 'bioferrite_harvester', built: true },
      ],
    },
  };
}

function seedRichCrossDlcSynergyState(day = 24): CrossDlcSynergyState {
  let syn = createCrossDlcSynergyState({
    seed: 6801,
    day,
    resources: {
      silver: 1200,
      honor: 10,
      steel: 300,
      component: 20,
      plasteel: 40,
      empShells: 2,
      bioferrite: 35,
    },
    chips: {
      signal_chip: 1,
      powerfocus_chip: 0,
      nano_structuring_chip: 0,
    },
  });

  syn = summonMechanoidBoss(syn, {
    bossId: 'diabolus_boss',
    hasXenoLab: true,
    mechanitorId: COL_IDS_32[0],
    mechanitorName: COL_NAMES[0],
  }).state;

  syn = registerCourtSchismCrisis(syn, {
    highestRoyaltyRank: 'count',
    enshrinedRelicCount: 2,
    nobles: [
      {
        colonistId: COL_IDS_32[1],
        colonistName: COL_NAMES[1],
        royaltyRank: 'knight',
        isSchemer: true,
        ideologyCertaintyPct: 30,
        royalDiscontentMoodDelta: -8,
      },
    ],
  }).state;

  syn.bossWreckages.push({
    id: 'bwk-1-22-1',
    bossId: 'diabolus_boss',
    defeatedDay: day - 2,
    integrityPct: 84,
    salvaged: false,
  });

  return syn;
}

function seedRichFreeSimMindsState(day = 24): FreeThinkingSimMindsState {
  let sim = createFreeThinkingSimMindsState({ seed: 6803, day, factionTension: 34 });

  // Assign all 8 distinct Life Ambitions across our 8 32-char ID colonists covering all 4 stages & Joy/Restless Drift!
  const progressByIdx = [100, 72, 46, 15, 62, 30, 82, 18];
  const unmetByIdx = [0, 0, 8, 9, 0, 0, 0, 7];

  for (let i = 0; i < 8; i += 1) {
    const goalId = SIM_LIFE_GOAL_IDS[i];
    const assigned = assignOrEvolveColonistLifeGoal(sim, {
      id: COL_IDS_32[i],
      name: COL_NAMES[i],
      preferredGoalId: goalId,
      progressDelta: progressByIdx[i],
      goalActionPerformed: unmetByIdx[i] === 0,
      idleDaysDelta: unmetByIdx[i],
      skills: {
        construction: i === 0 ? 15 : 8,
        crafting: i === 1 ? 15 : 8,
        social: i === 2 ? 15 : 8,
        medical: i === 3 ? 15 : 8,
        intellectual: i === 4 || i === 7 ? 15 : 8,
        shooting: i === 5 ? 15 : 8,
        growing: i === 6 ? 15 : 8,
      },
    });
    sim = assigned.state;
  }

  // Generate 2 active Sim Proposals & deliberate them to produce 2-4 line transcripts (Endorse/Question/Oppose)
  const gen1 = generateAutonomousSimProposal(sim, {
    day,
    era: 'industrial',
    proposerId: COL_IDS_32[0],
    preferredKind: 'expand_hydroponics_wing',
    foodDaysRemaining: 4,
    treasury: { silver: 1200, wood: 400, steel: 400, component: 20 },
  });
  sim = gen1.state;
  if (gen1.proposal) {
    sim = deliberateProposalAmongSims(sim, gen1.proposal.id, undefined, {
      survivalStress: 38,
      foodDaysRemaining: 4,
      threatLevel: 45,
    }).state;
  }

  const gen2 = generateAutonomousSimProposal(sim, {
    day,
    era: 'frontier',
    proposerId: COL_IDS_32[2],
    preferredKind: 'host_lantern_festival',
    colonyMoodAvg: 54,
    treasury: { silver: 1200, wood: 400, steel: 400, component: 20 },
  });
  sim = gen2.state;
  if (gen2.proposal) {
    sim = deliberateProposalAmongSims(sim, gen2.proposal.id, undefined, {
      survivalStress: 62,
      foodDaysRemaining: 5,
      threatLevel: 65,
    }).state;
  }

  return sim;
}

export function runWave68UiBossSimMindsTests(): Wave68UiBossSimMindsTestReport {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) {
      throw new Error(`Wave68UiBossSimMindsTest FAILED: ${msg}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. Sparse / Legacy / Malformed / Null States & Zero-Mutation SSR
  // =========================================================================
  {
    const sparse = makeWave68TestColony(680210, 1, 4);
    delete sparse.livingExpansion;
    const beforeSparse = JSON.stringify(sparse);
    const frozenSparse = deepFreeze(structuredClone(sparse));

    const bossVm = buildWave68CrossDlcBossViewModel(frozenSparse);
    const mindsVm = buildWave68SimMindsDebateViewModel(frozenSparse);
    const nullBoss = buildWave68CrossDlcBossViewModel(null);
    const nullMinds = buildWave68SimMindsDebateViewModel(null);

    check(JSON.stringify(sparse) === beforeSparse, 'Sparse Wave 68 ViewModel builds perform ZERO mutation');
    check(
      bossVm.persistedPresent === false &&
        bossVm.activeBoss === null &&
        bossVm.chips.length === 3 &&
        bossVm.summonCards.length === 3 &&
        bossVm.psycasts.length === 4 &&
        bossVm.courtSynergy.resolutionButtons.length === 3 &&
        nullBoss.persistedPresent === false,
      'Sparse & null states yield calm Mechanoid Boss & Cross-DLC Synergy ViewModel (3 chips, 3 bosses, 4 psycasts, 3 schism options)'
    );
    check(
      mindsVm.persistedPresent === false &&
        mindsVm.factions.length === 4 &&
        mindsVm.ambitions.length === 0 &&
        mindsVm.activeProposals.length === 0 &&
        nullMinds.persistedPresent === false &&
        nullMinds.factions.length === 4,
      'Sparse & null states yield calm Sim Minds ViewModel with all 4 Organic Civic Factions'
    );
    check(
      !bossVm.empStrike.canExecute &&
        !bossVm.bossAssault.canExecute &&
        !bossVm.salvageWreckage.canExecute &&
        !bossVm.voidResonance.canConsecrateWard,
      'Boss tactical & Psychic Ward controls disable cleanly on calm Day-1 colony'
    );

    // Malformed payloads fail gracefully without throwing or mutating
    const malformed = makeWave68TestColony(680211, 5, 4);
    malformed.livingExpansion = {
      crossDlcSynergy: '{broken-json',
      freeSimMinds: 'corrupted-wire',
    };
    const malBefore = JSON.stringify(malformed);
    const malBoss = buildWave68CrossDlcBossViewModel(malformed);
    const malMinds = buildWave68SimMindsDebateViewModel(malformed);
    check(
      JSON.stringify(malformed) === malBefore &&
        malBoss.persistedPresent === false &&
        malMinds.persistedPresent === false,
      'Malformed crossDlcSynergy & freeSimMinds payloads fall back cleanly with ZERO mutation'
    );

    // Calm SSR via react-dom/server.browser
    const calmWorldHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: frozenSparse,
        initialTab: 'atlas',
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const calmMindHtml = renderToStaticMarkup(
      React.createElement(AiMindFeedPanel, {
        stream: createAiMindStream(),
        state: frozenSparse,
        initialTab: 'leader_mind',
        onClose: () => {},
      })
    );
    const calmWorldText = stripTags(calmWorldHtml);
    const calmMindText = stripTags(calmMindHtml);

    check(
      calmWorldHtml.includes('data-testid="wave68-cross-dlc-boss-panel"') &&
        calmWorldHtml.includes('data-testid="wave68-boss-standby-strip"') &&
        calmWorldText.includes('Mechanoid Boss Command') &&
        calmWorldText.includes('Signal Chip') &&
        calmWorldText.includes('Powerfocus Chip') &&
        calmWorldText.includes('Nano Structuring Chip') &&
        calmWorldText.includes('Diabolus Command Strider') &&
        calmWorldText.includes('Warqueen Siege Carrier') &&
        calmWorldText.includes('Apocriton Psychic Dreadnought'),
      'Calm WorldModal SSR renders Mechanoid Boss Command deck with all 3 chips & all 3 bosses'
    );
    check(
      calmMindHtml.includes('data-testid="wave68-filter-sim-minds"') &&
        calmMindHtml.includes('data-testid="wave68-sim-minds-section"') &&
        calmMindText.includes('Sim Minds') &&
        calmMindText.includes('Progressivists') &&
        calmMindText.includes('Traditionalists') &&
        calmMindText.includes('Expansionists') &&
        calmMindText.includes('Guardians') &&
        calmMindText.includes('Faction Tension'),
      'Calm AiMindFeedPanel SSR renders Sim Minds filter chip, all 4 Civic Factions & Faction Tension meter'
    );
    check(
      !calmWorldText.includes('NaN') &&
        !calmMindText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(calmWorldText) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(calmMindText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(calmWorldText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(calmMindText),
      'Calm SSR output has 0 NaN, 100% English & 0 raw snake_case across both components'
    );
  }

  // =========================================================================
  // 2. All 5 Wire Formats Parity Tests (crossDlcSynergy & freeSimMinds)
  // =========================================================================
  {
    const baseSyn = seedRichCrossDlcSynergyState(24);
    const synCompactJson = serializeCrossDlcSynergyForSave(baseSyn, { compact: true });
    const synCompactObj = JSON.parse(synCompactJson) as Record<string, unknown>;
    check(
      utf8Bytes(synCompactJson) <= WAVE68_CROSS_DLC_MAX_PERSIST_BYTES,
      `Seeded crossDlcSynergy compact wire payload stays <= 850 B (${utf8Bytes(synCompactJson)} B)`
    );

    const synFormats: Array<[string, unknown]> = [
      ['compact object', { ...synCompactObj, ld: 24 }],
      ['{p} string wrapper', { v: 1, d: 24, p: synCompactJson }],
      ['{p} object wrapper', { v: 1, d: 24, p: synCompactObj }],
      ['JSON string', synCompactJson],
      ['full state object', baseSyn],
    ];
    for (const [label, payload] of synFormats) {
      const st = makeWave68TestColony(680220, 24, 4);
      attachFullDlcContext(st);
      st.livingExpansion!.crossDlcSynergy = payload;
      const before = JSON.stringify(st);
      const vm = buildWave68CrossDlcBossViewModel(deepFreeze(structuredClone(st)));
      check(
        vm.persistedPresent === true &&
          vm.activeBoss?.bossId === 'diabolus_boss' &&
          vm.activeBoss.escorts.length === 3 &&
          vm.chips.find((c) => c.id === 'signal_chip')?.count === 1 &&
          vm.pendingWreckages.length === 1 &&
          vm.courtSynergy.activeSchism?.instigatorId === COL_IDS_32[1] &&
          vm.courtSynergy.activeSchism?.instigatorName === COL_NAMES[1] &&
          JSON.stringify(st) === before,
        `crossDlcSynergy wire format (${label}) decodes active Diabolus, Signal Chip, wreckage & 32-char Schism instigatorId with ZERO mutation`
      );
    }

    const baseSim = seedRichFreeSimMindsState(24);
    const simCompactJson = serializeFreeThinkingSimMindsForSave(baseSim, {
      compact: true,
      maxBytes: WAVE68_SIM_MINDS_MAX_PERSIST_BYTES,
      protectedColonistIds: [COL_IDS_32[0], COL_IDS_32[2]],
    });
    const simCompactObj = JSON.parse(simCompactJson) as Record<string, unknown>;
    check(
      utf8Bytes(simCompactJson) <= WAVE68_SIM_MINDS_MAX_PERSIST_BYTES,
      `Seeded freeSimMinds compact wire payload stays <= 850 B (${utf8Bytes(simCompactJson)} B)`
    );

    const simFormats: Array<[string, unknown]> = [
      ['compact object', { ...simCompactObj, ld: 24 }],
      ['{p} string wrapper', { v: 1, d: 24, p: simCompactJson }],
      ['{p} object wrapper', { v: 1, d: 24, p: simCompactObj }],
      ['JSON string', simCompactJson],
      ['full state object', baseSim],
    ];
    for (const [label, payload] of simFormats) {
      const st = makeWave68TestColony(680221, 24, 8);
      st.livingExpansion = { freeSimMinds: payload };
      const before = JSON.stringify(st);
      const vm = buildWave68SimMindsDebateViewModel(deepFreeze(structuredClone(st)));
      check(
        vm.persistedPresent === true &&
          vm.ambitions.some((a) => a.colonistId === COL_IDS_32[0]) &&
          vm.activeProposals.length >= 1 &&
          vm.activeProposals[0].transcript.length >= 2 &&
          vm.factionTension === Math.round(baseSim.factionTension) &&
          JSON.stringify(st) === before,
        `freeSimMinds wire format (${label}) decodes 32-char colonist IDs, active proposals & >=2-line debate transcript with ZERO mutation`
      );
    }
  }

  // =========================================================================
  // 3. Elite Colonist Combat Synergy via getColonistLiveCombatSynergyBreakdown
  // =========================================================================
  {
    const st = makeWave68TestColony(680225, 24, 4);
    attachFullDlcContext(st);
    const vm = buildWave68CrossDlcBossViewModel(deepFreeze(structuredClone(st)));
    const elena = vm.eliteCombatHighlights.find((c) => c.colonistId === COL_IDS_32[0]);
    check(
      Boolean(elena) &&
        elena!.hasActiveSynergy === true &&
        elena!.rangedDamageMult > 1.2 &&
        elena!.meleeDamageMult > 1.3 &&
        elena!.armorMitigationPct > 0 &&
        elena!.royaltyTitleLabel === 'Count' &&
        elena!.summaryLabels.length >= 3,
      `Elite colonist Elena Vance surfaces live cross-DLC synergy (Ranged x${elena?.rangedDamageMult.toFixed(2)}, Melee x${elena?.meleeDamageMult.toFixed(2)}, Count)`
    );
  }

  // =========================================================================
  // 4. WorldModal Paid Boss Summoning, EMP Adaptation, 4 Psycasts, Squad+Mech
  //    Assault, Zero-Arbitrage Salvage, Court Schism & Void Psychic Ward
  // =========================================================================
  {
    // 4a. Missing relay rollback -> ZERO mutation
    const noRelay = makeWave68TestColony(680230, 24, 4);
    if (noRelay.tiles?.[8]?.[8]) noRelay.tiles[8][8].structure = undefined;
    const noRelaySnap = JSON.stringify(noRelay);
    const noRelayRes = executeWave68SummonMechanoidBoss(noRelay, 'diabolus_boss');
    check(
      !noRelayRes.ok &&
        noRelayRes.rolledBack &&
        noRelayRes.code === 'missing_relay' &&
        JSON.stringify(noRelay) === noRelaySnap,
      'Boss summon without Comms Console or Xeno Lab rolls back atomically with ZERO mutation'
    );

    // 4b. Missing prerequisite chip rollback (Warqueen without Signal Chip, Apocriton without Powerfocus Chip)
    const noChip = makeWave68TestColony(680231, 24, 4);
    const noChipSnap = JSON.stringify(noChip);
    const wqFail = executeWave68SummonMechanoidBoss(noChip, 'warqueen_boss');
    const apFail = executeWave68SummonMechanoidBoss(noChip, 'apocriton_boss');
    check(
      !wqFail.ok &&
        wqFail.code === 'missing_chip' &&
        !apFail.ok &&
        apFail.code === 'missing_chip' &&
        JSON.stringify(noChip) === noChipSnap,
      'Tier 2 Warqueen & Tier 3 Apocriton reject summon without prerequisite chips (ZERO mutation)'
    );

    // 4c. Resource shortfall rollback on Diabolus summon
    const poorSummon = makeWave68TestColony(680232, 24, 4);
    poorSummon.resources.steel = 10;
    const poorSummonSnap = JSON.stringify(poorSummon);
    const poorSummonRes = executeWave68SummonMechanoidBoss(poorSummon, 'diabolus_boss');
    check(
      !poorSummonRes.ok &&
        poorSummonRes.code === 'insufficient_resources' &&
        JSON.stringify(poorSummon) === poorSummonSnap,
      'Diabolus summon rolls back atomically on Steel shortfall with ZERO mutation'
    );

    // 4d. Real Paid Diabolus Summon + EMP Strike + EMP Adaptation + 4 Psycasts + Squad+Mech Assault + Salvage
    const battle = makeWave68TestColony(680235, 24, 4);
    attachFullDlcContext(battle);
    const steel0 = battle.resources.steel;
    const comp0 = battle.resources.component;
    const summonRes = executeWave68SummonMechanoidBoss(battle, 'diabolus_boss');
    const diaCost = MECHANOID_BOSS_CATALOG.diabolus_boss.summonCost;
    check(
      summonRes.ok &&
        !summonRes.rolledBack &&
        summonRes.bossId === 'diabolus_boss' &&
        summonRes.escortCount === 3 &&
        battle.resources.steel === steel0 - diaCost.steel &&
        battle.resources.component === comp0 - diaCost.component &&
        summonRes.persistedBytes > 0 &&
        summonRes.persistedBytes <= WAVE68_CROSS_DLC_MAX_PERSIST_BYTES,
      `Paid Diabolus summon deducts ${diaCost.steel} Steel & ${diaCost.component} Comp, spawns 3 escorts & persists <= 850 B (${summonRes.persistedBytes} B)`
    );

    // EMP shortfall rollback
    const empPoor = structuredClone(battle) as Wave68TestState;
    empPoor.resources.silver = 0;
    const empPoorSnap = JSON.stringify(empPoor);
    const empPoorRes = executeWave68BossEmpStrike(empPoor);
    check(
      !empPoorRes.ok &&
        empPoorRes.code === 'insufficient_resources' &&
        JSON.stringify(empPoor) === empPoorSnap,
      'Boss EMP Strike rolls back atomically on Silver shortfall (ZERO mutation)'
    );

    // Real Paid EMP Strike #1 (stuns Diabolus) + #2 (EMP Adaptation resists!)
    const emp1 = executeWave68BossEmpStrike(battle);
    check(
      emp1.ok &&
        emp1.bossStunned === true &&
        emp1.bossResistedByAdaptation === false &&
        emp1.escortsStunned >= 1 &&
        emp1.persistedBytes <= WAVE68_CROSS_DLC_MAX_PERSIST_BYTES,
      `Paid Boss EMP Strike #1 stuns Diabolus & ${emp1.escortsStunned} escorts (${emp1.persistedBytes} B)`
    );
    const emp2 = executeWave68BossEmpStrike(battle);
    check(
      emp2.ok &&
        emp2.bossStunned === false &&
        emp2.bossResistedByAdaptation === true &&
        emp2.persistedBytes <= WAVE68_CROSS_DLC_MAX_PERSIST_BYTES,
      'Boss EMP Strike #2 enforces RimWorld EMP Adaptation anti-cheese resistance'
    );

    // 4 Tactical Psycasts (Waterskip, Stun, Skip, Berserk) + shortfall rollback
    const lowFocus = structuredClone(battle) as Wave68TestState;
    const royLow = lowFocus.livingExpansion!.royaltyPsycasts as { nb: unknown[][] };
    royLow.nb[0][9] = 5; // 5 Psyfocus (< 18 needed for Waterskip)
    const lowFocusSnap = JSON.stringify(lowFocus);
    const lowFocusRes = executeWave68BossPsycast(lowFocus, 'waterskip');
    check(
      !lowFocusRes.ok &&
        lowFocusRes.code === 'insufficient_psyfocus' &&
        JSON.stringify(lowFocus) === lowFocusSnap,
      'Waterskip Psycast rolls back atomically on Psyfocus shortfall (ZERO mutation)'
    );

    const waterRes = executeWave68BossPsycast(battle, 'waterskip');
    check(
      waterRes.ok &&
        waterRes.hellfireDoused === true &&
        waterRes.psyfocusSpent === 18 &&
        waterRes.persistedBytes <= WAVE68_CROSS_DLC_MAX_PERSIST_BYTES,
      `Waterskip Psycast douses Diabolus Hellfire & persists <= 850 B (${waterRes.persistedBytes} B)`
    );
    const stunRes = executeWave68BossPsycast(battle, 'stun');
    const skipRes = executeWave68BossPsycast(battle, 'skip');
    check(
      stunRes.ok && stunRes.escortsAffected >= 1 && skipRes.ok && skipRes.escortsAffected >= 1,
      'Stun & Skip tactical psycasts affect boss escorts cleanly'
    );
    // Top up caster psyfocus/heat slightly for Berserk test
    const royBattle = battle.livingExpansion!.royaltyPsycasts as { nb: unknown[][] };
    royBattle.nb[0][9] = 80;
    royBattle.nb[0][10] = 5;
    const berserkRes = executeWave68BossPsycast(battle, 'berserk');
    check(
      berserkRes.ok && berserkRes.escortsAffected >= 1 && berserkRes.persistedBytes <= WAVE68_CROSS_DLC_MAX_PERSIST_BYTES,
      `Berserk Psycast disrupts boss escorts (${berserkRes.berserkFriendlyFireDamage} friendly-fire dmg, ${berserkRes.persistedBytes} B)`
    );

    // Squad + Biotech Combat Mech Assault shortfall guard -> ZERO mutation
    const poorAssault = structuredClone(battle) as Wave68TestState;
    poorAssault.resources.steel = 5;
    const poorAssaultSnap = JSON.stringify(poorAssault);
    const poorAssaultRes = executeWave68BossAssault(poorAssault);
    check(
      !poorAssaultRes.ok &&
        poorAssaultRes.code === 'insufficient_resources' &&
        JSON.stringify(poorAssault) === poorAssaultSnap,
      'Boss Squad + Combat Mech Assault rolls back atomically on Steel shortfall (ZERO mutation)'
    );

    // Real Paid Squad + Combat Mech Assault (defeat Diabolus -> Signal Chip + Wreckage!)
    const preAssSteel = battle.resources.steel;
    const preAssSilver = battle.resources.silver;
    const assault1 = executeWave68BossAssault(battle, { rounds: 6 });
    check(
      assault1.ok &&
        assault1.steelSpent === WAVE68_BOSS_ASSAULT_STEEL_COST &&
        assault1.silverSpent === WAVE68_BOSS_ASSAULT_SILVER_COST &&
        battle.resources.steel === preAssSteel - WAVE68_BOSS_ASSAULT_STEEL_COST &&
        battle.resources.silver === preAssSilver - WAVE68_BOSS_ASSAULT_SILVER_COST &&
        assault1.friendlyMechsDeployed === 2 &&
        assault1.totalDamageDealtToBoss > 0 &&
        assault1.persistedBytes <= WAVE68_CROSS_DLC_MAX_PERSIST_BYTES,
      `Squad + 2 Allied Mechs Assault deducts ${WAVE68_BOSS_ASSAULT_STEEL_COST} Steel & ${WAVE68_BOSS_ASSAULT_SILVER_COST} Silver, deals ${assault1.totalDamageDealtToBoss} dmg (${assault1.persistedBytes} B)`
    );

    // Finish Diabolus if still standing so we verify Signal Chip drop + Salvage!
    let finalAssault = assault1;
    let guard = 0;
    while (!finalAssault.bossDefeated && guard < 4) {
      for (const p of battle.pawns) {
        p.hp = p.maxHp || 100;
        p.downed = false;
      }
      finalAssault = executeWave68BossAssault(battle, { rounds: 6 });
      guard += 1;
    }
    const postDefeatVm = buildWave68CrossDlcBossViewModel(battle);
    check(
      finalAssault.bossDefeated &&
        finalAssault.droppedChip === 'signal_chip' &&
        postDefeatVm.chips.find((c) => c.id === 'signal_chip')!.count >= 1 &&
        postDefeatVm.pendingWreckages.length >= 1,
      'Defeating Diabolus drops Signal Chip (unlocking Warqueen Tier) & leaves salvageable wreckage'
    );

    // Zero-arbitrage Boss Wreckage Salvage shortfall guard + real salvage
    const poorSalvage = structuredClone(battle) as Wave68TestState;
    poorSalvage.resources.silver = 5;
    const poorSalvageSnap = JSON.stringify(poorSalvage);
    const poorSalvageRes = executeWave68SalvageBossWreckage(poorSalvage);
    check(
      !poorSalvageRes.ok &&
        poorSalvageRes.code === 'insufficient_silver' &&
        JSON.stringify(poorSalvage) === poorSalvageSnap,
      'Boss Wreckage Salvage rolls back atomically on Silver shortfall (ZERO mutation)'
    );

    const preSalSilver = battle.resources.silver;
    const preSalSteel = battle.resources.steel;
    const salvageRes = executeWave68SalvageBossWreckage(battle);
    check(
      salvageRes.ok &&
        salvageRes.arbitrageValid === true &&
        salvageRes.toolingSilverSpent === MECHANOID_BOSS_CATALOG.diabolus_boss.salvage.toolingSilverCost &&
        battle.resources.silver === preSalSilver - salvageRes.toolingSilverSpent &&
        battle.resources.steel === preSalSteel + salvageRes.yield.steel &&
        salvageRes.persistedBytes <= WAVE68_CROSS_DLC_MAX_PERSIST_BYTES,
      `Paid Boss Wreckage Salvage passes zero-arbitrage audit (+${salvageRes.yield.steel} Steel, +${salvageRes.yield.component} Comp, ${salvageRes.persistedBytes} B)`
    );

    // 4e. Court Schism 3-Way Paid Resolutions + Shortfall & 32-char ID Preservation
    for (const resId of ['moral_inquisition', 'throne_edict', 'honor_duel'] as const) {
      const schismCol = makeWave68TestColony(680240, 24, 4);
      attachFullDlcContext(schismCol);
      const seededSyn = seedRichCrossDlcSynergyState(24);
      schismCol.livingExpansion!.crossDlcSynergy = JSON.parse(
        serializeCrossDlcSynergyForSave(seededSyn, { compact: true })
      );

      // Shortfall rollback check
      const poorSch = structuredClone(schismCol) as Wave68TestState;
      poorSch.resources.silver = 10;
      const poorSchSnap = JSON.stringify(poorSch);
      const poorSchRes = executeWave68ResolveCourtSchism(poorSch, resId);
      check(
        !poorSchRes.ok &&
          poorSchRes.code === 'insufficient_resources' &&
          JSON.stringify(poorSch) === poorSchSnap,
        `Court Schism ${resId} rolls back atomically on Silver shortfall (ZERO mutation)`
      );

      // Real paid execution
      const preSilver = schismCol.resources.silver;
      const spec = SCHISM_RESOLUTION_CATALOG[resId];
      const execSch = executeWave68ResolveCourtSchism(schismCol, resId);
      check(
        execSch.ok &&
          execSch.silverSpent === spec.silverCost &&
          execSch.honorSpent === spec.honorCost &&
          schismCol.resources.silver === preSilver - spec.silverCost &&
          execSch.persistedBytes <= WAVE68_CROSS_DLC_MAX_PERSIST_BYTES,
        `Court Schism ${spec.label} deducts ${spec.silverCost} Silver & ${spec.honorCost} Honor and persists <= 850 B (${execSch.persistedBytes} B)`
      );
    }

    // 4f. Void Monolith Psychic Ward Consecration + Shortfall Rollback + 32-char moralGuideId
    const wardCol = makeWave68TestColony(680245, 24, 4);
    attachFullDlcContext(wardCol);
    const wardBeforeVm = buildWave68CrossDlcBossViewModel(wardCol);
    check(
      wardBeforeVm.voidResonance.monolithLevel === 2 &&
        wardBeforeVm.voidResonance.psyfocusRegenBonusPct >= 10 &&
        wardBeforeVm.voidResonance.darkResearchSpeedBonusPct >= 12 &&
        wardBeforeVm.voidResonance.neuralHeatStrainPct >= 6 &&
        wardBeforeVm.voidResonance.faithTensionKind === 'void_dread' &&
        wardBeforeVm.voidResonance.canConsecrateWard === true,
      'Void Monolith Lv 2 with Flesh Purity shows Psyfocus/Dark Research/Heat Strain & Void Dread ready for Psychic Ward Consecration'
    );

    const poorWard = structuredClone(wardCol) as Wave68TestState;
    poorWard.resources.silver = 10;
    const poorWardSnap = JSON.stringify(poorWard);
    const poorWardRes = executeWave68ConsecratePsychicWard(poorWard);
    check(
      !poorWardRes.ok &&
        poorWardRes.code === 'insufficient_resources' &&
        JSON.stringify(poorWard) === poorWardSnap,
      'Psychic Ward Consecration rolls back atomically on Silver shortfall (ZERO mutation)'
    );

    const preWardSilver = wardCol.resources.silver;
    const wardRes = executeWave68ConsecratePsychicWard(wardCol);
    const reloadedWard = deserializeCrossDlcSynergyFromSave(wardCol.livingExpansion!.crossDlcSynergy);
    const wardAfterVm = buildWave68CrossDlcBossViewModel(wardCol);
    check(
      wardRes.ok &&
        wardRes.silverSpent === VOID_WARD_SILVER_COST &&
        wardRes.bioferriteSpent === VOID_WARD_BIOFERRITE_COST &&
        wardRes.durationDays === VOID_WARD_DURATION_DAYS &&
        wardCol.resources.silver === preWardSilver - VOID_WARD_SILVER_COST &&
        reloadedWard.voidWard.moralGuideId === COL_IDS_32[2] &&
        wardAfterVm.voidResonance.wardActive === true &&
        wardAfterVm.voidResonance.faithTensionKind === 'ward_calmed' &&
        wardRes.persistedBytes <= WAVE68_CROSS_DLC_MAX_PERSIST_BYTES,
      `Psychic Ward Consecration deducts ${VOID_WARD_SILVER_COST} Silver & ${VOID_WARD_BIOFERRITE_COST} Bioferrite, calms Void Dread, preserves 32-char moralGuideId (${reloadedWard.voidWard.moralGuideId.length} chars) & persists <= 850 B (${wardRes.persistedBytes} B)`
    );

    // Cooldown rollback check right after consecration
    const cdSnap = JSON.stringify(wardCol);
    const cdRes = executeWave68ConsecratePsychicWard(wardCol);
    check(
      !cdRes.ok && cdRes.code === 'on_cooldown' && JSON.stringify(wardCol) === cdSnap,
      'Psychic Ward Consecration enforces cooldown with ZERO mutation'
    );
  }

  // =========================================================================
  // 5. Rich WorldModal SSR across All 3 Mechanoid Bosses, Court Schism & Void
  // =========================================================================
  {
    for (const bossId of MECHANOID_BOSS_IDS) {
      const st = makeWave68TestColony(680250, 24, 4);
      attachFullDlcContext(st);
      let syn = createCrossDlcSynergyState({
        seed: 6850,
        day: 24,
        resources: { silver: 1500, honor: 12, steel: 300, component: 20, plasteel: 20, empShells: 2, bioferrite: 30 },
        chips: { signal_chip: 1, powerfocus_chip: 1, nano_structuring_chip: 0 },
      });
      syn = summonMechanoidBoss(syn, { bossId, hasXenoLab: true }).state;
      syn = registerCourtSchismCrisis(syn, {
        highestRoyaltyRank: 'count',
        enshrinedRelicCount: 2,
        nobles: [
          {
            colonistId: COL_IDS_32[1],
            colonistName: COL_NAMES[1],
            royaltyRank: 'knight',
            isSchemer: true,
            ideologyCertaintyPct: 28,
            royalDiscontentMoodDelta: -8,
          },
        ],
      }).state;
      st.livingExpansion!.crossDlcSynergy = JSON.parse(
        serializeCrossDlcSynergyForSave(syn, { compact: true })
      );

      const snap = JSON.stringify(st);
      const html = renderToStaticMarkup(
        React.createElement(WorldModal, {
          state: deepFreeze(structuredClone(st)),
          initialTab: 'atlas',
          onClose: () => {},
          onMutate: () => {},
        })
      );
      const text = stripTags(html);
      const spec = MECHANOID_BOSS_CATALOG[bossId];

      check(JSON.stringify(st) === snap, `WorldModal SSR (${bossId}) causes ZERO mutation`);
      check(
        html.includes('data-testid="wave68-active-boss-console"') &&
          html.includes('data-testid="wave68-boss-threat-warnings"') &&
          html.includes('data-testid="wave68-boss-psycasts-grid"') &&
          html.includes('data-testid="wave68-court-synergy-banner"') &&
          html.includes('data-testid="wave68-active-schism-box"') &&
          html.includes('data-testid="wave68-void-resonance-panel"') &&
          html.includes('data-testid="wave68-elite-synergy-highlights"') &&
          text.includes(spec.label) &&
          text.includes('EMP Strike') &&
          text.includes('Waterskip Psycast') &&
          text.includes('Stun Psycast') &&
          text.includes('Skip Psycast') &&
          text.includes('Berserk Psycast') &&
          text.includes('Squad + Combat Mech Assault') &&
          text.includes('Salvage Wreckage') &&
          text.includes('Moral Inquisition') &&
          text.includes('Imperial Throne Edict') &&
          text.includes('Sanctioned Honor Duel') &&
          text.includes('Consecrate Psychic Ward'),
        `WorldModal SSR (${spec.label}) renders full Boss Console, 4 Psycasts, 3-Way Schism & Void Ward controls`
      );
      if (bossId === 'diabolus_boss') {
        check(text.includes('Hellfire Cannon'), 'Diabolus SSR surfaces Hellfire warning');
      } else if (bossId === 'warqueen_boss') {
        check(text.includes('War Urchin Swarm'), 'Warqueen SSR surfaces War Urchin Swarm warning');
      } else {
        check(
          text.includes('Psychic Hate Wave') && text.includes('Escort Resurrection Pulse'),
          'Apocriton SSR surfaces Psychic Hate & Resurrection Pulse warnings'
        );
      }
      check(
        !text.includes('NaN') &&
          !FORBIDDEN_NON_ENGLISH_UI.test(text) &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(text),
        `WorldModal SSR (${spec.label}) has 0 NaN, 100% English & 0 raw snake_case`
      );
    }
  }

  // =========================================================================
  // 6. AiMindFeedPanel Free-Thinking Sim Minds: 8 Ambitions, 4 Factions,
  //    Multi-Sim Debate Transcripts & Atomic Approve/Defer/Veto + SSR
  // =========================================================================
  {
    const simState = makeWave68TestColony(680260, 24, 8);
    const fullSim = seedRichFreeSimMindsState(24);
    simState.livingExpansion = { freeSimMinds: fullSim };

    const beforeVm = JSON.stringify(simState);
    const vm = buildWave68SimMindsDebateViewModel(deepFreeze(structuredClone(simState)));
    check(JSON.stringify(simState) === beforeVm, 'Rich Sim Minds ViewModel performs ZERO mutation');

    // Verify all 8 Life Ambitions plain-English titles, all 4 Career Stages, Joy & Restless Drift!
    for (const goalId of SIM_LIFE_GOAL_IDS) {
      check(
        vm.ambitions.some((a) => a.lifeGoalId === goalId && a.lifeGoalLabel === SIM_LIFE_GOAL_CATALOG[goalId].label),
        `Sim Minds ViewModel surfaces Life Ambition "${SIM_LIFE_GOAL_CATALOG[goalId].label}"`
      );
    }
    for (const stage of ['aspirant', 'practitioner', 'luminary', 'fulfilled'] as const) {
      check(
        vm.ambitions.some((a) => a.stage === stage && a.stageLabel === SIM_CAREER_STAGE_LABELS[stage]),
        `Sim Minds ViewModel surfaces Career Stage "${SIM_CAREER_STAGE_LABELS[stage]}"`
      );
    }
    check(
      vm.ambitions.some((a) => a.moodTone === 'joy' && a.ambitionMoodModifier >= 2 && a.ambitionMoodModifier <= 8) &&
        vm.ambitions.some((a) => a.moodTone === 'restless' && a.ambitionMoodModifier <= -2 && a.ambitionMoodModifier >= -6),
      'Sim Minds ViewModel displays both Fulfillment Joy (+2..+8) and Restless Drift (-2..-6)'
    );
    for (const facId of SIM_CIVIC_FACTION_IDS) {
      check(
        vm.factions.some((f) => f.id === facId && f.label === SIM_CIVIC_FACTION_CATALOG[facId].label),
        `Sim Minds ViewModel includes Organic Civic Faction "${SIM_CIVIC_FACTION_CATALOG[facId].label}"`
      );
    }

    // Verify active proposals & live 2-4 line debate transcripts
    check(
      vm.activeProposals.length === 2 &&
        vm.activeProposals.every((p) => p.transcript.length >= 2 && p.transcript.length <= 4),
      'Active Sim Proposals carry live 2-4 line Multi-Sim Debate Transcripts'
    );
    const allStances = new Set(
      vm.activeProposals.flatMap((p) => p.transcript.map((t) => t.stanceLabel))
    );
    check(
      allStances.has('Endorse') && (allStances.has('Question') || allStances.has('Oppose')),
      `Debate transcripts include authentic stance badges (${Array.from(allStances).join(', ')})`
    );

    // Rich AiMindFeedPanel SSR (both default & initialShowSimMinds: true)
    let stream = createAiMindStream();
    stream = recordAiThought(stream, {
      day: 24,
      hour: 10,
      actorId: 'leader_ai',
      actorName: COL_NAMES[0],
      actorRole: 'leader_ai',
      brainSource: 'llm_live',
      category: 'economy',
      situation: 'Council debating hydroponics expansion.',
      optionsConsidered: [{ label: 'Approve hydroponics wing', score: 90, chosen: true }],
      decision: 'Review Sim Minds council proposals',
      actionTaken: 'Opened multi-sim council debate floor.',
      outcome: 'Debate active.',
    });
    stream = recordInterAiDialogue(stream, {
      day: 24,
      hour: 10.5,
      speakerId: COL_IDS_32[0],
      speakerName: COL_NAMES[0],
      speakerRole: 'Council Leader',
      targetName: COL_NAMES[2],
      intent: 'report',
      message: 'We will weigh both proposals honestly against our stores.',
    });

    for (const showOnly of [false, true]) {
      const html = renderToStaticMarkup(
        React.createElement(AiMindFeedPanel, {
          stream,
          state: deepFreeze(structuredClone(simState)),
          initialTab: 'leader_mind',
          initialShowSimMinds: showOnly,
          onClose: () => {},
        })
      );
      const text = stripTags(html);
      check(
        html.includes('data-testid="wave68-filter-sim-minds"') &&
          html.includes('min-h-[44px] min-w-[44px]') &&
          html.includes('data-testid="wave68-sim-minds-section"') &&
          html.includes('data-testid="wave68-faction-tension-meter"') &&
          html.includes('data-testid="wave68-civic-factions-pills"') &&
          html.includes('data-testid="wave68-sim-ambitions-grid"') &&
          html.includes('data-testid="wave68-proposal-transcript"') &&
          text.includes('Free-Thinking Sim Minds') &&
          text.includes('Ambition Joy') &&
          text.includes('Restless Drift') &&
          text.includes('Approve') &&
          text.includes('Defer') &&
          text.includes('Veto'),
        `AiMindFeedPanel SSR (showSimMinds=${showOnly}) renders Sim Minds filter chip (>=44x44), 4 factions, 8 ambitions, Joy/Restless Drift, transcripts & Approve/Defer/Veto buttons`
      );
      for (const goalId of SIM_LIFE_GOAL_IDS) {
        check(
          text.includes(SIM_LIFE_GOAL_CATALOG[goalId].label),
          `AiMindFeedPanel SSR (showSimMinds=${showOnly}) renders "${SIM_LIFE_GOAL_CATALOG[goalId].label}"`
        );
      }
      check(
        !text.includes('NaN') &&
          !FORBIDDEN_NON_ENGLISH_UI.test(text) &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(text),
        `AiMindFeedPanel SSR (showSimMinds=${showOnly}) has 0 NaN, 100% English & 0 raw snake_case`
      );
    }

    // 6b. Atomic Approve / Defer / Veto & Shortfall / Zero-Freebie / Duplicate Guards
    const prop1 = vm.activeProposals[0];
    const prop2 = vm.activeProposals[1];

    // Zero-freebie tamper rejection (cost all 0) -> ZERO mutation!
    const tampered = structuredClone(simState) as Wave68TestState;
    const tamperedSim = tampered.livingExpansion!.freeSimMinds as FreeThinkingSimMindsState;
    tamperedSim.proposals[0].cost = { silver: 0, wood: 0, steel: 0, component: 0 };
    const tamperedSnap = JSON.stringify(tampered);
    const tamperedRes = executeWave68ResolveSimProposal(tampered, prop1.id, 'approve');
    check(
      !tamperedRes.ok &&
        tamperedRes.rolledBack &&
        tamperedRes.code === 'invalid_cost' &&
        JSON.stringify(tampered) === tamperedSnap,
      'Tampered zero-cost Sim Proposal is rejected atomically (zero freebies, ZERO mutation)'
    );

    // Shortfall rollback on each resource type (silver, wood, steel, component) -> ZERO mutation!
    for (const resKey of ['silver', 'wood', 'steel', 'component'] as const) {
      if (prop1.cost[resKey] <= 0) continue;
      const poor = structuredClone(simState) as Wave68TestState;
      poor.resources[resKey] = 0;
      const poorSnap = JSON.stringify(poor);
      const poorRes = executeWave68ResolveSimProposal(poor, prop1.id, 'approve');
      check(
        !poorRes.ok &&
          poorRes.rolledBack &&
          poorRes.code === 'insufficient_resources' &&
          poorRes.shortfalls.length >= 1 &&
          JSON.stringify(poor) === poorSnap,
        `Approve Sim Proposal rolls back atomically on ${resKey} shortfall with ZERO state mutation`
      );
    }

    // Real Paid Approve on prop1 -> exact resource deductions + compact <= 850 B + 32-char IDs preserved!
    const preSilver = simState.resources.silver;
    const preWood = simState.resources.wood;
    const preSteel = simState.resources.steel;
    const preComp = simState.resources.component;
    const approveRes = executeWave68ResolveSimProposal(simState, prop1.id, 'approve', {
      leaderName: COL_NAMES[0],
    });
    const reloadedSim = deserializeFreeThinkingSimMindsFromSave(simState.livingExpansion!.freeSimMinds);
    check(
      approveRes.ok &&
        !approveRes.rolledBack &&
        approveRes.decision === 'approved' &&
        simState.resources.silver === preSilver - prop1.cost.silver &&
        simState.resources.wood === preWood - prop1.cost.wood &&
        simState.resources.steel === preSteel - prop1.cost.steel &&
        simState.resources.component === preComp - prop1.cost.component &&
        approveRes.persistedBytes > 0 &&
        approveRes.persistedBytes <= WAVE68_SIM_MINDS_MAX_PERSIST_BYTES &&
        reloadedSim.minds.some((m) => m.id === COL_IDS_32[0]),
      `Approve Sim Proposal deducts exact Silver/Wood/Steel/Comp, preserves 32-char ID & persists <= 850 B (${approveRes.persistedBytes} B)`
    );

    // Duplicate resolution guard -> ZERO mutation!
    const dupSnap = JSON.stringify(simState);
    const dupRes = executeWave68ResolveSimProposal(simState, prop1.id, 'approve');
    check(
      !dupRes.ok &&
        dupRes.rolledBack &&
        dupRes.code === 'already_resolved' &&
        JSON.stringify(simState) === dupSnap,
      'Duplicate resolution on already-approved proposal rolls back with ZERO mutation'
    );

    // Defer on prop2 -> 0 resource cost, persists <= 850 B
    const preDeferRes = {
      silver: simState.resources.silver,
      wood: simState.resources.wood,
      steel: simState.resources.steel,
      component: simState.resources.component,
    };
    const deferRes = executeWave68ResolveSimProposal(simState, prop2.id, 'defer');
    check(
      deferRes.ok &&
        deferRes.decision === 'deferred' &&
        simState.resources.silver === preDeferRes.silver &&
        simState.resources.wood === preDeferRes.wood &&
        simState.resources.steel === preDeferRes.steel &&
        simState.resources.component === preDeferRes.component &&
        deferRes.persistedBytes <= WAVE68_SIM_MINDS_MAX_PERSIST_BYTES,
      `Defer Sim Proposal spends 0 resources & persists <= 850 B (${deferRes.persistedBytes} B)`
    );

    // Veto on prop2 -> 0 resource cost, +faction tension, persists <= 850 B
    const vetoRes = executeWave68ResolveSimProposal(simState, prop2.id, 'veto');
    check(
      vetoRes.ok &&
        vetoRes.decision === 'vetoed' &&
        vetoRes.factionTensionDelta > 0 &&
        simState.resources.silver === preDeferRes.silver &&
        vetoRes.persistedBytes <= WAVE68_SIM_MINDS_MAX_PERSIST_BYTES,
      `Veto Sim Proposal spends 0 resources, raises tension (+${vetoRes.factionTensionDelta}) & persists <= 850 B (${vetoRes.persistedBytes} B)`
    );
  }

  // =========================================================================
  // 7. Static Source, Mobile UX 10/10 (>= 44px, flex-col sm:flex-row,
  //    disabled:text-slate-400, 0 snake_case, 0 non-seeded RNG, 0 bridge)
  // =========================================================================
  {
    const worldPath = path.resolve(process.cwd(), 'src/components/WorldModal.tsx');
    const mindPath = path.resolve(process.cwd(), 'src/components/AiMindFeedPanel.tsx');
    const selfPath = path.resolve(process.cwd(), 'tests/wave68UiBossSimMinds.test.ts');

    const worldSrc = fs.readFileSync(worldPath, 'utf8');
    const mindSrc = fs.readFileSync(mindPath, 'utf8');
    const selfSrc = fs.readFileSync(selfPath, 'utf8');

    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenRng = ['Math', '.random('].join('');
    const forbiddenFileUrl = ['fileURL', 'ToPath'].join('');

    check(
      worldSrc.includes("from '../game/systems/rimworldCrossDlcSynergy'") &&
        worldSrc.includes('getColonistLiveCombatSynergyBreakdown') &&
        !worldSrc.includes(forbiddenBridge),
      'WorldModal.tsx imports purely from rimworldCrossDlcSynergy & engine with 0 bridge references'
    );
    check(
      mindSrc.includes("from '../game/systems/freeThinkingSimMinds'") &&
        !mindSrc.includes(forbiddenBridge),
      'AiMindFeedPanel.tsx imports purely from freeThinkingSimMinds with 0 bridge references'
    );
    check(
      !mindSrc.includes(forbiddenRng) && !selfSrc.includes(forbiddenRng),
      'ZERO non-seeded RNG calls in AiMindFeedPanel.tsx & wave68UiBossSimMinds.test.ts'
    );
    check(
      !selfSrc.includes(forbiddenFileUrl),
      'tests/wave68UiBossSimMinds.test.ts uses path.resolve(process.cwd()) cleanly'
    );

    // Audit Wave 68 WorldModal logic + JSX panel
    const wLogicStart = worldSrc.indexOf('Wave 68 Track 2: Mobile Endgame Mechanoid Boss Command');
    const wLogicEnd = worldSrc.indexOf('export const WorldModal', wLogicStart);
    const wPanelStart = worldSrc.indexOf('data-testid="wave68-cross-dlc-boss-panel"');
    const wPanelEnd = worldSrc.indexOf('TAB 1: SECTOR MAP', wPanelStart);
    check(
      wLogicStart > 0 && wLogicEnd > wLogicStart && wPanelStart > 0 && wPanelEnd > wPanelStart,
      'Located Wave 68 Boss & Cross-DLC Synergy logic & JSX cleanly in WorldModal.tsx'
    );
    const wLogic = worldSrc.slice(wLogicStart, wLogicEnd);
    const wPanel = worldSrc.slice(wPanelStart, wPanelEnd);
    check(
      !wLogic.includes(forbiddenRng) && !wPanel.includes(forbiddenRng),
      'WorldModal.tsx Wave 68 logic & JSX have 0 non-seeded RNG calls'
    );
    check(
      wPanel.includes('flex-col sm:flex-row') &&
        wPanel.includes('min-w-0') &&
        wPanel.includes('break-words') &&
        wPanel.includes('grid-cols-1'),
      'wave68-cross-dlc-boss-panel enforces flex-col sm:flex-row, min-w-0, break-words & grid-cols-1'
    );
    const wButtons = extractJsxButtonOpenTags(wPanel);
    check(wButtons.length >= 8, `Audited all ${wButtons.length} buttons in wave68-cross-dlc-boss-panel`);
    for (let i = 0; i < wButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(wButtons[i]),
        `wave68-cross-dlc-boss-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        wButtons[i].includes('disabled:text-slate-400') &&
          wButtons[i].includes('disabled:bg-slate-800/80') &&
          wButtons[i].includes('disabled:border-slate-700/80'),
        `wave68-cross-dlc-boss-panel button #${i + 1} enforces accessible disabled contrast`
      );
    }

    // Audit Wave 68 AiMindFeedPanel JSX slice
    const mPanelStart = mindSrc.indexOf('data-testid="wave68-filter-sim-minds"');
    const mPanelEnd = mindSrc.indexOf('{/* Main Content Feed */}', mPanelStart);
    check(
      mPanelStart > 0 && mPanelEnd > mPanelStart,
      'Located Wave 68 Sim Minds filter chip & section cleanly in AiMindFeedPanel.tsx'
    );
    const mPanel = mindSrc.slice(mPanelStart, mPanelEnd);
    check(
      mPanel.includes('flex-col sm:flex-row') &&
        mPanel.includes('min-w-0') &&
        mPanel.includes('break-words') &&
        mPanel.includes('min-h-[44px] min-w-[44px]'),
      'Wave 68 AiMindFeedPanel section enforces flex-col sm:flex-row, min-w-0, break-words & >= 44x44 Sim Minds chip'
    );
    const mButtons = extractJsxButtonOpenTags(mPanel);
    check(mButtons.length >= 4, `Audited all ${mButtons.length} Wave 68 buttons in AiMindFeedPanel.tsx`);
    for (let i = 0; i < mButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(mButtons[i]),
        `AiMindFeedPanel Wave 68 button #${i + 1} enforces >= 44px tap target`
      );
      check(
        mButtons[i].includes('disabled:text-slate-400'),
        `AiMindFeedPanel Wave 68 button #${i + 1} enforces disabled:text-slate-400`
      );
    }

    // Confirm all 3 Boss Chip IDs & all 4 Psycast IDs are backed by pure catalogs
    check(
      BOSS_CHIP_IDS.length === 3 &&
        BOSS_TACTICAL_PSYCAST_IDS.length === 4 &&
        Object.keys(BOSS_CHIP_CATALOG).length === 3,
      'Pure Wave 67 boss chip & psycast catalog contracts verified'
    );

    // 100% English audit on both touched files (comments stripped)
    const cleanWorld = worldSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const cleanMind = mindSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(cleanWorld), 'WorldModal.tsx remains 100% English');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(cleanMind), 'AiMindFeedPanel.tsx remains 100% English');
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 68 Track 2 Mobile Mechanoid Boss Command & Cross-DLC Synergy (WorldModal.tsx) + Free-Thinking Sim Ambitions, 4 Organic Civic Factions & Multi-Sim Proposal Debates (AiMindFeedPanel.tsx) verified (${assertions} assertions): pure zero-mutation ViewModels across all 5 wire formats & sparse/legacy states, live combat synergy via getColonistLiveCombatSynergyBreakdown, Chip Progression + paid Diabolus/Warqueen/Apocriton Summon/EMP-Adaptation/Waterskip-Stun-Skip-Berserk Psycasts/Squad+Mech Assault/Zero-Arbitrage Salvage, Court x Royalty x Ideology 3-Way Paid Schism, Void Monolith Resonance & 4-Day Psychic Ward, all 8 Sim Ambitions + 4 Civic Factions + Tension meter + live 2-4 line Endorse/Question/Oppose Debate Transcripts + atomic Approve/Defer/Veto (zero freebies, <= 850 B compact save preserving 32-char IDs), react-dom/server.browser SSR, >= 44px tap targets, flex-col sm:flex-row, disabled:text-slate-400, 100% English, 0 raw snake_case, 0 non-seeded RNG & 0 bridge imports.`,
  };
}

export const runAllTests = runWave68UiBossSimMindsTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /wave68UiBossSimMinds(?:\.test)?\.(?:ts|mjs|js)$/.test(path.resolve(process.argv[1]))
) {
  const res = runWave68UiBossSimMindsTests();
  console.log(`PASS wave68UiBossSimMinds (${res.assertions} assertions): ${res.summary}`);
  process.exit(0);
}
