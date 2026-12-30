import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  ResearchTradeModal,
  WAVE66_BIOTECH_MAX_PERSIST_BYTES,
  buildWave66BiotechXenoViewModel,
  executeWave66AssembleXenogerm,
  executeWave66AtomizeWastepacks,
  executeWave66ExtractGene,
  executeWave66GestateCombatMech,
  executeWave66ImplantXenogerm,
} from '../src/components/ResearchTradeModal';
import {
  CivicDynastyTab,
  WAVE66_IDEOLOGY_MAX_PERSIST_BYTES,
  buildWave66IdeologyPreceptsViewModel,
  executeWave66EnshrineRelic,
  executeWave66HostAltarRitual,
  executeWave66LaunchRelicExpedition,
  executeWave66MoralConversion,
} from '../src/components/CivicDynastyTab';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ATOMIZER_POWER_W,
  BIOTECH_GENE_CATALOG,
  BIOTECH_GENE_IDS,
  COMBAT_MECH_CATALOG,
  COMBAT_MECH_TYPE_IDS,
  GENES_REGROWING_DAYS,
  IMPLANTATION_MEDICINE_COST,
  XENOGERM_COMA_DAYS,
  assembleXenogerm,
  assignMechanitor,
  configureWastepackFreezer,
  createBiotechXenogeneticsState,
  deserializeBiotechXenogeneticsFromSave,
  extractColonistGene,
  gestateCombatMech,
  installBandNode,
  purchaseGenepack,
  registerBiotechColonist,
  serializeBiotechXenogeneticsForSave,
  stepBiotechXenogeneticsDaily,
  type RimworldBiotechXenogeneticsState,
} from '../src/game/systems/rimworldBiotechXenogenetics';
import {
  MORAL_CONVERSION_COOLDOWN_DAYS,
  PRECEPT_IDS,
  RELIC_RECOVERY_MEALS_COST,
  RELIC_RECOVERY_SILVER_COST,
  RITUAL_CATALOG,
  RITUAL_COOLDOWN_DAYS,
  RITUAL_IDS,
  SACRED_RELIC_CATALOG,
  SACRED_RELIC_IDS,
  advanceRelicInvestigation,
  assignMoralGuide,
  configureAltarSanctuary,
  createIdeologyPreceptsState,
  deserializeIdeologyPreceptsFromSave,
  enshrineSacredRelic,
  recoverSacredRelic,
  registerIdeologyColonist,
  serializeIdeologyPreceptsForSave,
  type RimworldIdeologyPreceptsState,
} from '../src/game/systems/rimworldIdeologyPrecepts';
import type { GameState } from '../src/game/types';

export interface Wave66UiBiotechIdeoTestReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

type Wave66TestState = GameState & {
  livingExpansion?: {
    biotechXeno?: unknown;
    ideologyPrecepts?: unknown;
    [key: string]: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|kapal|bintang|tutup|suasana|alasan|kelaparan|warga|bahaya|tidur|makan|muat|bantuan|perintah|kampung)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:very_fast_runner|super_immune|great_shooting|psychic_hypersensitive|fire_spew|cold_super_tolerance|heat_super_tolerance|slow_study|genepack_common|genepack_rare|basic_subcore|standard_subcore|high_subcore|flesh_purity|tree_connection|high_life|void_worship|bionics_stance|raiding_stance|research_speed|mining_yield|tree_cutting|darkness_comfort|charity_stance|slavery_stance|feast_expectation|combat_fervor|anomaly_study|execution_stance|justified_only|slightly_impressive|very_impressive|unbelievably_impressive|lantern_festival|duel_gladiator|conversion_ceremony|funeral_remembrance|relic_veneration|solar_chalice|archon_codex|hearthstone_crown|location_revealed|completed_quest|ancient_vault|raid_intel|monolith_archive|raw_food)\b/;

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

function makeWave66TestColony(
  seed = 660201,
  day = 18,
  opts: { powered?: boolean } = {}
): Wave66TestState {
  const s = runWithClock({ rng: seed, sequence: 6602, remainder: 0 }, () =>
    createInitialGameState(
      'Helios Sanctuary',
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
  ) as Wave66TestState;

  s.day = day;
  s.hour = 12;
  s.gameTime = day * SECONDS_PER_DAY;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: (day + 3) * SECONDS_PER_DAY };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');

  const ids = [
    'col-6602-aria-chen-000001',
    'col-6602-devon-holt-00002',
    'col-6602-mira-solis-00003',
    'col-6602-kieran-vale-0004',
  ];
  const names = ['Aria Chen', 'Devon Holt', 'Mira Solis', 'Kieran Vale'];
  while (s.pawns.length < 4 && s.pawns.length > 0) {
    const base = s.pawns[0];
    s.pawns.push({
      ...base,
      id: ids[s.pawns.length] ?? `col-6602-extra-${s.pawns.length + 1}`,
      name: names[s.pawns.length] ?? `Settler ${s.pawns.length + 1}`,
      skills: { ...base.skills },
      roles: { ...base.roles },
      thoughts: [],
      memories: [],
    });
  }

  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.id = ids[i] ?? `col-6602-pawn-${i + 1}`;
    p.name = names[i] ?? p.name;
    p.dead = false;
    p.downed = false;
    p.isYouth = false;
    p.awayOnExpeditionId = undefined;
    p.hp = p.maxHp || 100;
    p.mood = 76;
    p.joy = 74;
    p.age = 27 + i * 4;
    p.skills.shooting = 12;
    p.skills.melee = 10;
    p.skills.construction = 11;
    p.skills.intellectual = 12;
    p.skills.medical = 11;
    p.weapon = 'rifle';
    p.hasArmor = true;
  }

  Object.assign(s.resources, {
    wood: 600,
    stone: 400,
    steel: 950,
    raw_food: 160,
    meal: 140,
    medicine: 18,
    silver: 4200,
    component: 36,
    chemfuel: 90,
  });

  if (opts.powered && s.tiles?.[6]?.[6]) {
    s.tiles[6][6].structure = { type: 'geothermal_generator', hp: 200, maxHp: 200 };
    s.tiles[6][7].structure = { type: 'research_bench', hp: 140, maxHp: 140 };
  }

  return s;
}

function seedRichBiotechState(
  state: Wave66TestState,
  opts: {
    regrowing?: boolean;
    inComa?: boolean;
    polluted?: boolean;
  } = {}
): RimworldBiotechXenogeneticsState {
  const [p0, p1, p2] = state.pawns;
  let bio = createBiotechXenogeneticsState({
    seed: 6603,
    day: state.day,
    freezerCapacity: 10,
    freezerPowered: !opts.polluted,
    freezerTempC: opts.polluted ? 16 : -12,
    stockpile: {
      steel: 950,
      components: 36,
      medicine: 18,
      silver: 4200,
      mechlinks: 2,
      basicSubcores: 3,
      standardSubcores: 3,
      highSubcores: 2,
    },
  });

  bio = registerBiotechColonist(bio, {
    id: p0.id,
    name: p0.name,
    xenotypeName: 'Hussar Vanguard',
    endogenes: ['robust', 'great_shooting', 'slow_study'],
    isMechanitor: false,
  }).state;
  bio = registerBiotechColonist(bio, {
    id: p1.id,
    name: p1.name,
    xenotypeName: 'Imp Mechanitor',
    endogenes: ['fire_spew', 'heat_super_tolerance', 'darkvision'],
    isMechanitor: false,
  }).state;
  bio = registerBiotechColonist(bio, {
    id: p2.id,
    name: p2.name,
    xenotypeName: 'Baseliner',
    endogenes: [],
  }).state;

  // Assign p1 as Tier 2 Mechanitor with 2 Band Nodes -> 6 + 3 + 6 = 15 BW
  bio = assignMechanitor(bio, { colonistId: p1.id, mechlinkTier: 2, consumeMechlinkItem: true }).state;
  bio = installBandNode(bio, { mechanitorId: p1.id, count: 2, availablePowerW: 900 }).state;

  // Stock genepacks & assemble a ready Xenogerm
  const gp1 = purchaseGenepack(bio, { geneIds: ['robust'] });
  bio = gp1.state;
  const gp2 = purchaseGenepack(bio, { geneIds: ['super_immune'] });
  bio = gp2.state;
  const gp3 = purchaseGenepack(bio, { geneIds: ['sleepy'] });
  bio = gp3.state;

  if (gp1.result.genepack && gp3.result.genepack) {
    bio = assembleXenogerm(bio, {
      name: 'Sentinel Strain',
      genepackIds: [gp1.result.genepack.id, gp3.result.genepack.id],
      assemblerPowered: true,
      availablePowerW: 1000,
      workPointsProvided: 600,
    }).state;
  }

  // Gestate a Militor so used/max BW is live
  bio = gestateCombatMech(bio, {
    mechanitorId: p1.id,
    mechType: 'militor',
    mechName: 'Aegis Militor',
    gestatorPowered: true,
    availablePowerW: 1000,
  }).state;

  if (opts.regrowing) {
    bio = extractColonistGene(bio, {
      colonistId: p0.id,
      targetGeneId: 'robust',
      extractorPowered: true,
      availablePowerW: 800,
    }).state;
  }

  if (opts.inComa) {
    const col2 = bio.colonists.find((c) => c.id === p2.id);
    if (col2) {
      col2.implantationComaDays = XENOGERM_COMA_DAYS;
      col2.xenotypeName = 'Frost Sentinel';
      col2.xenogenes = ['cold_super_tolerance'];
    }
  }

  if (opts.polluted) {
    bio = configureWastepackFreezer(bio, { freezerCapacity: 4, freezerPowered: false, freezerTempC: 18 });
    bio.wastepacksStored = 12;
    bio.tilePollutionPct = 58;
    bio.pollutedTileCount = 24;
    bio.colonyToxicBuildupPct = 34;
    bio.toxicFalloutActive = true;
    bio.pollutionMoodPenalty = -10;
    bio = stepBiotechXenogeneticsDaily(bio, { days: 1, freezerPowered: false, freezerTempC: 18 }).state;
  }

  return bio;
}

