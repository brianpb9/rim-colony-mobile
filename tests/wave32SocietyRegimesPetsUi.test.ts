import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  adoptColonyPetAction,
  buildWave32RegimesAndPetsViewModel,
  CivicDynastyTab,
  fundCivicLandmarkAction,
  reorganizeDefenseCorpsAction,
  resolveColonyCivilWarAction,
  tameWildHorseAction,
  toggleHorseMountAction,
  type FrontierTransportUiSlice,
} from '../src/components/CivicDynastyTab';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  createInitialGovernmentCivilWarState,
  type GovernmentCivilWarState,
} from '../src/game/systems/governmentCivilWar';
import {
  createMayorPetsCivState,
  MAX_COMPANION_PETS,
  PET_ADOPTION_RAW_FOOD_COST,
  type MayorPetsCivState,
} from '../src/game/systems/mayorPetsAndCivDrive';
import {
  HORSE_TAME_RAW_FOOD_COST,
  spawnWildHorses,
} from '../src/game/systems/frontierTransport';
import type { GameState } from '../src/game/types';

type Wave32TestState = GameState & {
  governmentCivilWar?: GovernmentCivilWarState;
  mayorPetsCiv?: MayorPetsCivState;
  frontierTransport?: FrontierTransportUiSlice;
};

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_SNAKE_LEAK_RE =
  /\b(?:frontier_republic|noble_monarchy|communal_collective|authoritarian_dictatorship|theocratic_synod|ai_technocracy|balanced_tithe|generous_commons|war_rationing|heavy_extraction|sacred_tithe|algorithmic_quota|church_of_dawn|wilderness_pact|iron_vanguard|church_of_singularity|archon_logic_creed|heated_debates|sectarian_clash|civil_war|charter_of_tolerance|exile_rebel_leader|regime_overthrow|armed_suppression|peacetime_patrol|raid_first_response|civil_war_response|captive_escort|tracker_dog|hauling_husky|guard_mastiff|hearth_cat|mayor_manor|council_hall|wedding_pavilion|dapple_grey|black_stallion|w32_col)\b/i;

function stripHtmlTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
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

function makeWave32Colony(seed = 320401, colonistCount = 8): Wave32TestState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Dawnridge Charter',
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
  ) as Wave32TestState;

  state.day = 14;
  state.hour = 10;
  state.gameTime = 1400;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony').slice(0, colonistCount);

  while (state.pawns.length < colonistCount) {
    const used = new Set(state.pawns.map((p) => p.name));
    state.pawns.push(createColonist(14 + state.pawns.length, 14, state.pawns.length, 'rifle', used));
  }

  const names = [
    'Elena Ward',
    'Marcus Vance',
    'Sora Patel',
    'Taro Finch',
    'Nora Hale',
    'Dax Mercer',
    'Kira Thorne',
    'Bram Holt',
  ];

  state.pawns.forEach((p, idx) => {
    p.id = `w32_col_${idx + 1}`;
    p.name = names[idx] ?? `Settler ${idx + 1}`;
    p.faction = 'colony';
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.age = 24 + idx;
    p.isYouth = false;
    p.mood = 72;
    p.weapon = idx < 3 ? 'rifle' : 'pistol';
    p.skills = {
      shooting: idx === 1 ? 14 : 6 + (idx % 5),
      melee: idx === 1 ? 10 : 5 + (idx % 4),
      construction: 8 + (idx % 4),
      mining: 5 + (idx % 5),
      growing: idx === 2 ? 12 : 6 + (idx % 4),
      cooking: 6 + (idx % 4),
      medical: idx === 0 ? 12 : 5 + (idx % 4),
      intellectual: idx === 0 ? 13 : 6 + (idx % 4),
    };
  });

  state.mayorId = state.pawns[0].id;
  // Create an engaged couple (lovers with high opinion) to unlock Wedding Pavilion
  const aId = state.pawns[2].id;
  const bId = state.pawns[3].id;
  state.relationships = {
    ...(state.relationships ?? {}),
    [aId]: {
      ...(state.relationships?.[aId] ?? {}),
      [bId]: { opinion: 88, status: 'lover', sharedEvents: 4, romanceScore: 88, lastInteractionDay: 14 },
    },
    [bId]: {
      ...(state.relationships?.[bId] ?? {}),
      [aId]: { opinion: 88, status: 'lover', sharedEvents: 4, romanceScore: 88, lastInteractionDay: 14 },
    },
  };

  Object.assign(state.resources, {
    wood: 600,
    stone: 600,
    steel: 350,
    component: 20,
    silver: 500,
    raw_food: 40,
    meal: 30,
    medicine: 12,
  });

  return state;
}

