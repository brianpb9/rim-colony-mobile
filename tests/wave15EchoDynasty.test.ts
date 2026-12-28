import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { EchoColonyRecord, GameState } from '../src/game/types';
import {
  adjustOfficialRelation,
  buildEchoDynastySummary,
  deserializeGeopoliticsLegacy17State,
  evaluateInterOfficialRequest,
  negotiateEchoCityTreaty,
  registerAutonomousCity,
  serializeGeopoliticsLegacy17State,
  stepAutonomousCityPolitics,
} from '../src/game/world/geopoliticsLegacy17';
import { advanceWorldDay } from '../src/game/world/worldCalendar';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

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

function makeCleanColony(seed: number, name = 'New Horizon'): GameState {
  const s = runWithClock({ rng: seed, sequence: 10, remainder: 0 }, () =>
    createInitialGameState(
      name,
      'temperate',
      'chill',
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
  s.resources.meal = 20;
  s.resources.steel = 30;
  s.resources.silver = 200;
  s.resources.wood = 80;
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

export function runWave15EchoDynastyTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave15EchoDynasty] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. 0-Pop Abandoned Echo City: Truth-in-Reserves & Zero Conjured Aid/Steel
  // =========================================================================
  {
    const s = makeCleanColony(150301, 'New Dawn');
    const steelBefore = s.resources.steel;
    const mealsBefore = s.resources.meal;
    const silverBefore = s.resources.silver;

    const ghost = registerAutonomousCity(s, {
      cityId: 'echo_ghost_camp',
      cityName: 'Silent Ridge',
      factionId: 'outlander_union',
      isEchoOrigin: true,
      population: 0,
      reserves: { meals: 0, steel: 0, silver: 0, wood: 0 },
      leader: {
        id: 'fake_mayor',
        name: 'Phantom Mayor',
        title: 'mayor',
        trait: 'compassionate',
        approval: 95,
        tenureDays: 40,
      },
      council: [
        {
          id: 'fake_council',
          name: 'Phantom Councilor',
          title: 'magistrate',
          trait: 'mercantile',
          approval: 80,
          tenureDays: 10,
        },
      ],
      policy: 'humanitarian_relief',
      prosperity: 90,
      unrest: 5,
      officialRelations: { colony_home: 90 },
    })!;

    check(ghost !== null, '0-pop abandoned Echo City registers cleanly');
    check(
      ghost.population === 0 &&
        ghost.leader.name === 'Uninhabited Outpost' &&
        ghost.council.length === 0 &&
        ghost.prosperity === 0,
      '0-pop Echo City NEVER pretends to have a welcoming mayor or living council'
    );
    check(
      ghost.reserves!.meals === 0 &&
        ghost.reserves!.steel === 0 &&
        ghost.reserves!.silver === 0 &&
        ghost.reserves!.wood === 0,
      '0-pop Echo City strictly preserves 0 reserves without conjuring supplies'
    );

    // Step multiple days even under strong trade boom — ghost outpost stays 0 pop & 0 steel!
    stepAutonomousCityPolitics(s, 'echo_ghost_camp', 10, { tradeBoom: 80 });
    check(
      ghost.population === 0 &&
        ghost.reserves!.steel === 0 &&
        ghost.reserves!.meals === 0 &&
        ghost.reserves!.silver === 0 &&
        ghost.reserves!.wood === 0,
      'Stepping a 0-pop abandoned Echo City never conjures residents or resources'
    );

    // Every diplomatic proposal & inter-official request must be honestly refused
    const aidAttempt = negotiateEchoCityTreaty(s, 'echo_ghost_camp', 'request_emergency_aid');
    const tradeAttempt = negotiateEchoCityTreaty(s, 'echo_ghost_camp', 'mutual_trade_pact');
    const fedAttempt = negotiateEchoCityTreaty(s, 'echo_ghost_camp', 'federation_charter');
    const officialAid = evaluateInterOfficialRequest(s, 'echo_ghost_camp', 'colony_home', 'aid')!;

    check(
      !aidAttempt.ok && aidAttempt.reason === 'uninhabited_outpost',
      '0-pop Ghost Settlement strictly refuses emergency aid'
    );
    check(
      !tradeAttempt.ok && tradeAttempt.reason === 'uninhabited_outpost',
      '0-pop Ghost Settlement strictly refuses Mutual Trade Pact'
    );
    check(
      !fedAttempt.ok && fedAttempt.reason === 'uninhabited_outpost',
      '0-pop Ghost Settlement strictly refuses Federation Charter'
    );
    check(
      officialAid.approved === false,
      'evaluateInterOfficialRequest denies aid on 0-pop uninhabited outpost'
    );
    check(
      s.resources.steel === steelBefore &&
        s.resources.meal === mealsBefore &&
        s.resources.silver === silverBefore,
      'Refused ghost-outpost requests leave colony resources completely untouched'
    );

    // Even a 0-pop ghost camp with leftover 45 Steel in ruins cannot send aid until resettled
    const ruinsGhost = registerAutonomousCity(s, {
      cityId: 'echo_ruins_camp',
      cityName: 'Old Foundry Ruins',
      factionId: 'outlander_union',
      isEchoOrigin: true,
      population: 0,
      reserves: { meals: 6, steel: 45, silver: 30, wood: 20 },
      leader: {
        id: 'nobody',
        name: 'Ghost Mayor',
        title: 'mayor',
        trait: 'mercantile',
        approval: 80,
        tenureDays: 5,
      },
      council: [],
      policy: 'open_trade',
      officialRelations: { colony_home: 85 },
    })!;
    const ruinsAid = negotiateEchoCityTreaty(s, 'echo_ruins_camp', 'request_emergency_aid');
    check(
      !ruinsAid.ok && ruinsAid.reason === 'uninhabited_outpost' && ruinsGhost.reserves!.steel === 45,
      '0-pop Echo Outpost with leftover steel still refuses aid until frontier migrants resettle it'
    );

    // Frontier migrants can resettle the empty outpost without conjuring free steel
    const resettled = stepAutonomousCityPolitics(s, 'echo_ghost_camp', 2, {
      migrantResettlement: 2,
    });
    check(
      resettled.leaderReplaced &&
        ghost.population === 2 &&
        ghost.reserves!.steel === 0 &&
        ghost.leader.name !== 'Uninhabited Outpost',
      'Frontier migrant resettlement repopulates ghost outpost cleanly while still conjuring 0 free steel'
    );

    // Also verify a migrated 0-pop EchoColonyRecord in state.echoColonies is surfaced honestly
    const abandonedRecord: EchoColonyRecord = {
      id: 'echo_solo_depart',
      name: 'Solo Landing',
      biome: 'arid',
      dayFounded: 1,
      dayArchived: 5,
      population: 0,
      wealth: 300,
      goodwill: 0,
      legacyBonus: 'Abandoned Outpost (Leftover Stockpile Only)',
      status: 'abandoned',
      leaderName: null,
      stockpile: { wood: 10, steel: 0, stone: 5, meal: 0, medicine: 0, silver: 0 },
      chronicle: ['Day 5: All residents departed on solo Echo Migration.'],
    };
    s.echoColonies = [abandonedRecord];
    const soloSummary = buildEchoDynastySummary(s);
    const soloView = soloSummary.cities.find((c) => c.cityId === 'echo_solo_depart')!;
    check(
      soloView !== undefined &&
        soloView.isUninhabited === true &&
        soloView.population === 0 &&
        soloView.populationLabel === 'Uninhabited Outpost' &&
        soloView.leaderName === null &&
        soloView.reserves.steel === 0 &&
        !soloView.actions.emergencyAid.enabled,
      'Solo-migrated 0-pop EchoColonyRecord renders honestly as Uninhabited Outpost with aid disabled'
    );
  }

  // =========================================================================
  // 2. Populated Echo City: Strict Conservation, Honest Refusals & Treaties
  // =========================================================================
  {
    const s = makeCleanColony(150302, 'Timber Crown');
    s.resources.meal = 15;
    s.resources.steel = 25;
    s.resources.silver = 180;

    // 2a. Populated trade_partner with real surplus reserves
    const sister = registerAutonomousCity(s, {
      cityId: 'echo_iron_vale',
      cityName: 'Iron Vale',
      factionId: 'outlander_union',
      isEchoOrigin: true,
      population: 4,
      reserves: { meals: 26, steel: 42, silver: 90, wood: 60 },
      leader: {
        id: 'off_iv_1',
        name: 'Mayor Elena',
        title: 'mayor',
        trait: 'mercantile',
        approval: 74,
        tenureDays: 22,
      },
      council: [],
      policy: 'open_trade',
      prosperity: 75,
      unrest: 12,
      officialRelations: { colony_home: 35 },
    })!;

    check(
      sister.stance === 'trade_partner',
      `Relation 35 sets initial stance to trade_partner (got ${sister.stance})`
    );

    // Emergency Aid strictly conserves Meals & Steel across both cities!
    const totalMealsBefore = sister.reserves!.meals + s.resources.meal;
    const totalSteelBefore = sister.reserves!.steel + s.resources.steel;
    const aidRes = negotiateEchoCityTreaty(s, 'echo_iron_vale', 'request_emergency_aid');

    check(
      aidRes.ok &&
        aidRes.transferred !== undefined &&
        aidRes.transferred.meals > 0 &&
        aidRes.transferred.steel > 0,
      'Populated trade_partner with surplus sends real Meals & Steel emergency aid'
    );
    check(
      sister.reserves!.meals + s.resources.meal === totalMealsBefore &&
        sister.reserves!.steel + s.resources.steel === totalSteelBefore,
      'Strict resource conservation: transferred Meals & Steel deducted 1-for-1 from sister city reserves'
    );
    check(
      sister.reserves!.meals >= 8 && sister.reserves!.steel >= 12,
      'Sister city keeps honest survival reserve floor for its 4 residents'
    );

    // Immediate second aid request blocked by cooldown
    const aidCooldownRes = negotiateEchoCityTreaty(s, 'echo_iron_vale', 'request_emergency_aid');
    check(
      !aidCooldownRes.ok && aidCooldownRes.reason === 'aid_cooldown',
      'Immediate repeat aid request respects world-day cooldown'
    );

    // 2b. Low-stock & 0-steel city refuses honestly / never conjures steel
    const leanCity = registerAutonomousCity(s, {
      cityId: 'echo_lean_outpost',
      cityName: 'Sparse Creek',
      factionId: 'outlander_union',
      isEchoOrigin: true,
      population: 4,
      reserves: { meals: 6, steel: 0, silver: 40, wood: 20 },
      leader: {
        id: 'off_sc_1',
        name: 'Warden Taro',
        title: 'mayor',
        trait: 'compassionate',
        approval: 70,
        tenureDays: 14,
      },
      council: [],
      policy: 'humanitarian_relief',
      officialRelations: { colony_home: 70 },
    })!;

    const lowStockRefusal = negotiateEchoCityTreaty(s, 'echo_lean_outpost', 'request_emergency_aid');
    check(
      !lowStockRefusal.ok &&
        lowStockRefusal.reason === 'insufficient_reserves' &&
        /refused/i.test(lowStockRefusal.message),
      'Allied city with low meals and 0 steel honestly refuses emergency aid'
    );

    // Give it surplus meals while steel stays 0 -> sends meals ONLY, 0 steel conjured!
    leanCity.reserves!.meals = 18;
    const steelBeforeMealsOnly = s.resources.steel;
    const mealsOnlyAid = negotiateEchoCityTreaty(s, 'echo_lean_outpost', 'request_emergency_aid');
    check(
      mealsOnlyAid.ok &&
        mealsOnlyAid.transferred!.meals === 8 &&
        mealsOnlyAid.transferred!.steel === 0 &&
        s.resources.steel === steelBeforeMealsOnly &&
        leanCity.reserves!.steel === 0 &&
        leanCity.reserves!.meals === 10,
      'City with surplus meals and 0 steel sends ONLY meals and NEVER conjures steel'
    );

    // 2c. Estranged & Rival cities refuse aid (and estranged refuses Trade Pact)
    registerAutonomousCity(s, {
      cityId: 'echo_estranged',
      cityName: 'Bitter Gorge',
      factionId: 'bloodclaw_pirates',
      isEchoOrigin: true,
      population: 5,
      reserves: { meals: 50, steel: 100, silver: 200, wood: 100 },
      leader: {
        id: 'off_bg_1',
        name: 'Marshal Korr',
        title: 'marshal',
        trait: 'hawkish',
        approval: 65,
        tenureDays: 30,
      },
      council: [],
      policy: 'martial_conscription',
      officialRelations: { colony_home: -65 },
    });
    const estrangedAid = negotiateEchoCityTreaty(s, 'echo_estranged', 'request_emergency_aid');
    const estrangedTrade = negotiateEchoCityTreaty(s, 'echo_estranged', 'mutual_trade_pact');
    check(
      !estrangedAid.ok && estrangedAid.reason === 'hostile_or_estranged_stance',
      'Estranged city refuses emergency aid despite abundant reserves'
    );
    check(
      !estrangedTrade.ok && estrangedTrade.reason === 'estranged_stance',
      'Estranged city refuses Mutual Trade Pact'
    );

    registerAutonomousCity(s, {
      cityId: 'echo_rival',
      cityName: 'Copper Crest',
      factionId: 'starfarer_guild',
      isEchoOrigin: true,
      population: 3,
      reserves: { meals: 35, steel: 60, silver: 120, wood: 50 },
      leader: {
        id: 'off_cc_1',
        name: 'Factor Maren',
        title: 'envoy',
        trait: 'pragmatic',
        approval: 62,
        tenureDays: 18,
      },
      council: [],
      policy: 'protectionist_tariffs',
      officialRelations: { colony_home: -20 },
    });
    const rivalAid = negotiateEchoCityTreaty(s, 'echo_rival', 'request_emergency_aid');
    const rivalFed = negotiateEchoCityTreaty(s, 'echo_rival', 'federation_charter');
    check(
      !rivalAid.ok && rivalAid.reason === 'hostile_or_estranged_stance',
      'Rival city refuses emergency aid'
    );
    check(
      !rivalFed.ok && rivalFed.reason === 'requires_ally_trust',
      'Rival city refuses Federation Charter'
    );

    // 2d. Mutual Trade Pact & Federation Charter progression with silver conservation
    const totalSilverBeforePact = s.resources.silver + sister.reserves!.silver;
    const pactRes = negotiateEchoCityTreaty(s, 'echo_iron_vale', 'mutual_trade_pact');
    check(
      pactRes.ok &&
        pactRes.treaties.includes('mutual_trade_pact') &&
        pactRes.colonySilverCost === 25 &&
        pactRes.tradeDiscountPct === 12 &&
        pactRes.convoyChancePct === 30 &&
        s.resources.silver + sister.reserves!.silver === totalSilverBeforePact,
      'Mutual Trade Pact conserves 25 Silver deposit, grants 12% trade discount & 30% convoy chance'
    );

    // Duplicate Trade Pact rejected cleanly
    const dupPact = negotiateEchoCityTreaty(s, 'echo_iron_vale', 'mutual_trade_pact');
    check(!dupPact.ok && dupPact.reason === 'already_active', 'Duplicate Mutual Trade Pact rejected cleanly');

    // Federation requires Ally stance + 60+ trust & pop >= 2
    const earlyFed = negotiateEchoCityTreaty(s, 'echo_iron_vale', 'federation_charter');
    check(
      !earlyFed.ok && earlyFed.reason === 'requires_ally_trust',
      'Federation Charter rejects partner below Ally/60+ trust threshold'
    );

    adjustOfficialRelation(s, 'echo_iron_vale', 'colony_home', 25); // rises into Ally (>= 60)
    const totalSilverBeforeFed = s.resources.silver + sister.reserves!.silver;
    const fedRes = negotiateEchoCityTreaty(s, 'echo_iron_vale', 'federation_charter');
    check(
      fedRes.ok &&
        fedRes.stance === 'ally' &&
        fedRes.treaties.includes('federation_charter') &&
        fedRes.tradeDiscountPct === 20 &&
        fedRes.convoyChancePct === 50 &&
        s.resources.silver + sister.reserves!.silver === totalSilverBeforeFed,
      'Federation Charter unites allied sister cities cleanly with conserved 50 Silver treasury deposit'
    );

    // 1-pop allied city cannot ratify Federation Charter (requires pop >= 2)
    registerAutonomousCity(s, {
      cityId: 'echo_hermit',
      cityName: 'Hermit Watch',
      factionId: 'outlander_union',
      isEchoOrigin: true,
      population: 1,
      reserves: { meals: 12, steel: 20, silver: 30, wood: 20 },
      leader: {
        id: 'off_hw_1',
        name: 'Keeper Sol',
        title: 'mayor',
        trait: 'compassionate',
        approval: 85,
        tenureDays: 10,
      },
      council: [],
      policy: 'open_trade',
      officialRelations: { colony_home: 80 },
    });
    const smallFed = negotiateEchoCityTreaty(s, 'echo_hermit', 'federation_charter');
    check(
      !smallFed.ok && smallFed.reason === 'insufficient_population',
      '1-pop allied city cannot form a Frontier Federation (requires pop >= 2)'
    );

    // After 3 world days cooldown passes, federated ally can send emergency aid again!
    advanceWorldDay(s, 4);
    sister.reserves!.meals = 30;
    sister.reserves!.steel = 50;
    const fedAid = negotiateEchoCityTreaty(s, 'echo_iron_vale', 'request_emergency_aid');
    check(
      fedAid.ok && fedAid.transferred!.meals === 12 && fedAid.transferred!.steel === 30,
      'Federated ally dispatches upgraded aid convoy once world-day cooldown expires'
    );
  }

  // =========================================================================
  // 3. buildEchoDynastySummary (Empty, Ghost, Ally, Rival, Pure Read-Only & <120 KB)
  // =========================================================================
  {
    // 3a. Empty fresh save: clean empty state & ZERO state mutation
    const fresh = makeCleanColony(150303, 'Fresh Camp');
    const emptyVm = buildEchoDynastySummary(fresh);
    check(
      emptyVm.totalCities === 0 &&
        emptyVm.cities.length === 0 &&
        emptyVm.emptyStateHeadline.length > 0 &&
        emptyVm.emptyStateBody.length > 0,
      'Fresh colony renders clean inviting empty state in buildEchoDynastySummary'
    );
    check(
      (fresh as GameState & { geopoliticsLegacy17?: unknown }).geopoliticsLegacy17 === undefined &&
        (fresh as GameState & { worldCalendar?: unknown }).worldCalendar === undefined,
      'buildEchoDynastySummary is strictly pure read-only on fresh saves'
    );

    // Sparse legacy save resilience
    const sparse = { colonyName: 'Old Save', day: 2 } as unknown as GameState;
    const sparseVm = buildEchoDynastySummary(sparse);
    check(sparseVm.totalCities === 0 && sparseVm.cities.length === 0, 'Sparse legacy save renders safely');

    // 3b. Multi-city dynasty (ghost, ally, partner, rival) + bounded chronicle <= 6 + < 120 KB
    const dynasty = makeCleanColony(150304, 'Founders Rest');
    registerAutonomousCity(dynasty, {
      cityId: 'city_ghost',
      cityName: 'Ash Hollow',
      factionId: 'outlander_union',
      isEchoOrigin: true,
      population: 0,
      reserves: { meals: 0, steel: 0, silver: 0, wood: 0 },
      leader: { id: 'v', name: 'Vacant', title: 'mayor', trait: 'pragmatic', approval: 0, tenureDays: 0 },
      council: [],
      policy: 'open_trade',
    });
    registerAutonomousCity(dynasty, {
      cityId: 'city_ally',
      cityName: 'Sunspire',
      factionId: 'outlander_union',
      isEchoOrigin: true,
      population: 6,
      reserves: { meals: 40, steel: 80, silver: 210, wood: 90 },
      leader: { id: 'a1', name: 'Mayor Lyra', title: 'mayor', trait: 'compassionate', approval: 84, tenureDays: 50 },
      council: [],
      policy: 'humanitarian_relief',
      officialRelations: { colony_home: 78 },
      treaties: ['mutual_trade_pact', 'federation_charter'],
    });
    registerAutonomousCity(dynasty, {
      cityId: 'city_rival',
      cityName: 'Ironclad Hold',
      factionId: 'starfarer_guild',
      isEchoOrigin: true,
      population: 4,
      reserves: { meals: 24, steel: 55, silver: 150, wood: 70 },
      leader: { id: 'r1', name: 'Marshal Dane', title: 'marshal', trait: 'hawkish', approval: 60, tenureDays: 25 },
      council: [],
      policy: 'martial_conscription',
      officialRelations: { colony_home: -22 },
    });

    // Simulate 15 pressure cycles to verify chronicle stays strictly bounded <= 6
    for (let i = 0; i < 15; i++) {
      advanceWorldDay(dynasty, 1);
      stepAutonomousCityPolitics(dynasty, 'city_ally', 1, {
        faminePressure: i % 2 === 0 ? 60 : 10,
        tradeBoom: i % 2 === 1 ? 55 : 10,
      });
      stepAutonomousCityPolitics(dynasty, 'city_rival', 1, {
        raidPressure: i % 2 === 0 ? 65 : 15,
        tradeBoom: i % 2 === 1 ? 50 : 5,
      });
    }

    const vm = buildEchoDynastySummary(dynasty);
    check(
      vm.totalCities === 3 &&
        vm.livingCities === 2 &&
        vm.uninhabitedOutposts === 1 &&
        vm.alliedCities === 1 &&
        vm.federatedCities === 1,
      'buildEchoDynastySummary aggregates living, uninhabited, allied & federated totals accurately'
    );

    const ghostView = vm.cities.find((c) => c.cityId === 'city_ghost')!;
    const allyView = vm.cities.find((c) => c.cityId === 'city_ally')!;
    const rivalView = vm.cities.find((c) => c.cityId === 'city_rival')!;

    check(
      ghostView.populationLabel === 'Uninhabited Outpost' &&
        ghostView.stanceLabel === 'Estranged' &&
        !ghostView.actions.tradePact.enabled &&
        !ghostView.actions.federation.enabled &&
        !ghostView.actions.emergencyAid.enabled,
      'Ghost city view exposes Uninhabited Outpost label and truthful disabled controls'
    );
    check(
      allyView.stanceLabel === 'Ally' &&
        allyView.actions.tradePact.active &&
        allyView.actions.federation.active &&
        allyView.chronicle.length <= 6 &&
        allyView.latestChronicle !== null,
      'Allied federated city view reflects Ally badge, active treaties, and <= 6 chronicle cap'
    );
    check(
      rivalView.stanceLabel === 'Rival' &&
        !rivalView.actions.emergencyAid.enabled &&
        rivalView.actions.emergencyAid.disabledReason !== null &&
        rivalView.chronicle.length <= 6,
      'Rival city view reflects Rival badge, disabled aid reason, and <= 6 chronicle cap'
    );

    // 100% English guard on view-model
    const serializedVm = JSON.stringify(vm);
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(serializedVm),
      'buildEchoDynastySummary view-model output is 100% English'
    );

    // Serialization round-trip & < 120 KB save budget check
    const rawGeo = serializeGeopoliticsLegacy17State(dynasty);
    const restored = deserializeGeopoliticsLegacy17State(rawGeo);
    check(
      restored !== null &&
        restored.autonomousCities.length === 3 &&
        restored.autonomousCities.every((c) => (c.chronicle?.length ?? 0) <= 6),
      'Geopolitics serialization round-trips autonomous Echo Cities with <= 6 chronicle entries'
    );
    const geoBytes = Buffer.byteLength(rawGeo, 'utf8');
    check(
      geoBytes < 8 * 1024,
      `Echo Dynasty geopolitics payload stays ultra-compact (< 8 KB, actual: ${geoBytes} B)`
    );
    const saveRes = saveGame(dynasty);
    const saveBytes = saveRes.bytes ?? 0;
    check(
      saveRes.ok && saveBytes > 0 && saveBytes < 120 * 1024,
      `Full colony + Echo Dynasty save stays well under 120 KB budget (actual: ${Math.round(saveBytes / 1024)} KB)`
    );
    const loaded = loadSaveSlot(saveRes.colonyId);
    const loadedVm = loaded ? buildEchoDynastySummary(loaded) : null;
    check(
      loadedVm !== null &&
        loadedVm.totalCities === 3 &&
        loadedVm.federatedCities === 1 &&
        loadedVm.uninhabitedOutposts === 1,
      'Full saveGame -> loadSaveSlot round-trip preserves Echo Dynasty cities, treaties & ghost outposts'
    );
    deleteSaveSlot(saveRes.colonyId);
  }

  // =========================================================================
  // 4. Static UI Audit: echo-dynasty-panel (>=44px, 100% English, 390px Fit)
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const worldModalSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'WorldModal.tsx'),
      'utf8'
    );

    const panelStart = worldModalSrc.indexOf('data-testid="echo-dynasty-panel"');
    check(panelStart > 0, 'WorldModal.tsx renders data-testid="echo-dynasty-panel"');
    const panelEnd = worldModalSrc.indexOf('Colony Growth Time-Lapse Replay', panelStart);
    check(panelEnd > panelStart, 'Located echo-dynasty-panel section in Legacy tab');
    const panelBlock = worldModalSrc.slice(panelStart, panelEnd);

    check(
      panelBlock.includes('Echo Dynasty &amp; Sister Cities') &&
        panelBlock.includes('data-testid="echo-dynasty-empty"') &&
        panelBlock.includes('data-testid="echo-dynasty-grid"') &&
        panelBlock.includes('mutual_trade_pact') &&
        panelBlock.includes('federation_charter') &&
        panelBlock.includes('request_emergency_aid'),
      'echo-dynasty-panel renders header, empty state, responsive city grid, and all 3 treaty/aid actions'
    );
    check(
      panelBlock.includes('grid-cols-1 md:grid-cols-2') &&
        panelBlock.includes('grid-cols-1 sm:grid-cols-3'),
      'echo-dynasty-panel uses mobile-first responsive grids for 390px portrait fit without overflow'
    );

    const buttons = extractJsxButtonOpenTags(panelBlock);
    check(buttons.length >= 4, `Audited interactive buttons in echo-dynasty-panel (${buttons.length})`);
    for (let i = 0; i < buttons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `echo-dynasty-panel button #${i + 1} enforces >= 44px touch target`
      );
    }

    const strippedPanel = panelBlock
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(strippedPanel),
      'echo-dynasty-panel JSX is 100% English'
    );

    // Zero regression to Wave 14 frontier-mystery-panel
    check(
      worldModalSrc.includes('data-testid="frontier-mystery-panel"'),
      'Wave 14 frontier-mystery-panel remains intact in WorldModal.tsx'
    );
  }

  return {
    assertions,
    detail:
      'Wave 15 Living Autonomous Echo Cities & Multi-Colony Dynasty Treaties verified: 0-pop ghost outposts never conjure mayor/steel/aid, populated sister cities enforce 1-for-1 reserve conservation & honest refusals, Trade Pact & Federation Charter treaties work cleanly, pure read-only buildEchoDynastySummary & WorldModal echo-dynasty-panel pass >=44px/100% English/<120 KB checks',
  };
}

export const runAllTests = runWave15EchoDynastyTests;