function seedRichIdeologyState(
  state: Wave66TestState,
  opts: {
    memes?: Array<'transhumanist' | 'flesh_purity' | 'tunneler' | 'raider' | 'collectivist' | 'tree_connection' | 'high_life' | 'void_worship'>;
    enshrineOne?: boolean;
    revealSolar?: boolean;
    recoverArchon?: boolean;
    hasAltar?: boolean;
  } = {}
): RimworldIdeologyPreceptsState {
  const [p0, p1, p2, p3] = state.pawns;
  let ideo = createIdeologyPreceptsState({
    seed: 6604,
    day: state.day,
    creedId: 'creed_solar_vanguard',
    creedName: 'Solar Vanguard',
    memes: opts.memes ?? ['transhumanist', 'tunneler', 'void_worship'],
    altar: {
      hasAltar: opts.hasAltar ?? true,
      hasIdeogram: true,
      roomTier: 'very_impressive',
      reliquarySlots: 3,
    },
    festivalStockpile: {
      meals: 40,
      wood: 200,
      silver: 400,
      teaBrew: 6,
    },
  });

  ideo = registerIdeologyColonist(ideo, {
    id: p0.id,
    name: p0.name,
    creedId: ideo.creed.id,
    creedName: ideo.creed.name,
    certaintyPct: 92,
  });
  ideo = registerIdeologyColonist(ideo, {
    id: p1.id,
    name: p1.name,
    creedId: ideo.creed.id,
    creedName: ideo.creed.name,
    certaintyPct: 84,
  });
  ideo = registerIdeologyColonist(ideo, {
    id: p2.id,
    name: p2.name,
    creedId: 'creed_iron_nomads',
    creedName: 'Iron Nomads',
    certaintyPct: 48,
  });
  ideo = registerIdeologyColonist(ideo, {
    id: p3.id,
    name: p3.name,
    creedId: ideo.creed.id,
    creedName: ideo.creed.name,
    certaintyPct: 78,
  });

  ideo = assignMoralGuide(ideo, p0.id).state;

  if (opts.revealSolar !== false) {
    ideo = advanceRelicInvestigation(ideo, {
      relicId: 'solar_chalice',
      source: 'completed_quest',
      sourceRefId: 'quest-solar-01',
    }).state;
    ideo = advanceRelicInvestigation(ideo, {
      relicId: 'solar_chalice',
      source: 'ancient_vault',
      sourceRefId: 'vault-solar-02',
    }).state;
    ideo = advanceRelicInvestigation(ideo, {
      relicId: 'solar_chalice',
      source: 'raid_intel',
      sourceRefId: 'raid-solar-03',
    }).state;
  }

  if (opts.recoverArchon) {
    ideo = advanceRelicInvestigation(ideo, {
      relicId: 'archon_codex',
      source: 'completed_quest',
      sourceRefId: 'quest-archon-01',
    }).state;
    ideo = advanceRelicInvestigation(ideo, {
      relicId: 'archon_codex',
      source: 'ancient_vault',
      sourceRefId: 'vault-archon-02',
    }).state;
    ideo = advanceRelicInvestigation(ideo, {
      relicId: 'archon_codex',
      source: 'monolith_archive',
      sourceRefId: 'mono-archon-03',
    }).state;
    ideo = recoverSacredRelic(ideo, {
      relicId: 'archon_codex',
      expeditionPower: 95,
      availableResources: { silver: 500, meals: 40 },
    }).state;
  }

  if (opts.enshrineOne) {
    ideo = advanceRelicInvestigation(ideo, {
      relicId: 'hearthstone_crown',
      source: 'completed_quest',
      sourceRefId: 'quest-crown-01',
    }).state;
    ideo = advanceRelicInvestigation(ideo, {
      relicId: 'hearthstone_crown',
      source: 'ancient_vault',
      sourceRefId: 'vault-crown-02',
    }).state;
    ideo = advanceRelicInvestigation(ideo, {
      relicId: 'hearthstone_crown',
      source: 'raid_intel',
      sourceRefId: 'raid-crown-03',
    }).state;
    ideo = recoverSacredRelic(ideo, {
      relicId: 'hearthstone_crown',
      expeditionPower: 95,
      availableResources: { silver: 500, meals: 40 },
    }).state;
    ideo = enshrineSacredRelic(ideo, 'hearthstone_crown').state;
  }

  return ideo;
}