export function runWave32SocietyRegimesPetsUiTests(): {
  passed: number;
  failed: number;
  total: number;
  summary: string;
} {
  let passed = 0;
  let failed = 0;
  const failures: string[] = [];

  const check = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      failures.push(label);
      console.error(`  [FAIL] ${label}`);
    }
  };

  // -------------------------------------------------------------------------
  // 1. Pure Zero-Mutation ViewModel Verification
  // -------------------------------------------------------------------------
  {
    const fresh = makeWave32Colony(320101, 8);
    const snapBefore = JSON.stringify(fresh);
    const vm = buildWave32RegimesAndPetsViewModel(fresh);
    const snapAfter = JSON.stringify(fresh);

    check(snapBefore === snapAfter, 'buildWave32RegimesAndPetsViewModel performs ZERO mutation on fresh GameState');
    check(vm.government.regimeName === 'Communal Collective', 'Default regime is Communal Collective');
    check(vm.government.guardCount === 2 && vm.government.targetGuardCount === 2, 'Defense Corps defaults to 1:4 ratio (2 guards for 8 colonists)');
    check(vm.government.defenseCaptainName === 'Marcus Vance', 'Highest combat colonist leads Military Defense Corps');
    check(vm.government.officialCreedName === 'Church of Dawn', 'Default official creed is Church of Dawn');
    check(vm.government.rivalCultName === 'Church of the Singularity AI Cult', 'Rival cult is Church of the Singularity AI Cult');
    check(vm.petsAndLandmarks.speciesOptions.length === 4, 'All 4 companion pet species are present');
    check(
      vm.petsAndLandmarks.speciesOptions[0].name === 'Tracker Dog' &&
        vm.petsAndLandmarks.speciesOptions[0].benefitBadge.includes('+25% raid warning'),
      'Tracker Dog advertises +25% raid warning'
    );
    check(vm.petsAndLandmarks.landmarks.length === 3, 'All 3 civic landmarks (Manor, Council Hall, Wedding Pavilion) are present');

    // Sparse / minimal state resilience (zero throw, zero mutation)
    const sparse = { day: 1, resources: { raw_food: 0 }, pawns: [] } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseVm = buildWave32RegimesAndPetsViewModel(sparse);
    check(JSON.stringify(sparse) === sparseBefore, 'buildWave32RegimesAndPetsViewModel performs ZERO mutation on sparse state');
    check(sparseVm.petsAndLandmarks.speciesOptions.every((o) => !o.canAdopt), 'All pet adoptions disabled when Raw Food is 0');
  }

  // -------------------------------------------------------------------------
  // 2. Government, Dictator Drift, Defense Corps & Religious Civil War Actions
  // -------------------------------------------------------------------------
  {
    const crisis = makeWave32Colony(320202, 8);
    const govState = createInitialGovernmentCivilWarState({
      regime: 'authoritarian_dictatorship',
      rulerPawnId: crisis.pawns[0].id,
      rulerName: crisis.pawns[0].name,
      officialCreedId: 'church_of_dawn',
      day: 14,
    });
    govState.government.dictatorshipDrift = 88;
    govState.government.publicLegitimacy = 34;
    govState.government.emergencyPowersActive = true;
    govState.government.civilWar = {
      id: 'cw-32',
      cause: 'religious_schism',
      stageNumber: 3,
      stage: 'civil_war',
      tension: 92,
      incumbentFactionId: 'incumbent',
      rebelFactionId: 'cult-1',
      rebelLeaderPawnId: crisis.pawns[4].id,
      rebelLeaderName: crisis.pawns[4].name,
      rebelPawnIds: [crisis.pawns[4].id, crisis.pawns[5].id],
      loyalistPawnIds: [crisis.pawns[0].id, crisis.pawns[1].id],
      barricadeCoords: [{ x: 12, y: 12 }],
      activeDemands: ['Legalize Singularity Data Shrine'],
      startedDay: 11,
      escalatedToCivilWarDay: 14,
      resolved: false,
      resolution: null,
      resolvedDay: null,
      summary: 'Church of Dawn vs Singularity AI Cult open civil war.',
    };
    govState.factions = [
      {
        id: 'cult-1',
        name: 'Singularity AI Cult',
        kind: 'religious_sect',
        creedId: 'church_of_singularity',
        leaderPawnId: crisis.pawns[4].id,
        leaderName: crisis.pawns[4].name,
        memberPawnIds: [crisis.pawns[4].id, crisis.pawns[5].id],
        grievance: 86,
        radicalization: 91,
        demand: 'Recognize the Singularity AI Cult sanctuary',
        demandKind: 'shrine',
        armedBarricadesBuilt: true,
      },
    ];
    crisis.governmentCivilWar = govState;

    const beforeCrisis = buildWave32RegimesAndPetsViewModel(crisis);
    check(beforeCrisis.government.dictatorRiskLabel === 'Seized', 'Dictatorship regime shows Seized risk label');
    check(beforeCrisis.government.conflictStage === 'civil_war', 'Active civil war stage is civil_war');
    check(beforeCrisis.government.creedTensionPct === 92, 'Civil war tension reflects 92%');
    check(beforeCrisis.government.canEnactToleranceCharter, 'Charter of Tolerance action enabled during civil war');
    check(beforeCrisis.government.canExileRebelLeader, 'Exile Rebel Leader action enabled during civil war');
    check(beforeCrisis.government.canArmedSuppression, 'Armed Suppression action enabled during civil war');

    // Muster Defense Corps
    const muster = reorganizeDefenseCorpsAction(crisis);
    check(muster.ok && muster.guardCount === 2, 'reorganizeDefenseCorpsAction musters 2 guards for 8 colonists');

    // Resolve via Charter of Tolerance
    const charterRes = resolveColonyCivilWarAction(crisis, 'charter_of_tolerance');
    check(charterRes.ok && charterRes.newRegime === 'frontier_republic', 'Charter of Tolerance transitions to Frontier Republic');
    const afterCharter = buildWave32RegimesAndPetsViewModel(crisis);
    check(afterCharter.government.regimeId === 'frontier_republic', 'Regime updated to Frontier Republic after Charter');
    check(!afterCharter.government.civilWarActive, 'Civil war resolved after Charter of Tolerance');
    check(afterCharter.government.dictatorshipDrift <= 12, 'Dictator drift lowered after Charter of Tolerance');
    check(!afterCharter.government.canArmedSuppression, 'Armed suppression disabled once civil war is resolved');

    // Exile Rebel Leader test on a fresh crisis clone
    const exileState = makeWave32Colony(320203, 8);
    exileState.governmentCivilWar = structuredClone(govState);
    const exileRes = resolveColonyCivilWarAction(exileState, 'exile_rebel_leader');
    check(exileRes.ok && Boolean(exileRes.exiledLeaderName), 'Exile Rebel Leader succeeds and records exiled leader profile');
    check((exileState.governmentCivilWar?.exiledLeaders.length ?? 0) === 1, 'Exiled leader profile persisted in governmentCivilWar.exiledLeaders');
  }

  // -------------------------------------------------------------------------
  // 3. Paid Companion Pet Adoption (Zero Freebies, 4 Species, Cap Enforcement)
  // -------------------------------------------------------------------------
  {
    const petState = makeWave32Colony(320301, 8);
    petState.resources.raw_food = 1; // Below PET_ADOPTION_RAW_FOOD_COST (2)
    const brokeAdopt = adoptColonyPetAction(petState, 'tracker_dog');
    check(!brokeAdopt.ok && brokeAdopt.rawFoodSpent === 0, 'Pet adoption rejected with 0 cost when Raw Food < 2 (zero freebies)');
    check(petState.resources.raw_food === 1, 'Raw Food untouched on rejected pet adoption');

    petState.resources.raw_food = 30;
    const r1 = adoptColonyPetAction(petState, 'tracker_dog');
    const r2 = adoptColonyPetAction(petState, 'hauling_husky');
    const r3 = adoptColonyPetAction(petState, 'guard_mastiff');
    const r4 = adoptColonyPetAction(petState, 'hearth_cat');

    check(r1.ok && r2.ok && r3.ok && r4.ok, 'All 4 companion pet species can be adopted via 1-tap controls');
    check(
      petState.resources.raw_food === 30 - 4 * PET_ADOPTION_RAW_FOOD_COST,
      'Real Raw Food debited accurately for all 4 pet adoptions'
    );

    const petVm = buildWave32RegimesAndPetsViewModel(petState);
    check(petVm.petsAndLandmarks.livingPetCount === 4, 'Living pet count reflects 4 adopted companions');
    check(petVm.petsAndLandmarks.bonuses.earlyWarningDetectionBonusPct >= 25, 'Tracker Dog grants +25% raid warning bonus');
    check(petVm.petsAndLandmarks.bonuses.dailyHaulBatchesToIndoorDepot > 0, 'Hauling Husky grants daily depot haul batches');
    check(petVm.petsAndLandmarks.bonuses.activeGuardMastiffs === 1, 'Guard Mastiff counted as active defender');
    check(petVm.petsAndLandmarks.bonuses.pantrySpoilageReductionPct >= 15, 'Hearth Cat reduces pantry spoilage by 15%');

    // Fill to MAX_COMPANION_PETS (8) and verify cap rejection
    for (let i = 0; i < MAX_COMPANION_PETS - 4; i++) {
      adoptColonyPetAction(petState, 'hearth_cat');
    }
    const overCap = adoptColonyPetAction(petState, 'tracker_dog');
    check(!overCap.ok && overCap.rawFoodSpent === 0, 'Pet adoption blocked at 8/8 companion cap with zero debit');
  }

  // -------------------------------------------------------------------------
  // 4. Paid Wild Horse Taming, Mounting & Civic Landmark Funding
  // -------------------------------------------------------------------------
  {
    const ranchState = makeWave32Colony(320401, 8);
    ranchState.frontierTransport = { horses: spawnWildHorses(320401, 2) };

    // Zero freebies when Raw Food < 4
    ranchState.resources.raw_food = 3;
    const brokeTame = tameWildHorseAction(ranchState);
    check(!brokeTame.ok && brokeTame.rawFoodSpent === 0, 'Horse taming rejected when Raw Food < 4 (zero freebies)');
    check(ranchState.resources.raw_food === 3, 'Raw Food unchanged after rejected horse taming');

    // Paid taming until first horse is tamed
    ranchState.resources.raw_food = 40;
    const targetHorseId = ranchState.frontierTransport.horses![0].id;
    let sessions = 0;
    while (!ranchState.frontierTransport.horses![0].tamed && sessions < 6) {
      const t = tameWildHorseAction(ranchState, targetHorseId);
      check(t.ok && t.rawFoodSpent === HORSE_TAME_RAW_FOOD_COST, `Paid horse taming session ${sessions + 1} spends 4 Raw Food`);
      sessions++;
    }
    check(ranchState.frontierTransport.horses![0].tamed, 'Wild horse becomes tamed after paid Raw Food sessions');

    // Mount & Dismount
    const mountRes = toggleHorseMountAction(ranchState, targetHorseId);
    check(mountRes.ok && mountRes.mounted, 'Tamed horse can be mounted by an adult colonist');
    const mountedVm = buildWave32RegimesAndPetsViewModel(ranchState);
    check(mountedVm.petsAndLandmarks.tamedHorseCount === 1, 'Tamed horse count is 1');
    check(mountedVm.petsAndLandmarks.mountedRiderCount === 1, 'Mounted rider count is 1');

    const dismountRes = toggleHorseMountAction(ranchState, targetHorseId);
    check(dismountRes.ok && !dismountRes.mounted, 'Mounted rider can dismount and stable the horse');
    check(
      buildWave32RegimesAndPetsViewModel(ranchState).petsAndLandmarks.mountedRiderCount === 0,
      'Mounted rider count returns to 0 after dismount'
    );

    // Civic Landmarks funding (Mayor's Manor, Council Hall, Wedding Pavilion)
    const preFundWood = ranchState.resources.wood;
    const preFundStone = ranchState.resources.stone;
    const fundManor = fundCivicLandmarkAction(ranchState, 'mayor_manor');
    check(fundManor.ok, 'Mayor Manor blueprint funds when Mayor is elected and materials exist');
    check(
      ranchState.resources.wood < preFundWood || ranchState.resources.stone < preFundStone,
      'Real materials debited when funding Mayor Manor (zero freebies)'
    );
    const postFundVm = buildWave32RegimesAndPetsViewModel(ranchState);
    const manorCard = postFundVm.petsAndLandmarks.landmarks.find((l) => l.id === 'mayor_manor');
    check(manorCard?.status === 'queued', 'Funded Mayor Manor transitions to Funded & Queued status');
  }

  // -------------------------------------------------------------------------
  // 5. SSR Render Guard & Mobile-First Static Audit (390x844 & 844x390)
  // -------------------------------------------------------------------------
  {
    const rich = makeWave32Colony(320501, 8);
    rich.frontierTransport = { horses: spawnWildHorses(320501, 2) };
    rich.mayorPetsCiv = createMayorPetsCivState({
      mayorId: rich.pawns[0].id,
      mayorName: rich.pawns[0].name,
    });
    rich.mayorPetsCiv.builtLandmarks = ['council_hall'];
    adoptColonyPetAction(rich, 'tracker_dog');

    const html = renderToStaticMarkup(React.createElement(CivicDynastyTab, { s: rich }));
    const visibleText = stripHtmlTags(html);

    check(html.includes('data-testid="government-regimes-civil-war-card"'), 'SSR renders Government, Regimes & Religious Civil War card');
    check(html.includes('data-testid="pets-stable-landmarks-card"'), 'SSR renders Companion Pets, Horse Stable & Civic Landmarks card');
    check(visibleText.includes('Government, Regimes &amp; Religious Civil War') || visibleText.includes('Government, Regimes & Religious Civil War'), 'SSR displays Government & Civil War card title');
    check(visibleText.includes('Dictator Drift Risk'), 'SSR displays Dictator Drift Risk');
    check(visibleText.includes('Military Defense Corps'), 'SSR displays Military Defense Corps');
    check(visibleText.includes('Church of Dawn') && visibleText.includes('Church of the Singularity AI Cult'), 'SSR displays Church of Dawn vs Singularity AI Cult tension');
    check(visibleText.includes('Tracker Dog') && visibleText.includes('+25% raid warning'), 'SSR displays Tracker Dog +25% raid warning');
    check(visibleText.includes('Hauling Husky') && visibleText.includes('Guard Mastiff') && visibleText.includes('Hearth Cat'), 'SSR displays Hauling Husky, Guard Mastiff, and Hearth Cat');
    check(visibleText.includes("Mayor's Manor") || visibleText.includes('Mayor&#x27;s Manor'), 'SSR displays Mayor Manor status');
    check(visibleText.includes('Town Council Hall') && visibleText.includes('Wedding Pavilion'), 'SSR displays Council Hall and Wedding Pavilion status');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(visibleText), 'SSR visible text is 100% English');
    check(!RAW_SNAKE_LEAK_RE.test(visibleText), 'SSR visible text contains ZERO raw snake_case IDs');

    // Static source audit on the 2 Wave 32 card blocks in CivicDynastyTab.tsx
    const filePath = path.resolve(process.cwd(), 'src/components/CivicDynastyTab.tsx');
    const source = fs.readFileSync(filePath, 'utf8');
    const card1Start = source.indexOf('data-testid="government-regimes-civil-war-card"');
    const card2Start = source.indexOf('data-testid="pets-stable-landmarks-card"');
    const cardAStart = source.indexOf('data-testid="ideoligion-faith-card"');

    check(card1Start > 0 && card2Start > card1Start && cardAStart > card2Start, 'Both Wave 32 cards exist in CivicDynastyTab.tsx');

    const wave32CardsSource = source.slice(card1Start, cardAStart);
    const card1Block = source.slice(card1Start, card2Start);
    const card2Block = source.slice(card2Start, cardAStart);

    check(card1Block.includes('flex-col sm:flex-row'), 'Government card header uses flex-col sm:flex-row so badges never crush titles');
    check(card2Block.includes('flex-col sm:flex-row'), 'Pets & Landmarks card header uses flex-col sm:flex-row so badges never crush titles');
    check(card1Block.includes('disabled:text-slate-400'), 'Government card buttons enforce accessible disabled:text-slate-400');
    check(card2Block.includes('disabled:text-slate-400'), 'Pets & Landmarks card buttons enforce accessible disabled:text-slate-400');

    const buttons = extractJsxButtonOpenTags(wave32CardsSource);
    check(buttons.length >= 9, `Found ${buttons.length} interactive buttons across both Wave 32 cards`);
    const allButtonsHave44px = buttons.every((tag) => /min-h-\[44px\]|min-h-11/.test(tag));
    check(allButtonsHave44px, 'Every button in Wave 32 cards enforces >= 44px touch target');
    const allButtonsHaveDisabledContrast = buttons.every((tag) => tag.includes('disabled:text-slate-400'));
    check(allButtonsHaveDisabledContrast, 'Every button in Wave 32 cards includes disabled:text-slate-400');
    check(!/\bMath\.random\b/.test(wave32CardsSource), 'Wave 32 cards contain ZERO Math.random calls');
  }

  const total = passed + failed;
  const summary =
    failed === 0
      ? `Wave 32 Society Regimes & Pets UI: ${passed}/${total} checks passed.`
      : `Wave 32 Society Regimes & Pets UI: ${passed}/${total} passed, ${failed} failed (${failures.join('; ')})`;

  if (failed > 0) {
    throw new Error(summary);
  }
  return { passed, failed, total, summary };
}