export function runWave66UiBiotechIdeoTests(): Wave66UiBiotechIdeoTestReport {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) {
      throw new Error(`Wave 66 UI Biotech & Ideology test failed: ${msg}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. Sparse / Legacy / Malformed State Safety, Zero Mutation & Calm SSR
  // =========================================================================
  {
    const sparse = makeWave66TestColony(660201, 4, { powered: false });
    delete sparse.livingExpansion;
    const beforeSparse = JSON.stringify(sparse);

    const bioSparseVm = buildWave66BiotechXenoViewModel(sparse);
    const ideoSparseVm = buildWave66IdeologyPreceptsViewModel(sparse);

    check(
      bioSparseVm.persistedPresent === false &&
        bioSparseVm.geneCatalog.length === 12 &&
        bioSparseVm.combatMechOptions.length === 4 &&
        bioSparseVm.totalUsedBandwidth === 0 &&
        bioSparseVm.totalMaxBandwidth === 0 &&
        bioSparseVm.pollution.wastepacksStored === 0 &&
        bioSparseVm.gridPowered === false &&
        !bioSparseVm.pollution.canAtomize,
      'Sparse legacy Biotech ViewModel cleanly exposes 12 genes, 4 combat mechs, 0/0 BW and unpowered guard'
    );
    check(
      ideoSparseVm.persistedPresent === false &&
        ideoSparseVm.activeMemeCount >= 1 &&
        ideoSparseVm.activeMemeCount <= 3 &&
        ideoSparseVm.preceptBadges.length === PRECEPT_IDS.length &&
        ideoSparseVm.rituals.length === 5 &&
        ideoSparseVm.relics.length === 3 &&
        ideoSparseVm.relics.every((r) => r.cluesFound === 0 && !r.canLaunchExpedition && !r.canEnshrine),
      'Sparse legacy Ideology ViewModel cleanly exposes active memes (<=3), 12 precepts, 5 rituals & 3 relics'
    );

    const sparseResearchHtml = renderToStaticMarkup(
      React.createElement(ResearchTradeModal, {
        state: sparse,
        initialTab: 'research',
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const sparseCivicHtml = renderToStaticMarkup(React.createElement(CivicDynastyTab, { s: sparse }));
    const afterSparse = JSON.stringify(sparse);

    check(beforeSparse === afterSparse, 'Sparse ViewModels + SSR perform ZERO mutation on GameState');

    const sparseResearchText = stripTags(sparseResearchHtml);
    const sparseCivicText = stripTags(sparseCivicHtml);

    check(
      sparseResearchHtml.includes('data-testid="wave66-biotech-xeno-panel"') &&
        sparseResearchText.includes('Biotech Xenogenetics & Combat Mechanitor Lab') &&
        sparseResearchText.includes('12 Heritable Genes') &&
        sparseResearchText.includes('400W Gene Extractor') &&
        sparseResearchText.includes('Atomize Wastepacks (800W)'),
      'Sparse ResearchTradeModal SSR renders wave66-biotech-xeno-panel with key headers & controls'
    );
    check(
      sparseCivicHtml.includes('data-testid="wave66-ideology-precepts-panel"') &&
        sparseCivicText.includes('Ideoligion Memes, Altar Rituals & Sacred Relics Sanctuary') &&
        sparseCivicText.includes('Transhumanist') &&
        sparseCivicText.includes('Flesh Purity') &&
        sparseCivicText.includes('Sky Lantern Festival') &&
        sparseCivicText.includes('Gladiator Duel') &&
        sparseCivicText.includes('Conversion Ceremony') &&
        sparseCivicText.includes('Funeral Remembrance') &&
        sparseCivicText.includes('Relic Veneration'),
      'Sparse CivicDynastyTab SSR renders wave66-ideology-precepts-panel with memes, conflict rule & all 5 rituals'
    );
    check(
      !sparseResearchText.includes('NaN') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(sparseResearchText) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(sparseResearchText),
      'Sparse ResearchTradeModal SSR has 0 NaN, 0 raw snake_case & 100% English'
    );
    check(
      !sparseCivicText.includes('NaN') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(sparseCivicText) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(sparseCivicText),
      'Sparse CivicDynastyTab SSR has 0 NaN, 0 raw snake_case & 100% English'
    );

    // Malformed payloads degrade gracefully with zero throw and zero mutation
    for (const bad of ['', '{broken', 123, [], {}] as unknown[]) {
      const badState = makeWave66TestColony(660202, 5);
      badState.livingExpansion = { biotechXeno: bad, ideologyPrecepts: bad };
      const snap = JSON.stringify(badState);
      const bvm = buildWave66BiotechXenoViewModel(badState);
      const ivm = buildWave66IdeologyPreceptsViewModel(badState);
      check(
        bvm.persistedPresent === false &&
          ivm.persistedPresent === false &&
          bvm.geneCatalog.length === 12 &&
          ivm.rituals.length === 5 &&
          JSON.stringify(badState) === snap,
        `Malformed payload (${typeof bad}) safely falls back with ZERO mutation`
      );
    }
  }

  // =========================================================================
  // 2. All 5 Wire Formats Parity (Biotech & Ideology) + Zero Mutation
  // =========================================================================
  {
    const base = makeWave66TestColony(660210, 20, { powered: true });
    const fullBio = seedRichBiotechState(base, { regrowing: true, inComa: true, polluted: false });
    const bioJsonStr = serializeBiotechXenogeneticsForSave(fullBio);
    const bioCompactObj = JSON.parse(bioJsonStr) as Record<string, unknown>;

    const bioFormats: Array<[string, unknown]> = [
      ['compact object', bioCompactObj],
      ['{ p: string } wrapper', { p: bioJsonStr, ld: 20 }],
      ['{ p: object } wrapper', { p: bioCompactObj, ld: 20 }],
      ['JSON string', bioJsonStr],
      ['full state', fullBio],
    ];
    for (const [label, wire] of bioFormats) {
      const st = makeWave66TestColony(660210, 20, { powered: true });
      st.livingExpansion = { biotechXeno: wire };
      const snap = JSON.stringify(st);
      const vm = buildWave66BiotechXenoViewModel(st);
      check(
        vm.persistedPresent === true &&
          vm.genepacks.length === fullBio.genepacks.length &&
          vm.xenogerms.length === fullBio.xenogerms.length &&
          vm.activeMechs.length === fullBio.mechs.length &&
          vm.totalUsedBandwidth === 1 &&
          vm.totalMaxBandwidth === 15 &&
          vm.colonists.some((c) => c.lethalReExtractWarning) &&
          vm.colonists.some((c) => c.incapacitatedByComa) &&
          JSON.stringify(st) === snap,
        `Biotech wire format [${label}] decodes accurately with ZERO mutation`
      );
    }

    const fullIdeo = seedRichIdeologyState(base, {
      memes: ['transhumanist', 'tunneler', 'void_worship'],
      enshrineOne: true,
      revealSolar: true,
      recoverArchon: true,
    });
    const ideoJsonStr = serializeIdeologyPreceptsForSave(fullIdeo);
    const ideoCompactObj = JSON.parse(ideoJsonStr) as Record<string, unknown>;

    const ideoFormats: Array<[string, unknown]> = [
      ['compact object', ideoCompactObj],
      ['{ p: string } wrapper', { p: ideoJsonStr, ld: 20 }],
      ['{ p: object } wrapper', { p: ideoCompactObj, ld: 20 }],
      ['JSON string', ideoJsonStr],
      ['full state', fullIdeo],
    ];
    for (const [label, wire] of ideoFormats) {
      const st = makeWave66TestColony(660210, 20, { powered: true });
      st.livingExpansion = { ideologyPrecepts: wire };
      const snap = JSON.stringify(st);
      const vm = buildWave66IdeologyPreceptsViewModel(st);
      check(
        vm.persistedPresent === true &&
          vm.creedName === 'Solar Vanguard' &&
          vm.activeMemeCount === 3 &&
          vm.hasTranshumanistActive === true &&
          vm.hasFleshPurityActive === false &&
          vm.moralGuideId === st.pawns[0].id &&
          vm.dissenterCount === 1 &&
          vm.enshrinedRelicCount === 1 &&
          vm.enshrinedRitualBonusPct === 10 &&
          vm.relics.find((r) => r.id === 'solar_chalice')?.cluesFound === 3 &&
          vm.relics.find((r) => r.id === 'archon_codex')?.status === 'recovered' &&
          vm.relics.find((r) => r.id === 'hearthstone_crown')?.status === 'enshrined' &&
          JSON.stringify(st) === snap,
        `Ideology wire format [${label}] decodes accurately with ZERO mutation`
      );
    }
  }

  // =========================================================================
  // 3. Rich Xenogenetics, Combat Mechs & Toxic Pollution SSR (ResearchTradeModal)
  // =========================================================================
  {
    const richBioColony = makeWave66TestColony(660220, 22, { powered: true });
    const bio = seedRichBiotechState(richBioColony, {
      regrowing: true,
      inComa: true,
      polluted: true,
    });
    richBioColony.livingExpansion = {
      biotechXeno: JSON.parse(serializeBiotechXenogeneticsForSave(bio)),
    };
    const beforeRich = JSON.stringify(richBioColony);
    const vm = buildWave66BiotechXenoViewModel(richBioColony);
    const html = renderToStaticMarkup(
      React.createElement(ResearchTradeModal, {
        state: richBioColony,
        initialTab: 'research',
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const afterRich = JSON.stringify(richBioColony);
    const text = stripTags(html);

    check(beforeRich === afterRich, 'Rich Biotech ResearchTradeModal SSR performs ZERO mutation');
    check(
      vm.gridPowered === true &&
        vm.availablePowerW >= ATOMIZER_POWER_W &&
        vm.pollution.toxicFalloutActive === true &&
        vm.pollution.canAtomize === true,
      'Geothermal-powered colony satisfies 800W Atomizer & shows active Toxic Fallout'
    );

    // Every one of the 12 Heritable Genes appears cleanly in SSR
    for (const gid of BIOTECH_GENE_IDS) {
      check(
        html.includes(`data-testid="wave66-gene-card-${gid.replace(/_/g, '-')}"`) &&
          text.includes(BIOTECH_GENE_CATALOG[gid].label),
        `Biotech SSR renders heritable gene "${BIOTECH_GENE_CATALOG[gid].label}"`
      );
    }

    // Every one of the 4 Combat Mechs appears cleanly in SSR
    for (const mid of COMBAT_MECH_TYPE_IDS) {
      check(
        html.includes(`data-testid="wave66-gestate-mech-btn-${mid}"`) &&
          text.includes(COMBAT_MECH_CATALOG[mid].label),
        `Biotech SSR renders Combat Mech option "${COMBAT_MECH_CATALOG[mid].label}"`
      );
    }

    check(
      html.includes(`data-testid="wave66-lethal-warning-${richBioColony.pawns[0].id}"`) &&
        text.includes('LETHAL RISK') &&
        text.includes('Extract Gene (LETHAL'),
      'Biotech SSR renders clear lethal warning banner & button when Genes Regrowing is active'
    );
    check(
      html.includes(`data-testid="wave66-coma-badge-${richBioColony.pawns[2].id}"`) &&
        text.includes('Xenogerm Implantation Coma') &&
        text.includes('2-Day Implantation Coma Notice'),
      'Biotech SSR renders Xenogerm Implantation Coma badge & 2-day coma notice'
    );
    check(
      text.includes('225% Hunger') &&
        text.includes('50% Hunger') &&
        text.includes('Bandwidth 1/15 BW') &&
        text.includes('Sentinel Strain') &&
        text.includes('Heavily Polluted') &&
        text.includes('Atomize Wastepacks (800W)'),
      'Biotech SSR renders metabolic hunger range, Mechanitor bandwidth, xenogerm, pollution & 800W Atomizer'
    );
    check(
      !text.includes('NaN') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(text) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(text),
      'Rich Biotech SSR has 0 NaN, 0 raw snake_case & 100% English'
    );
  }

  // =========================================================================
  // 4. Atomic Paid Biotech Actions, Shortfall Guards, Lethal Re-Extraction,
  //    2-Day Coma, All 4 Combat Mechs, 800W Atomizer & <= 850 B Persistence
  // =========================================================================
  {
    const col = makeWave66TestColony(660230, 20, { powered: true });
    const [p0, p1, p2] = col.pawns;
    check(p0.id.length >= 24 && p0.id.length <= 32, `Biotech test pawn ID preserves full length (${p0.id})`);

    const bioSeed = seedRichBiotechState(col, { regrowing: false, inComa: false, polluted: false });
    col.livingExpansion = {
      biotechXeno: JSON.parse(serializeBiotechXenogeneticsForSave(bioSeed)),
    };

    // 4a. Unpowered Gene Extractor rejected with ZERO mutation
    const unpowSnap = JSON.stringify(col);
    const unpowExtract = executeWave66ExtractGene(col, p0.id, { availablePowerW: 300 });
    check(
      !unpowExtract.ok && unpowExtract.code === 'insufficient_power' && JSON.stringify(col) === unpowSnap,
      'executeWave66ExtractGene rejects < 400W power with ZERO mutation'
    );

    // 4b. Baseliner extraction rejected with ZERO mutation
    const baseSnap = JSON.stringify(col);
    const baseExtract = executeWave66ExtractGene(col, p2.id);
    check(
      !baseExtract.ok && JSON.stringify(col) === baseSnap,
      'executeWave66ExtractGene rejects Baseliner with no specialized genes (ZERO mutation)'
    );

    // 4c. First powered extraction succeeds, sets 4-day Genes Regrowing & persists <= 850 B
    const ext1 = executeWave66ExtractGene(col, p0.id, { targetGeneId: 'great_shooting' });
    check(
      ext1.ok &&
        ext1.lethal === false &&
        ext1.colonistDied === false &&
        ext1.genesRegrowingDays === GENES_REGROWING_DAYS &&
        ext1.extractedGeneLabels.includes('Great Shooting') &&
        ext1.persistedBytes > 0 &&
        ext1.persistedBytes <= WAVE66_BIOTECH_MAX_PERSIST_BYTES,
      `First powered Extract Gene succeeds, sets ${GENES_REGROWING_DAYS}d regrowing & persists <= 850 B (${ext1.persistedBytes} B)`
    );

    // 4d. Second extraction while Genes Regrowing is authentic LETHAL fatality!
    const ext2 = executeWave66ExtractGene(col, p0.id, { targetGeneId: 'robust' });
    check(
      ext2.ok &&
        ext2.lethal === true &&
        ext2.colonistDied === true &&
        p0.dead === true &&
        ext2.persistedBytes <= WAVE66_BIOTECH_MAX_PERSIST_BYTES,
      `Second extraction while regrowing triggers authentic LETHAL fatality & persists <= 850 B (${ext2.persistedBytes} B)`
    );

    // 4e. Assemble Xenogerm shortfall guard (Steel/Components -> ZERO mutation)
    const savedSteel = col.resources.steel;
    col.resources.steel = 5;
    const vmNow = buildWave66BiotechXenoViewModel(col);
    const poorAsmSnap = JSON.stringify(col);
    const poorAsm = executeWave66AssembleXenogerm(col, vmNow.defaultAssemblePackIds, {
      name: 'Alpha Vanguard',
    });
    check(
      !poorAsm.ok && poorAsm.code === 'insufficient_resources' && JSON.stringify(col) === poorAsmSnap,
      'executeWave66AssembleXenogerm rejects Steel shortfall with ZERO mutation'
    );
    col.resources.steel = savedSteel;

    // 4f. Assemble Xenogerm below -5 metabolic floor rejected with ZERO mutation
    const bioForFloor = deserializeBiotechXenogeneticsFromSave(col.livingExpansion?.biotechXeno);
    const extra1 = purchaseGenepack(bioForFloor, { geneIds: ['very_fast_runner', 'fire_spew', 'robust'] }); // -3 -2 -2 = -7 < -5!
    col.livingExpansion = { biotechXeno: JSON.parse(serializeBiotechXenogeneticsForSave(extra1.state)) };
    const badPackId = extra1.result.genepack!.id;
    const floorSnap = JSON.stringify(col);
    const floorReject = executeWave66AssembleXenogerm(col, [badPackId], {
      name: 'Impossible Strain',
      geneProcessors: 4,
    });
    check(
      !floorReject.ok && floorReject.code === 'metabolism_floor' && JSON.stringify(col) === floorSnap,
      'executeWave66AssembleXenogerm rejects < -5 metabolism with ZERO mutation'
    );

    // 4g. Valid paid Xenogerm Assembly deducts real Steel & Components and persists <= 850 B
    const steelBeforeAsm = col.resources.steel;
    const compBeforeAsm = col.resources.component ?? 0;
    const asmPackIds = buildWave66BiotechXenoViewModel(col).defaultAssemblePackIds;
    const asmRes = executeWave66AssembleXenogerm(col, asmPackIds, { name: 'Aegis Strain' });
    check(
      asmRes.ok &&
        asmRes.xenogermId !== null &&
        asmRes.steelSpent > 0 &&
        asmRes.componentsSpent > 0 &&
        col.resources.steel === steelBeforeAsm - asmRes.steelSpent &&
        (col.resources.component ?? 0) === compBeforeAsm - asmRes.componentsSpent &&
        asmRes.persistedBytes <= WAVE66_BIOTECH_MAX_PERSIST_BYTES,
      `executeWave66AssembleXenogerm deducts ${asmRes.steelSpent} Steel & ${asmRes.componentsSpent} Comp and persists <= 850 B (${asmRes.persistedBytes} B)`
    );

    // 4h. Implant Xenogerm medicine shortfall rejected with ZERO mutation
    const savedMed = col.resources.medicine;
    col.resources.medicine = 0;
    const noMedSnap = JSON.stringify(col);
    const noMedRes = executeWave66ImplantXenogerm(col, p2.id, asmRes.xenogermId!);
    check(
      !noMedRes.ok && noMedRes.code === 'insufficient_medicine' && JSON.stringify(col) === noMedSnap,
      'executeWave66ImplantXenogerm rejects 0 Medicine with ZERO mutation'
    );
    col.resources.medicine = savedMed;

    // 4i. Valid paid Xenogerm Implantation deducts 1 Medicine & induces 2-day Coma
    const impRes = executeWave66ImplantXenogerm(col, p2.id, asmRes.xenogermId!);
    check(
      impRes.ok &&
        impRes.medicineSpent === IMPLANTATION_MEDICINE_COST &&
        col.resources.medicine === savedMed - IMPLANTATION_MEDICINE_COST &&
        impRes.implantationComaDays === XENOGERM_COMA_DAYS &&
        impRes.persistedBytes <= WAVE66_BIOTECH_MAX_PERSIST_BYTES,
      `executeWave66ImplantXenogerm deducts 1 Medicine, triggers ${XENOGERM_COMA_DAYS}d coma & persists <= 850 B (${impRes.persistedBytes} B)`
    );
    const reloadAfterImp = deserializeBiotechXenogeneticsFromSave(col.livingExpansion?.biotechXeno);
    check(
      reloadAfterImp.colonists.some((c) => c.id === p2.id && c.implantationComaDays === XENOGERM_COMA_DAYS),
      'Full 25-char colonist ID & 2-day coma survive compact persistence intact'
    );

    // 4j. Gestate all 4 Combat Mechs (Militor, Scorcher, Tunneler, Diabolus) + Shortfall & Bandwidth Guards
    const mechColony = makeWave66TestColony(660235, 21, { powered: true });
    mechColony.resources.steel = 1200;
    mechColony.resources.component = 40;
    const mechBio = seedRichBiotechState(mechColony); // p1 has 15 BW (1 used by Aegis Militor -> 14 BW free; 1+2+3+4 = 10 BW fits all 4!)
    mechColony.livingExpansion = {
      biotechXeno: JSON.parse(serializeBiotechXenogeneticsForSave(mechBio)),
    };

    // Shortfall check on Diabolus
    mechColony.resources.steel = 20;
    const poorMechSnap = JSON.stringify(mechColony);
    const poorDiabolus = executeWave66GestateCombatMech(mechColony, 'diabolus');
    check(
      !poorDiabolus.ok &&
        poorDiabolus.code === 'insufficient_resources' &&
        JSON.stringify(mechColony) === poorMechSnap,
      'executeWave66GestateCombatMech rejects Steel shortfall with ZERO mutation'
    );
    mechColony.resources.steel = 1200;

    for (const mechType of COMBAT_MECH_TYPE_IDS) {
      const spec = COMBAT_MECH_CATALOG[mechType];
      const stBefore = mechColony.resources.steel;
      const cpBefore = mechColony.resources.component ?? 0;
      const gRes = executeWave66GestateCombatMech(mechColony, mechType);
      check(
        gRes.ok &&
          gRes.mechType === mechType &&
          gRes.steelSpent === spec.steelCost &&
          gRes.componentsSpent === spec.componentCost &&
          gRes.subcoreSpent === spec.subcoreTier &&
          gRes.wastepacksGenerated === spec.gestationWastepacks &&
          mechColony.resources.steel === stBefore - spec.steelCost &&
          (mechColony.resources.component ?? 0) === cpBefore - spec.componentCost &&
          gRes.persistedBytes <= WAVE66_BIOTECH_MAX_PERSIST_BYTES,
        `Gestated ${spec.label} (-${spec.steelCost} Steel, -${spec.componentCost} Comp, +${spec.gestationWastepacks} Wastepacks) & persisted <= 850 B (${gRes.persistedBytes} B)`
      );
    }

    // Bandwidth cap guard: remaining free BW is 15 - (1 + 1 + 2 + 3 + 4) = 4 BW; gestate another Diabolus -> 15/15, then Militor must fail!
    const diabolus2 = executeWave66GestateCombatMech(mechColony, 'diabolus');
    check(diabolus2.ok && diabolus2.usedBandwidth === 15 && diabolus2.totalBandwidth === 15, 'Second Diabolus fills Mechanitor to 15/15 BW');
    const bwFullSnap = JSON.stringify(mechColony);
    const bwBlocked = executeWave66GestateCombatMech(mechColony, 'militor');
    check(
      !bwBlocked.ok && bwBlocked.code === 'insufficient_bandwidth' && JSON.stringify(mechColony) === bwFullSnap,
      'executeWave66GestateCombatMech blocks exceeding Mechanitor Bandwidth with ZERO mutation'
    );

    // 4k. Wastepack Atomizer (800W) unpowered guard & powered execution
    const unpowAtomSnap = JSON.stringify(mechColony);
    const unpowAtom = executeWave66AtomizeWastepacks(mechColony, { availablePowerW: 500 });
    check(
      !unpowAtom.ok && unpowAtom.code === 'insufficient_power' && JSON.stringify(mechColony) === unpowAtomSnap,
      'executeWave66AtomizeWastepacks rejects < 800W power with ZERO mutation'
    );

    const wpBefore = buildWave66BiotechXenoViewModel(mechColony).pollution.wastepacksStored;
    const atomRes = executeWave66AtomizeWastepacks(mechColony, { count: 4 });
    check(
      atomRes.ok &&
        atomRes.atomizedCount === 4 &&
        atomRes.wastepacksRemaining === wpBefore - 4 &&
        atomRes.persistedBytes <= WAVE66_BIOTECH_MAX_PERSIST_BYTES,
      `executeWave66AtomizeWastepacks cleanly atomized 4 packs (${wpBefore} -> ${atomRes.wastepacksRemaining}) & persisted <= 850 B (${atomRes.persistedBytes} B)`
    );

    // 4l. 10-colonist 32-char ID stress test still compresses <= 850 B with protected ID intact
    const stressBioColony = makeWave66TestColony(660239, 25, { powered: true });
    let stressBio = createBiotechXenogeneticsState({
      seed: 6699,
      day: 25,
      stockpile: { steel: 800, components: 30, medicine: 10, silver: 2000, mechlinks: 1, basicSubcores: 2 },
    });
    const protectedId = 'col-stress-biotech-32char-000001';
    for (let i = 0; i < 10; i += 1) {
      const cid = i === 0 ? protectedId : `col-stress-biotech-32char-0000${String(i + 1).padStart(2, '0')}`;
      stressBio = registerBiotechColonist(stressBio, {
        id: cid,
        name: `Geneticist Colonist ${i + 1}`,
        xenotypeName: 'Custom Vanguard',
        endogenes: ['robust', 'darkvision'],
      }).state;
    }
    stressBioColony.livingExpansion = { biotechXeno: stressBio };
    const stressExt = executeWave66ExtractGene(stressBioColony, protectedId);
    const stressReload = deserializeBiotechXenogeneticsFromSave(stressBioColony.livingExpansion?.biotechXeno);
    check(
      stressExt.ok &&
        stressExt.persistedBytes <= WAVE66_BIOTECH_MAX_PERSIST_BYTES &&
        utf8Bytes(JSON.stringify(stressBioColony.livingExpansion?.biotechXeno)) <= WAVE66_BIOTECH_MAX_PERSIST_BYTES &&
        stressReload.colonists.some((c) => c.id === protectedId),
      `10-colonist 32-char Biotech stress payload trims <= 850 B (${stressExt.persistedBytes} B) while preserving protected 32-char ID`
    );
  }

  // =========================================================================
  // 5. Rich Deep Ideology, Altar Rituals & Sacred Relics SSR (CivicDynastyTab)
  // =========================================================================
  {
    const richIdeoColony = makeWave66TestColony(660240, 22, { powered: true });
    const ideo = seedRichIdeologyState(richIdeoColony, {
      memes: ['transhumanist', 'tunneler', 'void_worship'],
      enshrineOne: true,
      revealSolar: true,
      recoverArchon: true,
    });
    richIdeoColony.livingExpansion = {
      ideologyPrecepts: JSON.parse(serializeIdeologyPreceptsForSave(ideo)),
    };
    const beforeIdeoSsr = JSON.stringify(richIdeoColony);
    const html = renderToStaticMarkup(React.createElement(CivicDynastyTab, { s: richIdeoColony }));
    const afterIdeoSsr = JSON.stringify(richIdeoColony);
    const text = stripTags(html);

    check(beforeIdeoSsr === afterIdeoSsr, 'Rich Ideology CivicDynastyTab SSR performs ZERO mutation');
    check(
      html.includes('data-testid="wave66-ideology-precepts-panel"') &&
        html.includes('data-testid="wave66-meme-conflict-indicator"') &&
        text.includes('Solar Vanguard') &&
        text.includes('3/3 Memes') &&
        text.includes('Transhumanist Active') &&
        text.includes('Flesh Purity Excluded') &&
        text.includes('Tunneler') &&
        text.includes('Void Worship'),
      'Rich Ideology SSR renders creed, 3/3 active memes & Transhumanist/Flesh Purity conflict indicator'
    );
    check(
      html.includes(`data-testid="wave66-convert-colonist-btn-${richIdeoColony.pawns[2].id}"`) &&
        text.includes('Aria Chen') &&
        text.includes('Perform Moral Conversion (Mira Solis)') &&
        text.includes('48% Certainty'),
      'Rich Ideology SSR renders Moral Guide, dissenter Certainty & Perform Moral Conversion button'
    );

    // Verify all 5 Altar Rituals appear with live expected Ritual Quality %
    for (const rid of RITUAL_IDS) {
      const slug = rid.replace(/_/g, '-');
      check(
        html.includes(`data-testid="wave66-ritual-card-${slug}"`) &&
          html.includes(`data-testid="wave66-ritual-quality-${slug}"`) &&
          html.includes(`data-testid="wave66-host-ritual-btn-${slug}"`) &&
          text.includes(RITUAL_CATALOG[rid].label),
        `Rich Ideology SSR renders Altar Ritual "${RITUAL_CATALOG[rid].label}" with live quality & host CTA`
      );
    }

    // Verify all 3 Sacred Relic chains appear cleanly
    for (const relId of SACRED_RELIC_IDS) {
      const slug = relId.replace(/_/g, '-');
      check(
        html.includes(`data-testid="wave66-relic-card-${slug}"`) &&
          html.includes(`data-testid="wave66-relic-expedition-btn-${slug}"`) &&
          html.includes(`data-testid="wave66-enshrine-relic-btn-${slug}"`) &&
          text.includes(SACRED_RELIC_CATALOG[relId].label),
        `Rich Ideology SSR renders Sacred Relic "${SACRED_RELIC_CATALOG[relId].label}" with expedition & enshrine CTAs`
      );
    }
    check(
      text.includes('3/3 Clues') &&
        text.includes('Location Revealed') &&
        text.includes('Recovered') &&
        text.includes('Enshrined on Altar') &&
        text.includes('Very Impressive'),
      'Rich Ideology SSR renders 3/3 clues, Location Revealed, Recovered, Enshrined & Sanctuary tier cleanly'
    );
    check(
      !text.includes('NaN') &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(text) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(text),
      'Rich Ideology SSR has 0 NaN, 0 raw snake_case & 100% English'
    );

    // Verify Flesh Purity conflict indicator flips cleanly when Flesh Purity is active
    const fpColony = makeWave66TestColony(660241, 22);
    fpColony.livingExpansion = {
      ideologyPrecepts: JSON.parse(
        serializeIdeologyPreceptsForSave(
          seedRichIdeologyState(fpColony, { memes: ['flesh_purity', 'tree_connection'] })
        )
      ),
    };
    const fpVm = buildWave66IdeologyPreceptsViewModel(fpColony);
    check(
      fpVm.hasFleshPurityActive === true &&
        fpVm.hasTranshumanistActive === false &&
        fpVm.transhumanistFleshPurityConflictLabel.includes('Flesh Purity Active') &&
        fpVm.transhumanistFleshPurityConflictLabel.includes('Transhumanist Excluded'),
      'Flesh Purity meme flips Transhumanist/Flesh Purity conflict indicator accurately'
    );
  }

  // =========================================================================
  // 6. Atomic Paid Ideology Actions, Shortfall Guards, Cooldowns,
  //    Relic Expeditions, Enshrining & <= 850 B Persistence
  // =========================================================================
  {
    const col = makeWave66TestColony(660250, 24, { powered: true });
    const [guide, , dissenter] = col.pawns;
    const ideoSeed = seedRichIdeologyState(col, {
      memes: ['high_life', 'raider', 'collectivist'],
      enshrineOne: true,
      revealSolar: true,
      recoverArchon: false,
      hasAltar: true,
    });
    col.livingExpansion = {
      ideologyPrecepts: JSON.parse(serializeIdeologyPreceptsForSave(ideoSeed)),
    };

    // 6a. Moral Guide Conversion on adherent rejected with ZERO mutation
    const adhSnap = JSON.stringify(col);
    const adhFail = executeWave66MoralConversion(col, guide.id);
    check(!adhFail.ok && JSON.stringify(col) === adhSnap, 'Moral Conversion rejects adherent/self with ZERO mutation');

    // 6b. Moral Guide Conversion on dissenter applies 3-day cooldown & persists <= 850 B
    const convRes = executeWave66MoralConversion(col, dissenter.id, {
      guideSocialSkill: 16,
      targetStubbornnessPct: 0,
    });
    check(
      convRes.ok &&
        convRes.cooldownDaysApplied === MORAL_CONVERSION_COOLDOWN_DAYS &&
        convRes.persistedBytes > 0 &&
        convRes.persistedBytes <= WAVE66_IDEOLOGY_MAX_PERSIST_BYTES,
      `executeWave66MoralConversion executes with ${MORAL_CONVERSION_COOLDOWN_DAYS}d cooldown & persists <= 850 B (${convRes.persistedBytes} B)`
    );

    // 6c. Immediate second Moral Conversion during 3-day cooldown rejected with ZERO mutation
    const convCdSnap = JSON.stringify(col);
    const convCdFail = executeWave66MoralConversion(col, dissenter.id);
    check(
      !convCdFail.ok &&
        (convCdFail.code === 'on_cooldown' || convCdFail.code === 'conversion_rejected') &&
        JSON.stringify(col) === convCdSnap,
      'Moral Conversion enforces 3-day cooldown / post-conversion guard with ZERO mutation'
    );

    // 6d. Altar Ritual real meal, wood, silver shortfall checks (ZERO mutation on each!)
    const ritualColony = makeWave66TestColony(660251, 26, { powered: true });
    const rSeed = seedRichIdeologyState(ritualColony, {
      memes: ['high_life', 'raider', 'void_worship'],
      enshrineOne: true,
      revealSolar: true,
      recoverArchon: false,
      hasAltar: true,
    });
    ritualColony.livingExpansion = {
      ideologyPrecepts: JSON.parse(serializeIdeologyPreceptsForSave(rSeed)),
    };

    // Meal shortfall
    ritualColony.resources.meal = 1;
    const mealSnap = JSON.stringify(ritualColony);
    const mealFail = executeWave66HostAltarRitual(ritualColony, 'lantern_festival');
    check(
      !mealFail.ok && mealFail.code === 'insufficient_resources' && JSON.stringify(ritualColony) === mealSnap,
      'Host Altar Ritual rejects Meal shortfall with ZERO mutation'
    );
    ritualColony.resources.meal = 140;

    // Wood shortfall
    ritualColony.resources.wood = 5;
    const woodSnap = JSON.stringify(ritualColony);
    const woodFail = executeWave66HostAltarRitual(ritualColony, 'lantern_festival');
    check(
      !woodFail.ok && woodFail.code === 'insufficient_resources' && JSON.stringify(ritualColony) === woodSnap,
      'Host Altar Ritual rejects Wood shortfall with ZERO mutation'
    );
    ritualColony.resources.wood = 600;

    // Silver shortfall
    ritualColony.resources.silver = 5;
    const silverSnap = JSON.stringify(ritualColony);
    const silverFail = executeWave66HostAltarRitual(ritualColony, 'lantern_festival');
    check(
      !silverFail.ok && silverFail.code === 'insufficient_resources' && JSON.stringify(ritualColony) === silverSnap,
      'Host Altar Ritual rejects Silver shortfall with ZERO mutation'
    );
    ritualColony.resources.silver = 4200;

    // 6e. Execute ALL 5 Altar Rituals with real meal/wood/silver deductions & 6-day cooldown
    for (const rid of RITUAL_IDS) {
      const mBefore = ritualColony.resources.meal;
      const wBefore = ritualColony.resources.wood;
      const sBefore = ritualColony.resources.silver;
      const rRes = executeWave66HostAltarRitual(ritualColony, rid, {
        targetDissenterId: ritualColony.pawns[2].id,
      });
      check(
        rRes.ok &&
          rRes.qualityPct > 0 &&
          rRes.outcomeLabel !== null &&
          rRes.cooldownDaysApplied === RITUAL_COOLDOWN_DAYS &&
          rRes.mealsSpent > 0 &&
          rRes.woodSpent > 0 &&
          rRes.silverSpent > 0 &&
          ritualColony.resources.meal === mBefore - rRes.mealsSpent &&
          ritualColony.resources.wood === wBefore - rRes.woodSpent &&
          ritualColony.resources.silver === sBefore - rRes.silverSpent &&
          rRes.persistedBytes <= WAVE66_IDEOLOGY_MAX_PERSIST_BYTES,
        `Hosted ${RITUAL_CATALOG[rid].label} (${rRes.qualityPct}% -> ${rRes.outcomeLabel}, -${rRes.mealsSpent}m/-${rRes.woodSpent}w/-${rRes.silverSpent}s) & persisted <= 850 B (${rRes.persistedBytes} B)`
      );

      // Immediate repeat rejected on 6-day cooldown with ZERO mutation
      const cdSnap = JSON.stringify(ritualColony);
      const cdRes = executeWave66HostAltarRitual(ritualColony, rid);
      check(
        !cdRes.ok && cdRes.code === 'on_cooldown' && JSON.stringify(ritualColony) === cdSnap,
        `${RITUAL_CATALOG[rid].label} enforces 6-day cooldown with ZERO mutation`
      );
    }

    // 6f. Relic Veneration without enshrined relic rejected with ZERO mutation
    const noRelicColony = makeWave66TestColony(660252, 26);
    noRelicColony.livingExpansion = {
      ideologyPrecepts: JSON.parse(
        serializeIdeologyPreceptsForSave(
          seedRichIdeologyState(noRelicColony, { enshrineOne: false, revealSolar: true })
        )
      ),
    };
    const noRelSnap = JSON.stringify(noRelicColony);
    const noRelVen = executeWave66HostAltarRitual(noRelicColony, 'relic_veneration');
    check(
      !noRelVen.ok && noRelVen.code === 'relic_required' && JSON.stringify(noRelicColony) === noRelSnap,
      'Relic Veneration rejects when 0 Sacred Relics are enshrined (ZERO mutation)'
    );

    // 6g. Sacred Relic Expedition: incomplete clues, shortfall, guardian repulsion, recovery & enshrinement
    const incompleteSnap = JSON.stringify(noRelicColony);
    const incExp = executeWave66LaunchRelicExpedition(noRelicColony, 'archon_codex');
    check(
      !incExp.ok && incExp.code === 'clues_incomplete' && JSON.stringify(noRelicColony) === incompleteSnap,
      'Launch Relic Expedition rejects < 3/3 clues with ZERO mutation'
    );

    noRelicColony.resources.silver = RELIC_RECOVERY_SILVER_COST - 1;
    const poorRelSnap = JSON.stringify(noRelicColony);
    const poorRelExp = executeWave66LaunchRelicExpedition(noRelicColony, 'solar_chalice');
    check(
      !poorRelExp.ok &&
        poorRelExp.code === 'insufficient_resources' &&
        JSON.stringify(noRelicColony) === poorRelSnap,
      'Launch Relic Expedition rejects Silver shortfall with ZERO mutation'
    );
    noRelicColony.resources.silver = 1000;

    // Under-strength expedition repelled by unnerfed guardians (spends real supplies, relic stays unrecovered)
    const silverBeforeRepel = noRelicColony.resources.silver;
    const mealsBeforeRepel = noRelicColony.resources.meal;
    const repelRes = executeWave66LaunchRelicExpedition(noRelicColony, 'solar_chalice', {
      expeditionPower: 20,
    });
    check(
      !repelRes.ok &&
        repelRes.code === 'repelled_by_guardians' &&
        repelRes.repelledByGuardians === true &&
        noRelicColony.resources.silver === silverBeforeRepel - RELIC_RECOVERY_SILVER_COST &&
        noRelicColony.resources.meal === mealsBeforeRepel - RELIC_RECOVERY_MEALS_COST &&
        repelRes.persistedBytes <= WAVE66_IDEOLOGY_MAX_PERSIST_BYTES,
      `Under-strength Relic Expedition authentically repelled by guardians & persists <= 850 B (${repelRes.persistedBytes} B)`
    );

    // Full-strength expedition recovers Solar Chalice & awards +3 Development Points
    const silverBeforeRec = noRelicColony.resources.silver;
    const mealsBeforeRec = noRelicColony.resources.meal;
    const recRes = executeWave66LaunchRelicExpedition(noRelicColony, 'solar_chalice');
    check(
      recRes.ok &&
        recRes.recovered === true &&
        recRes.developmentPointsAwarded === 3 &&
        noRelicColony.resources.silver === silverBeforeRec - RELIC_RECOVERY_SILVER_COST &&
        noRelicColony.resources.meal === mealsBeforeRec - RELIC_RECOVERY_MEALS_COST &&
        recRes.persistedBytes <= WAVE66_IDEOLOGY_MAX_PERSIST_BYTES,
      `Paid Relic Expedition recovers Solar Chalice (+3 Dev Pts) & persists <= 850 B (${recRes.persistedBytes} B)`
    );

    // Enshrine Relic rejected without Altar (ZERO mutation), succeeds with Altar (+10% Quality, +8 Goodwill)
    const noAltarState = makeWave66TestColony(660253, 26);
    const noAltarIdeo = configureAltarSanctuary(
      deserializeIdeologyPreceptsFromSave(noRelicColony.livingExpansion?.ideologyPrecepts),
      { hasAltar: false }
    );
    noAltarState.livingExpansion = {
      ideologyPrecepts: JSON.parse(serializeIdeologyPreceptsForSave(noAltarIdeo)),
    };
    const noAltarSnap = JSON.stringify(noAltarState);
    const noAltarEns = executeWave66EnshrineRelic(noAltarState, 'solar_chalice');
    check(
      !noAltarEns.ok && noAltarEns.code === 'altar_required' && JSON.stringify(noAltarState) === noAltarSnap,
      'executeWave66EnshrineRelic rejects when no Altar is consecrated (ZERO mutation)'
    );

    const ensRes = executeWave66EnshrineRelic(noRelicColony, 'solar_chalice');
    check(
      ensRes.ok &&
        ensRes.enshrinedCount === 1 &&
        ensRes.ritualQualityBonusPct === 10 &&
        ensRes.pilgrimageGoodwillDelta === 8 &&
        ensRes.persistedBytes <= WAVE66_IDEOLOGY_MAX_PERSIST_BYTES,
      `executeWave66EnshrineRelic enshrines Solar Chalice (+10% Quality, +8 Goodwill) & persists <= 850 B (${ensRes.persistedBytes} B)`
    );

    // 6h. 16-colonist 32-char ID stress test compresses cleanly <= 850 B preserving Moral Guide & Target IDs
    const stressIdeoColony = makeWave66TestColony(660259, 28);
    let stressIdeo = createIdeologyPreceptsState({
      seed: 6688,
      day: 28,
      creedName: 'Grand Frontier Synod',
      memes: ['transhumanist', 'tunneler', 'void_worship'],
      altar: { hasAltar: true, hasIdeogram: true, roomTier: 'very_impressive', reliquarySlots: 3 },
    });
    const guideId = 'col-stress-ideo-guide-32ch-00001';
    const targetId = 'col-stress-ideo-dissent-32c-0002';
    for (let i = 0; i < 16; i += 1) {
      const cid =
        i === 0
          ? guideId
          : i === 1
            ? targetId
            : `col-stress-ideo-member-32c-${String(i + 1).padStart(5, '0')}`;
      stressIdeo = registerIdeologyColonist(stressIdeo, {
        id: cid,
        name: `Frontier Settler ${i + 1}`,
        creedId: i === 1 ? 'creed_outsider_band' : stressIdeo.creed.id,
        creedName: i === 1 ? 'Outsider Band' : stressIdeo.creed.name,
        certaintyPct: i === 1 ? 52 : 85,
      });
    }
    stressIdeo = assignMoralGuide(stressIdeo, guideId).state;
    stressIdeoColony.livingExpansion = { ideologyPrecepts: stressIdeo };
    const stressConv = executeWave66MoralConversion(stressIdeoColony, targetId, { guideSocialSkill: 14 });
    const stressIdeoReload = deserializeIdeologyPreceptsFromSave(
      stressIdeoColony.livingExpansion?.ideologyPrecepts
    );
    check(
      stressConv.ok &&
        stressConv.persistedBytes <= WAVE66_IDEOLOGY_MAX_PERSIST_BYTES &&
        utf8Bytes(JSON.stringify(stressIdeoColony.livingExpansion?.ideologyPrecepts)) <=
          WAVE66_IDEOLOGY_MAX_PERSIST_BYTES &&
        stressIdeoReload.moralGuideId === guideId &&
        stressIdeoReload.colonists.some((c) => c.id === guideId) &&
        stressIdeoReload.colonists.some((c) => c.id === targetId),
      `16-colonist 32-char Ideology stress payload trims <= 850 B (${stressConv.persistedBytes} B) preserving Moral Guide & target 32-char IDs`
    );
  }

  // =========================================================================
  // 7. Static Mobile UX 10/10 (>= 44px, flex-col sm:flex-row, min-w-0,
  //    break-words, disabled:text-slate-400), Zero RNG & Zero Bridge Audit
  // =========================================================================
  {
    const researchPath = path.resolve(process.cwd(), 'src/components/ResearchTradeModal.tsx');
    const civicPath = path.resolve(process.cwd(), 'src/components/CivicDynastyTab.tsx');
    const selfPath = path.resolve(process.cwd(), 'tests/wave66UiBiotechIdeo.test.ts');

    const researchSrc = fs.readFileSync(researchPath, 'utf8');
    const civicSrc = fs.readFileSync(civicPath, 'utf8');
    const selfSrc = fs.readFileSync(selfPath, 'utf8');

    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenRng = ['Math', '.random('].join('');
    const forbiddenFileUrl = ['fileURL', 'ToPath'].join('');

    check(
      researchSrc.includes("from '../game/systems/rimworldBiotechXenogenetics'") &&
        !researchSrc.includes(forbiddenBridge),
      'ResearchTradeModal.tsx imports directly from rimworldBiotechXenogenetics.ts with ZERO bridge references'
    );
    check(
      civicSrc.includes("from '../game/systems/rimworldIdeologyPrecepts'") &&
        !civicSrc.includes(forbiddenBridge),
      'CivicDynastyTab.tsx imports directly from rimworldIdeologyPrecepts.ts with ZERO bridge references'
    );
    check(
      !selfSrc.includes(forbiddenRng) && !selfSrc.includes(forbiddenFileUrl),
      'tests/wave66UiBiotechIdeo.test.ts has ZERO non-seeded RNG and uses path.resolve(process.cwd())'
    );

    // Audit Wave 66 Biotech section in ResearchTradeModal.tsx
    const bioStart = researchSrc.indexOf('Wave 66 Track 2: Mobile Biotech Xenogenetics');
    const bioEnd = researchSrc.indexOf('function getTechName', bioStart);
    check(bioStart > 0 && bioEnd > bioStart, 'Located Wave 66 Biotech logic & JSX cleanly in ResearchTradeModal.tsx');
    const bioBlock = researchSrc.slice(bioStart, bioEnd);
    const bioJsxStart = bioBlock.indexOf('data-testid="wave66-biotech-xeno-panel"');
    const bioJsx = bioBlock.slice(bioJsxStart);
    check(!bioBlock.includes(forbiddenRng), 'ResearchTradeModal.tsx Wave 66 block has ZERO non-seeded RNG');
    check(
      bioJsx.includes('flex-col sm:flex-row') &&
        bioJsx.includes('min-w-0') &&
        bioJsx.includes('break-words') &&
        bioJsx.includes('grid-cols-1'),
      'wave66-biotech-xeno-panel enforces flex-col sm:flex-row, min-w-0, break-words & grid-cols-1'
    );
    const bioButtons = extractJsxButtonOpenTags(bioJsx);
    check(bioButtons.length >= 6, `Audited all ${bioButtons.length} buttons in wave66-biotech-xeno-panel`);
    for (let i = 0; i < bioButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(bioButtons[i]),
        `wave66-biotech-xeno-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        bioButtons[i].includes('disabled:text-slate-400') &&
          bioButtons[i].includes('disabled:bg-slate-800/80') &&
          bioButtons[i].includes('disabled:border-slate-700/80'),
        `wave66-biotech-xeno-panel button #${i + 1} enforces accessible disabled contrast`
      );
    }

    // Audit Wave 66 Ideology logic & JSX in CivicDynastyTab.tsx
    const ideoLogicStart = civicSrc.indexOf('Wave 66 Track 2: Deep Ideology Memes');
    const ideoLogicEnd = civicSrc.indexOf('export function FrontierInnSection', ideoLogicStart);
    const ideoPanelStart = civicSrc.indexOf('data-testid="wave66-ideology-precepts-panel"');
    const ideoPanelEnd = civicSrc.indexOf('data-testid="wave63-agri-animals-panel"', ideoPanelStart);
    check(
      ideoLogicStart > 0 && ideoLogicEnd > ideoLogicStart && ideoPanelStart > 0 && ideoPanelEnd > ideoPanelStart,
      'Located Wave 66 Ideology logic & JSX panel cleanly in CivicDynastyTab.tsx'
    );
    const ideoLogic = civicSrc.slice(ideoLogicStart, ideoLogicEnd);
    const ideoPanel = civicSrc.slice(ideoPanelStart, ideoPanelEnd);
    check(
      !ideoLogic.includes(forbiddenRng) && !ideoPanel.includes(forbiddenRng),
      'CivicDynastyTab.tsx Wave 66 logic & JSX contain ZERO non-seeded RNG'
    );
    check(
      ideoPanel.includes('flex-col sm:flex-row') &&
        ideoPanel.includes('min-w-0') &&
        ideoPanel.includes('break-words') &&
        ideoPanel.includes('grid-cols-1'),
      'wave66-ideology-precepts-panel enforces flex-col sm:flex-row, min-w-0, break-words & grid-cols-1'
    );
    const ideoButtons = extractJsxButtonOpenTags(ideoPanel);
    check(ideoButtons.length >= 6, `Audited all ${ideoButtons.length} buttons in wave66-ideology-precepts-panel`);
    for (let i = 0; i < ideoButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(ideoButtons[i]),
        `wave66-ideology-precepts-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        ideoButtons[i].includes('disabled:text-slate-400') &&
          ideoButtons[i].includes('disabled:bg-slate-800/80') &&
          ideoButtons[i].includes('disabled:border-slate-700/80'),
        `wave66-ideology-precepts-panel button #${i + 1} enforces accessible disabled contrast`
      );
    }

    // 100% English audit on both touched components (comments stripped)
    const cleanResearch = researchSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const cleanCivic = civicSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(cleanResearch), 'ResearchTradeModal.tsx remains 100% English');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(cleanCivic), 'CivicDynastyTab.tsx remains 100% English');
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 66 Track 2 Mobile Biotech Xenogenetics & Combat Mechanitor Lab (ResearchTradeModal.tsx) + Deep Ideology Memes, Altar Rituals & Sacred Relics Sanctuary (CivicDynastyTab.tsx) verified (${assertions} assertions): pure zero-mutation ViewModels across all 5 wire formats & sparse legacy states, 12 Heritable Genes & -5..+5 Metabolic hunger readout, 400W Gene Extractor with lethal regrowing-genes warning & fatality, Genepack Library, paid Assemble & Implant Xenogerm (2-day coma), Mechanitor Bandwidth & all 4 Combat Mechs (Militor/Scorcher/Tunneler/Diabolus), Toxic Wastepacks Freezer/Pollution & 800W Atomizer, Active Memes (<=3, Transhumanist/Flesh Purity conflict) & 12 Precept badges, Moral Guide Certainty & 3-day cooldown Conversion, all 5 Altar Rituals with live Quality % & real meal/wood/silver shortfall checks (6d cooldown), 3 Sacred Relic 3/3 hunt chains + paid Relic Expedition & Altar Enshrining, <= 850 B compact persistence preserving 32-char IDs, react-dom/server.browser SSR, >= 44px tap targets, flex-col sm:flex-row, disabled:text-slate-400, 100% English, 0 raw snake_case, 0 non-seeded RNG & 0 runtime bridge imports.`,
  };
}

export const runAllTests = runWave66UiBiotechIdeoTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /wave66UiBiotechIdeo(?:\.test)?\.(?:ts|mjs|js)$/.test(path.resolve(process.argv[1]))
) {
  const res = runWave66UiBiotechIdeoTests();
  console.log(`PASS wave66UiBiotechIdeo (${res.assertions} assertions): ${res.summary}`);
  process.exit(0);
}
