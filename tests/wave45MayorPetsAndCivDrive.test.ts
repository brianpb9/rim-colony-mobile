import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createAiMindStream,
  recordAiThought,
  recordInterAiDialogue,
} from '../src/game/systems/aiThoughtStream';
import {
  CIVIC_LANDMARK_BLUEPRINTS,
  COUNCIL_HALL_LEGITIMACY_BONUS,
  DAUGHTER_COLONY_TRIBUTE_INTERVAL_DAYS,
  MAKESHIFT_COUNCIL_LEGITIMACY_BONUS,
  MAX_COMPANION_PETS,
  MAX_DAUGHTER_COLONIES,
  MAYOR_PETS_CIV_SAVE_MAX_BYTES,
  PET_ADOPTION_RAW_FOOD_COST,
  PET_BOND_ALIVE_MOOD,
  PET_BOND_GRIEF_MOOD,
  PET_SPECIES_SPECS,
  PROACTIVE_COLONIZE_SILVER_COST,
  PROACTIVE_COLONIZE_STEEL_COST,
  PROACTIVE_COLONIZE_WOOD_COST,
  PROACTIVE_DIPLOMACY_GIFT_SILVER,
  WEDDING_BASE_MEAL_COST,
  WEDDING_GUEST_MOOD_BONUS,
  WEDDING_NEWLYWED_MOOD_BONUS,
  WEDDING_OPTIONAL_ALE_COST,
  adoptCompanionPet,
  computeColonyPetBonuses,
  computeHaulingHuskyDailyBatches,
  createMayorPetsCivState,
  deserializeMayorPetsCivState,
  evaluateProactiveCivilizationInitiatives,
  evaluateTrackerDogRecon,
  executeProactiveCivilizationInitiative,
  fundCivicLandmarkOrder,
  getCivicLandmarkBlueprint,
  holdCouncilHallMeeting,
  measureMayorPetsCivSaveBytes,
  planMayorAndCivicLandmarks,
  resolveGuardMastiffDefense,
  resolvePetDeath,
  runWeddingCeremony,
  serializeMayorPetsCivState,
  stepDaughterColonies,
  stepPetCareAndTraining,
  trackWoundedEnemyWithDog,
  trainCompanionPet,
  type CivicResourcePool,
  type CompanionPet,
  type CouncilMemberInput,
  type DaughterColonyRecord,
  type PetSpeciesId,
  type ProactiveCivDirectorSnapshot,
  type ProactiveColonistSnapshot,
  type UnclaimedWorldRegionSnapshot,
  type WorldNeighborSnapshot,
} from '../src/game/systems/mayorPetsAndCivDrive';

const RAW_SNAKE_CASE_RE = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/;
const FORBIDDEN_NON_ENGLISH_RE =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

function resolveModulePath(): string {
  const candidates = [
    path.resolve(process.cwd(), 'src/game/systems/mayorPetsAndCivDrive.ts'),
  ];
  try {
    candidates.push(
      path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        '../src/game/systems/mayorPetsAndCivDrive.ts'
      )
    );
  } catch {
    // ignore
  }
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

function makeColonists(count: number, opts?: { armedCount?: number; hpPct?: number }): ProactiveColonistSnapshot[] {
  const armedCount = opts?.armedCount ?? Math.min(count, 5);
  const hpPct = opts?.hpPct ?? 94;
  const names = [
    'Mira Vance',
    'Jon Mercer',
    'Kaelen Frost',
    'Sera Lin',
    'Bram Holt',
    'Tessa Vale',
    'Rowan Pike',
    'Nora Flint',
    'Darian Cole',
    'Elena Ward',
    'Gideon Cross',
    'Hana Brooks',
    'Lucian Reid',
    'Iris Shaw',
  ];
  const roles = ['mayor', 'doctor', 'guard', 'guard', 'guard', 'guard', 'builder', 'farmer', 'chef', 'blacksmith', 'merchant', 'scholar', 'miner', 'tailor'];
  return Array.from({ length: count }, (_, i) => ({
    id: `col-${i + 1}`,
    name: names[i % names.length],
    role: roles[i % roles.length],
    alive: true,
    hpPct,
    armed: i >= 2 && i < 2 + armedCount,
    combatSkill: i >= 2 && i < 2 + armedCount ? 11 + (i % 4) : 5,
    socialSkill: i === 0 ? 14 : 6 + (i % 5),
    isMayor: i === 0,
    isDoctor: i === 1,
    away: false,
  }));
}

function makeNeighbors(): WorldNeighborSnapshot[] {
  return [
    {
      id: 'fac-aurelia',
      name: 'Kingdom of Aurelia',
      settlementId: 'set-aurelia-keep',
      settlementName: 'Aurelia Citadel',
      archetype: 'feudal_kingdom',
      standing: 42,
      treatyStatus: 'neutral',
      distanceTiles: 5,
      defenseRating: 68,
      wealthTier: 3,
      hasWaterAccess: true,
      recentRaidCount: 0,
      goodsSold: ['medicine', 'grain', 'books'],
      goodsDemanded: ['sculptures', 'steel', 'ale'],
    },
    {
      id: 'fac-spire',
      name: 'Helios Spacer Enclave',
      settlementId: 'set-helios-dome',
      settlementName: 'Helios Orbital Dome',
      archetype: 'spacer_enclave',
      standing: 25,
      treatyStatus: 'neutral',
      distanceTiles: 7,
      defenseRating: 85,
      wealthTier: 4,
      hasWaterAccess: false,
      recentRaidCount: 0,
      goodsSold: ['components', 'medicine', 'bionics'],
      goodsDemanded: ['sculptures', 'cloth', 'silver'],
    },
    {
      id: 'fac-redfang',
      name: 'Redfang Outlaw Syndicate',
      settlementId: 'set-redfang-canyon',
      settlementName: 'Redfang Canyon Fort',
      archetype: 'outlaw_syndicate',
      standing: -68,
      treatyStatus: 'at_war',
      distanceTiles: 6,
      defenseRating: 48,
      wealthTier: 2,
      hasWaterAccess: false,
      recentRaidCount: 3,
      goodsSold: [],
      goodsDemanded: [],
    },
  ];
}

function makeUnclaimedRegions(): UnclaimedWorldRegionSnapshot[] {
  return [
    {
      regionId: 'reg-greenvale',
      regionName: 'Greenvale River Basin',
      x: 11,
      y: 4,
      terrain: 'plains',
      fertilityScore: 86,
      resourceScore: 74,
      distanceTiles: 5,
      ownerFactionId: null,
      specialtyResource: 'grain',
      hazardRiskPct: 8,
    },
    {
      regionId: 'reg-ironcrag',
      regionName: 'Ironcrag Timber Ridge',
      x: 13,
      y: 7,
      terrain: 'forest',
      fertilityScore: 68,
      resourceScore: 92,
      distanceTiles: 7,
      ownerFactionId: null,
      specialtyResource: 'steel',
      hazardRiskPct: 14,
    },
    {
      regionId: 'reg-deadpeak',
      regionName: 'Deadpeak Glacier',
      x: 2,
      y: 1,
      terrain: 'mountain',
      fertilityScore: 10,
      resourceScore: 80,
      distanceTiles: 4,
      ownerFactionId: null,
      specialtyResource: 'stone',
      hazardRiskPct: 45,
    },
  ];
}

export async function runWave45MayorPetsAndCivDriveTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: boolean, label: string): void => {
    assertions++;
    if (!cond) failures.push(label);
  };

  // ==========================================================================
  // 1. Civic Landmark Blueprints & Real-Cost Planning (Mayor's Manor, Council Hall, Wedding Pavilion)
  // ==========================================================================
  {
    const manorStone = CIVIC_LANDMARK_BLUEPRINTS.mayor_manor;
    const manorSteel = getCivicLandmarkBlueprint('mayor_manor', 3);
    const councilHall = CIVIC_LANDMARK_BLUEPRINTS.council_hall;
    const pavilion = CIVIC_LANDMARK_BLUEPRINTS.wedding_pavilion;

    check(manorStone.width === 7 && manorStone.height === 7, 'mayor_manor is 7x7');
    check(manorStone.cells.length === 49, 'mayor_manor defines all 49 cells');
    check(
      manorStone.cells.some((c) => c.structure === 'royal_bed'),
      'mayor_manor includes royal_bed'
    );
    check(
      manorStone.cells.some((c) => c.structure === 'executive_desk'),
      'mayor_manor includes executive_desk'
    );
    check(
      manorStone.cells.some((c) => c.structure === 'lantern'),
      'mayor_manor includes lantern'
    );
    check(
      manorStone.cells.some((c) => c.structure === 'sculpture_plinth'),
      'mayor_manor includes sculpture_plinth'
    );
    check(manorStone.wallKind === 'stone_wall', 'Tier 2 mayor_manor uses stone_wall');
    check(manorSteel.wallKind === 'steel_wall', 'Tier 3 mayor_manor uses steel_wall');
    check(
      manorStone.materialCost.stone > 150 &&
        manorStone.materialCost.wood > 50 &&
        manorStone.materialCost.steel > 20 &&
        manorStone.materialCost.component >= 1,
      'mayor_manor has authentic non-zero stone/wood/steel/component cost'
    );
    check(
      manorSteel.materialCost.steel > manorStone.materialCost.steel,
      'Tier 3 steel mayor_manor requires significantly more steel'
    );

    check(councilHall.width === 9 && councilHall.height === 7, 'council_hall is 9x7');
    check(councilHall.cells.length === 63, 'council_hall defines all 63 cells');
    check(
      councilHall.cells.filter((c) => c.structure === 'council_table').length >= 3,
      'council_hall has long council table'
    );
    check(
      councilHall.cells.filter((c) => c.structure === 'council_chair').length >= 6,
      'council_hall has seating chairs'
    );
    check(
      councilHall.cells.some((c) => c.structure === 'speaker_podium'),
      'council_hall has speaker_podium'
    );
    check(
      councilHall.cells.filter((c) => c.structure === 'colony_banner').length >= 2,
      'council_hall has colony banners'
    );

    check(pavilion.width === 5 && pavilion.height === 5, 'wedding_pavilion is 5x5');
    check(
      pavilion.cells.some((c) => c.structure === 'hearth_arch'),
      'wedding_pavilion has decorated hearth_arch'
    );
    check(
      pavilion.cells.filter((c) => c.structure === 'banquet_table').length >= 2,
      'wedding_pavilion has banquet_table structures'
    );
    check(
      pavilion.materialCost.wood > 0 && pavilion.materialCost.stone > 0,
      'wedding_pavilion has real wood & stone material cost'
    );

    // No triggers -> zero landmark orders
    const emptyPlan = planMayorAndCivicLandmarks({
      day: 3,
      population: 3,
      mayorId: null,
      resources: { wood: 500, stone: 500, steel: 200, component: 5, silver: 200 },
    });
    check(emptyPlan.orders.length === 0, 'No landmarks planned without mayor, pop>=5, or engaged couple');

    // Elected Mayor + pop 6 + engaged couple -> plans all 3 landmarks
    const fullPlan = planMayorAndCivicLandmarks({
      day: 12,
      population: 6,
      architectureTier: 2,
      mayorId: 'col-1',
      mayorName: 'Mira Vance',
      engagedCouples: [
        {
          partnerAId: 'col-2',
          partnerAName: 'Jon Mercer',
          partnerBId: 'col-4',
          partnerBName: 'Sera Lin',
          engagedDay: 11,
        },
      ],
      resources: { wood: 400, stone: 600, steel: 150, component: 6, silver: 120 },
    });
    check(fullPlan.orders.length === 3, 'All 3 civic landmarks planned when milestones met');
    check(fullPlan.affordableOrders.length === 3, 'All 3 orders marked affordable with sufficient stocks');
    check(
      fullPlan.orders.some((o) => o.landmarkId === 'mayor_manor') &&
        fullPlan.orders.some((o) => o.landmarkId === 'council_hall') &&
        fullPlan.orders.some((o) => o.landmarkId === 'wedding_pavilion'),
      'Orders cover mayor_manor, council_hall, and wedding_pavilion'
    );

    // Fund Mayor's Manor with real debit vs refuse when broke (zero freebies)
    const manorOrder = fullPlan.orders.find((o) => o.landmarkId === 'mayor_manor')!;
    const brokeFund = fundCivicLandmarkOrder(manorOrder, {
      wood: 10,
      stone: 10,
      steel: 5,
      component: 0,
      silver: 0,
    });
    check(!brokeFund.ok, 'Unaffordable Mayor Manor funding is rejected (zero freebies)');
    check(
      brokeFund.spent.stone === 0 && brokeFund.remainingResources.stone === 10,
      'Rejected landmark funding debits 0 resources'
    );

    const richPool: CivicResourcePool = {
      wood: 300,
      stone: 400,
      steel: 100,
      component: 4,
      silver: 50,
    };
    const funded = fundCivicLandmarkOrder(manorOrder, richPool);
    check(funded.ok, 'Affordable Mayor Manor funding succeeds');
    check(
      funded.remainingResources.stone === 400 - manorOrder.materialCost.stone &&
        funded.remainingResources.wood === 300 - manorOrder.materialCost.wood &&
        funded.remainingResources.steel === 100 - manorOrder.materialCost.steel &&
        funded.remainingResources.component === 4 - manorOrder.materialCost.component &&
        funded.remainingResources.silver === 50 - manorOrder.materialCost.silver,
      'Landmark funding atomically debits exact real material costs'
    );

    // Already built/pending landmarks are skipped
    const dedupPlan = planMayorAndCivicLandmarks({
      day: 14,
      population: 7,
      mayorId: 'col-1',
      mayorName: 'Mira Vance',
      existingLandmarks: ['mayor_manor', 'council_hall'],
      pendingLandmarks: ['wedding_pavilion'],
      engagedCouples: [
        { partnerAId: 'col-2', partnerAName: 'Jon Mercer', partnerBId: 'col-4', partnerBName: 'Sera Lin' },
      ],
      resources: richPool,
    });
    check(dedupPlan.orders.length === 0, 'Existing or pending landmarks are never double-planned');
  }

  // ==========================================================================
  // 2. Visible Wedding Ceremonies (Real Meal + Optional Ale Debit, Permanent Binding, Mood & Chronicle)
  // ==========================================================================
  {
    const couple = [
      { id: 'col-2', name: 'Jon Mercer', alive: true, mood: 64 },
      { id: 'col-4', name: 'Sera Lin', alive: true, mood: 68 },
    ] as const;
    const guests = [
      { id: 'col-1', name: 'Mira Vance', alive: true, mood: 60 },
      { id: 'col-3', name: 'Kaelen Frost', alive: true, mood: 55 },
      { id: 'col-2', name: 'Jon Mercer', alive: true, mood: 64 }, // spouse duplicate ignored
      { id: 'col-dead', name: 'Fallen Scout', alive: false, mood: 50 }, // dead ignored
    ];

    // Insufficient meals -> refused with zero freebies
    const noMeals = runWeddingCeremony(couple, guests, true, { meal: 3, ale: 5 }, 16);
    check(!noMeals.ok, 'Wedding refuses when fewer than 4 Meals in pantry');
    check(
      noMeals.provisionsSpent.meal === 0 &&
        noMeals.provisionsSpent.ale === 0 &&
        noMeals.remainingResources.meal === 3 &&
        noMeals.boundSpouses === null,
      'Refused wedding spends 0 meals/ale and binds nobody'
    );

    // Base banquet (4 Meals, 0 Ale, open hearth)
    const baseWedding = runWeddingCeremony(couple, guests, false, { meal: 7, ale: 1 }, 16);
    check(baseWedding.ok, 'Base wedding succeeds with 4 Meals and 0 Ale');
    check(
      baseWedding.provisionsSpent.meal === WEDDING_BASE_MEAL_COST &&
        baseWedding.provisionsSpent.ale === 0 &&
        baseWedding.remainingResources.meal === 3 &&
        baseWedding.remainingResources.ale === 1,
      'Base wedding debits exact 4 Meals and preserves insufficient 1 Ale'
    );
    check(
      baseWedding.newlywedMoodDelta === WEDDING_NEWLYWED_MOOD_BONUS &&
        baseWedding.totalSpouseMoodDelta === 14,
      'Base wedding grants exact +14 newlywed mood to spouses'
    );
    check(
      baseWedding.guestMoodDelta === WEDDING_GUEST_MOOD_BONUS &&
        baseWedding.totalGuestMoodDelta === 8 &&
        baseWedding.attendingGuests.length === 2,
      'Base wedding grants exact +8 joyous mood to 2 living distinct guests'
    );
    check(
      baseWedding.boundSpouses !== null &&
        baseWedding.boundSpouses[0].spouseId === 'col-4' &&
        baseWedding.boundSpouses[1].spouseId === 'col-2' &&
        baseWedding.boundSpouses[0].permanent === true &&
        baseWedding.boundSpouses[1].permanent === true,
      'Spouses are permanently bound to each other'
    );
    check(
      baseWedding.familyFoundingChanceAfter > baseWedding.familyFoundingChanceBefore,
      'Wedding increases baby/family founding probability'
    );

    // Pavilion + 2 Ale festive wedding
    const grandWedding = runWeddingCeremony(
      couple,
      guests,
      true,
      { meal: 10, ale: 4 },
      18,
      { officiantName: 'Mira Vance', seed: 42 }
    );
    check(grandWedding.ok && grandWedding.aleBonusApplied && grandWedding.inPavilion, 'Grand Wedding Pavilion ceremony with 2 Ale succeeds');
    check(
      grandWedding.provisionsSpent.meal === WEDDING_BASE_MEAL_COST &&
        grandWedding.provisionsSpent.ale === WEDDING_OPTIONAL_ALE_COST &&
        grandWedding.remainingResources.meal === 6 &&
        grandWedding.remainingResources.ale === 2,
      'Grand wedding debits exact 4 Meals and 2 Ale'
    );
    check(
      grandWedding.totalSpouseMoodDelta > baseWedding.totalSpouseMoodDelta &&
        grandWedding.totalGuestMoodDelta > baseWedding.totalGuestMoodDelta &&
        grandWedding.familyFoundingChanceAfter > baseWedding.familyFoundingChanceAfter,
      'Wedding Pavilion and 2 Ale toast enhance mood and family founding probability'
    );
    check(
      grandWedding.chronicleLine.includes('Jon Mercer') &&
        grandWedding.chronicleLine.includes('Sera Lin') &&
        grandWedding.chronicleLine.includes('Wedding Pavilion') &&
        !RAW_SNAKE_CASE_RE.test(grandWedding.chronicleLine) &&
        !FORBIDDEN_NON_ENGLISH_RE.test(grandWedding.chronicleLine),
      'Wedding writes a clean natural English Chronicle line'
    );

    // Already married spouse rejected
    const remarryAttempt = runWeddingCeremony(
      [
        { id: 'col-2', name: 'Jon Mercer', alive: true, spouseId: 'col-4' },
        { id: 'col-5', name: 'Bram Holt', alive: true },
      ],
      guests,
      true,
      { meal: 10, ale: 4 },
      19
    );
    check(!remarryAttempt.ok, 'Already permanently bound spouse cannot remarry');
  }

  // ==========================================================================
  // 3. Town Council Hall Meetings (Legitimacy +8, Coup Drift Reduction, AiMindFeedPanel Dialogues)
  // ==========================================================================
  {
    const council: CouncilMemberInput[] = [
      { id: 'col-1', name: 'Mira Vance', role: 'mayor', isMayor: true, loyalty: 85, opinionScore: 40 },
      { id: 'col-2', name: 'Jon Mercer', role: 'doctor', loyalty: 72, opinionScore: 20 },
      { id: 'col-3', name: 'Kaelen Frost', role: 'defense_warden', loyalty: 40, opinionScore: -35 },
      { id: 'col-4', name: 'Sera Lin', role: 'quartermaster', loyalty: 78, opinionScore: 30 },
    ];

    const noQuorum = holdCouncilHallMeeting([council[0]], true, 'legislation', 15);
    check(!noQuorum.ok, 'Council meeting refuses without at least 2 living members');

    const makeshift = holdCouncilHallMeeting(council, false, 'defense_strategy', 15, {
      seed: 99,
      currentLegitimacy: 60,
      currentCoupDrift: 30,
    });
    const hallSession = holdCouncilHallMeeting(council, true, 'defense_strategy', 15, {
      seed: 99,
      currentLegitimacy: 60,
      currentCoupDrift: 30,
    });
    const hallReplay = holdCouncilHallMeeting(council, true, 'defense_strategy', 15, {
      seed: 99,
      currentLegitimacy: 60,
      currentCoupDrift: 30,
    });

    check(hallSession.ok && makeshift.ok, 'Council meetings succeed with quorum');
    check(
      hallSession.legitimacyDelta === COUNCIL_HALL_LEGITIMACY_BONUS &&
        hallSession.legitimacyAfter === 68,
      'Council Hall meeting boosts civic legitimacy by exact +8'
    );
    check(
      makeshift.legitimacyDelta === MAKESHIFT_COUNCIL_LEGITIMACY_BONUS &&
        hallSession.legitimacyDelta > makeshift.legitimacyDelta,
      'Council Hall delivers higher legitimacy boost than makeshift campfire assembly'
    );
    check(
      hallSession.coupDriftDelta < makeshift.coupDriftDelta &&
        hallSession.coupDriftAfter < 30 &&
        hallSession.civilWarRiskDelta < 0,
      'Council Hall reduces coup and civil-war drift more effectively'
    );
    check(
      hallSession.dialogues.length === 3 && hallSession.aiThought !== null,
      'Council meeting emits structured AiMindFeedPanel dialogue turns and AI thought card'
    );
    check(
      JSON.stringify(hallSession) === JSON.stringify(hallReplay),
      'Council meeting is 100% deterministic across identical replays'
    );

    // Verify seamless compatibility with Wave 41 AiMindStreamStore
    let mindStream = createAiMindStream();
    mindStream = recordAiThought(mindStream, hallSession.aiThought!);
    const linkedThoughtId = mindStream.thoughts[0]?.id;
    for (const d of hallSession.dialogues) {
      mindStream = recordInterAiDialogue(mindStream, { ...d, linkedDecisionId: linkedThoughtId });
      check(
        !RAW_SNAKE_CASE_RE.test(d.message) &&
          !RAW_SNAKE_CASE_RE.test(d.speakerRole) &&
          !FORBIDDEN_NON_ENGLISH_RE.test(d.message),
        `Council dialogue by ${d.speakerName} is clean English without raw snake_case`
      );
    }
    check(
      mindStream.thoughts.length === 1 && mindStream.dialogues.length === 3,
      'Council thoughts and dialogues integrate cleanly into Wave 41 AiMindStreamState'
    );
  }

  // ==========================================================================
  // 4. Deep Companion Pet & Working Animal System (All 4 Species, Upkeep, Cap 8, Training, Grief)
  // ==========================================================================
  {
    const speciesList: PetSpeciesId[] = [
      'tracker_dog',
      'hauling_husky',
      'guard_mastiff',
      'hearth_cat',
    ];
    for (const sp of speciesList) {
      const spec = PET_SPECIES_SPECS[sp];
      check(
        spec.dailyRawFoodUpkeep >= 0.5 && spec.dailyRawFoodUpkeep <= 1.0,
        `${sp} daily raw_food upkeep (${spec.dailyRawFoodUpkeep}) is strictly within 0.5..1.0`
      );
    }

    // Real adoption food check (zero freebies)
    const noFoodAdopt = adoptCompanionPet(
      [],
      { name: 'Scout', species: 'tracker_dog', day: 5, seed: 7 },
      { raw_food: 1 }
    );
    check(!noFoodAdopt.ok && noFoodAdopt.rawFoodSpent === 0, 'Pet adoption refuses when raw_food < 2');

    // Adopt all 4 distinct species
    let petPool: CivicResourcePool = { raw_food: 40 };
    let pets: CompanionPet[] = [];
    const adoptions = [
      { id: 'pet-tracker-1', name: 'Scout', species: 'tracker_dog' as const, bondedMasterId: 'col-3', bondedMasterName: 'Kaelen Frost', initialSkill: 45 },
      { id: 'pet-husky-1', name: 'Boreal', species: 'hauling_husky' as const, bondedMasterId: 'col-5', bondedMasterName: 'Bram Holt', initialSkill: 95 },
      { id: 'pet-mastiff-1', name: 'Brutus', species: 'guard_mastiff' as const, bondedMasterId: 'col-1', bondedMasterName: 'Mira Vance', initialSkill: 65 },
      { id: 'pet-cat-1', name: 'Ember', species: 'hearth_cat' as const, bondedMasterId: 'col-2', bondedMasterName: 'Jon Mercer', initialSkill: 50 },
    ];
    for (const a of adoptions) {
      const res = adoptCompanionPet(pets, { ...a, day: 8, seed: 101 }, petPool);
      check(res.ok && res.rawFoodSpent === PET_ADOPTION_RAW_FOOD_COST, `Adopted ${a.name} (${a.species}) with real raw_food debit`);
      pets = res.pets;
      petPool = res.remainingResources!;
    }
    check(petPool.raw_food === 32, '4 adoptions debited exact 8 raw_food (40 -> 32)');

    // Tracker Dog checks (+25% early warning, +15% relic discovery, wounded enemy tracking, guard patrol)
    const recon = evaluateTrackerDogRecon(pets);
    check(recon.earlyWarningDetectionBonusPct === 25, 'Tracker Dog gives exact +25% early raid/ambush detection');
    check(recon.expeditionRelicDiscoveryBonusPct === 15, 'Tracker Dog gives exact +15% expedition relic discovery');
    check(recon.patrollingDogNames.includes('Scout'), 'Tracker Dog patrols with Military Guards');

    const tracker = pets.find((p) => p.species === 'tracker_dog')!;
    const woundedTrack = trackWoundedEnemyWithDog(
      { ...tracker, tracking: 90 },
      { id: 'raider-1', name: 'Fleeing Brigand', wounded: true, distanceTiles: 8 },
      9,
      123
    );
    const unwoundedTrack = trackWoundedEnemyWithDog(
      { ...tracker, tracking: 20 },
      { id: 'raider-2', name: 'Fresh Scout', wounded: false, distanceTiles: 16 },
      9,
      123
    );
    check(
      woundedTrack.trackChancePct > unwoundedTrack.trackChancePct &&
        woundedTrack.woundedBonusPct === 20 &&
        woundedTrack.patrollingWithGuards,
      'Trained Tracker Dog has high wounded-enemy scent lock and guard patrol synergy'
    );

    // Hauling Husky output (up to 12 batches/day, 0 when starving)
    const husky = pets.find((p) => p.species === 'hauling_husky')!;
    check(
      computeHaulingHuskyDailyBatches({ ...husky, hauling: 0 }) === 4 &&
        computeHaulingHuskyDailyBatches({ ...husky, hauling: 100 }) === 12 &&
        computeHaulingHuskyDailyBatches({ ...husky, hauling: 100, fedToday: false, starvingDays: 1 }) === 0,
      'Hauling Husky hauls 4..12 batches/day to Indoor Depots and 0 when starving'
    );

    // Guard Mastiff melee defense for bonded master
    const mastiff = pets.find((p) => p.species === 'guard_mastiff')!;
    const wrongMaster = resolveGuardMastiffDefense(
      mastiff,
      'col-99',
      { name: 'Axe Raider', armorPct: 20, meleeDamage: 12 },
      10,
      55
    );
    check(!wrongMaster.engaged, 'Guard Mastiff only intercepts melee threats for its bonded master');

    const realBite = resolveGuardMastiffDefense(
      mastiff,
      'col-1',
      { name: 'Axe Raider', armorPct: 15, meleeDamage: 10 },
      10,
      55
    );
    check(
      realBite.engaged && realBite.biteDamage >= 12 && realBite.petCounterDamageTaken > 0,
      'Guard Mastiff defends bonded master with real bite damage and real combat counter-risk'
    );

    // Hearth Cat pantry spoilage reduction (-15%) & child/patient comfort (+5 mood)
    const bonuses = computeColonyPetBonuses(pets, [], 10);
    check(bonuses.pantrySpoilageReductionPct === 15, 'Hearth Cat reduces indoor pantry spoilage/vermin risk by -15%');
    check(bonuses.childAndPatientComfortMood === 5, 'Hearth Cat comforts children and bed-rest patients by +5 mood');
    check(
      bonuses.masterMoodDeltas['col-1'] === PET_BOND_ALIVE_MOOD &&
        bonuses.masterMoodDeltas['col-2'] === PET_BOND_ALIVE_MOOD &&
        bonuses.masterMoodDeltas['col-3'] === PET_BOND_ALIVE_MOOD &&
        bonuses.masterMoodDeltas['col-5'] === PET_BOND_ALIVE_MOOD,
      'All 4 alive bonded pets grant +5 mood to their bonded masters'
    );

    // Deterministic training progression
    const trainer = { id: 'col-3', name: 'Kaelen Frost', alive: true, handlingSkill: 12 };
    const trainA = trainCompanionPet(tracker, trainer, 10, 777);
    const trainB = trainCompanionPet(tracker, trainer, 10, 777);
    check(
      trainA.ok && trainA.newLevel > trainA.previousLevel && JSON.stringify(trainA) === JSON.stringify(trainB),
      'trainCompanionPet advances skill deterministically with identical replay'
    );

    // Daily step real raw_food upkeep (0.75 + 0.9 + 1.0 + 0.5 = 3.15)
    const stepFed = stepPetCareAndTraining(pets, { raw_food: 10 }, [trainer], 11, { seed: 42 });
    check(
      stepFed.rawFoodConsumed === 3.15 &&
        stepFed.remainingResources.raw_food === 6.85 &&
        stepFed.fedCount === 4 &&
        stepFed.starvingCount === 0,
      'stepPetCareAndTraining debits exact 3.15 raw_food for all 4 living pets'
    );
    check(
      stepFed.haulsCompletedToday >= 11 && stepFed.haulsCompletedToday <= 12,
      'Fed Hauling Husky actively hauls batches during daily care step'
    );

    // Zero raw_food -> zero free food, starvation & refused training!
    const stepStarve = stepPetCareAndTraining(stepFed.pets, { raw_food: 0 }, [trainer], 12, { seed: 42 });
    check(
      stepStarve.rawFoodConsumed === 0 &&
        stepStarve.fedCount === 0 &&
        stepStarve.starvingCount === 4 &&
        stepStarve.trainingsCompleted.length === 0 &&
        stepStarve.bonuses.earlyWarningDetectionBonusPct === 0 &&
        stepStarve.bonuses.dailyHaulBatchesToIndoorDepot === 0 &&
        stepStarve.bonuses.pantrySpoilageReductionPct === 0,
      'Zero raw_food gives zero free food: pets starve, cannot train, and provide 0 bonuses'
    );

    // Pet cap 8 enforcement
    let capPets: CompanionPet[] = [...stepFed.pets];
    for (let k = 5; k <= MAX_COMPANION_PETS; k++) {
      const addRes = adoptCompanionPet(capPets, {
        id: `pet-extra-${k}`,
        name: `Hound ${k}`,
        species: 'tracker_dog',
        day: 12,
        seed: 200 + k,
      });
      check(addRes.ok, `Adopting pet #${k} under cap 8 succeeds`);
      capPets = addRes.pets;
    }
    const ninthAttempt = adoptCompanionPet(capPets, {
      id: 'pet-extra-9',
      name: 'Overflow Pup',
      species: 'hearth_cat',
      day: 12,
      seed: 209,
    });
    check(!ninthAttempt.ok && capPets.filter((p) => p.alive).length === 8, 'Hard cap of 8 living pets blocks 9th adoption');

    // Bonded pet death -> -12 grief mood & slot reopened
    const death = resolvePetDeath(capPets, 'pet-mastiff-1', 15, 'raider axe wounds');
    check(
      death.ok &&
        death.griefRecord !== null &&
        death.griefRecord.moodDelta === PET_BOND_GRIEF_MOOD &&
        death.griefRecord.masterId === 'col-1' &&
        death.chronicleLine.includes('Brutus') &&
        death.chronicleLine.includes('Mira Vance'),
      'Pet death triggers -12 grief mood for bonded master and English Chronicle line'
    );
    const griefBonuses = computeColonyPetBonuses(death.pets, [death.griefRecord!], 16);
    check(
      griefBonuses.masterMoodDeltas['col-1'] === -12,
      'Bonded master suffers exact -12 mood grief after beloved pet dies'
    );
    const griefExpiredBonuses = computeColonyPetBonuses(death.pets, [death.griefRecord!], 25);
    check(
      (griefExpiredBonuses.masterMoodDeltas['col-1'] ?? 0) === 0,
      'Pet grief mood expires cleanly after grief window'
    );
    const replaceAfterDeath = adoptCompanionPet(death.pets, {
      id: 'pet-replacement-1',
      name: 'Fang',
      species: 'guard_mastiff',
      day: 16,
      seed: 300,
    });
    check(replaceAfterDeath.ok, 'Replacing a fallen pet succeeds while staying at cap 8 living');
  }

  // ==========================================================================
  // 5. Proactive Self-Driving Civilization Director (Trade, Retaliation Raid, Daughter Colony, Civic)
  // ==========================================================================
  {
    const neighbors = makeNeighbors();
    const regions = makeUnclaimedRegions();

    // 5A. Proactive Trade Caravan on surplus (sculptures/steel/cloth/ale) & River Barge selection
    const surplusTradeEval = evaluateProactiveCivilizationInitiatives({
      day: 14,
      seed: 501,
      population: 7,
      architectureTier: 2,
      foodDays: 10,
      mayorId: 'col-1',
      mayorName: 'Mira Vance',
      existingLandmarks: ['mayor_manor', 'council_hall'],
      daysSinceLastCouncil: 1,
      resources: {
        silver: 120,
        wood: 150,
        stone: 140,
        steel: 220, // > 160 surplus
        cloth: 65, // > 40 surplus
        ale: 14,
        sculptures: 2,
        meal: 40,
        medicine: 8,
        component: 6,
      },
      colonists: makeColonists(7, { armedCount: 2 }),
      neighbors: neighbors.slice(0, 2),
      hasRiverPort: true,
    });
    const tradeInit = surplusTradeEval.initiatives.find((i) => i.kind === 'proactive_trade');
    check(tradeInit !== undefined && tradeInit.trade !== undefined, 'Proactive Trade Caravan triggers on surplus sculptures/ale/steel/cloth');
    check(
      tradeInit!.trade!.travelMode === 'river_longship' &&
        tradeInit!.trade!.targetSettlementId === 'set-aurelia-keep' &&
        tradeInit!.realCost.sculptures > 0 &&
        tradeInit!.realCost.steel > 0 &&
        tradeInit!.realCost.cloth > 0 &&
        tradeInit!.realCost.meal > 0,
      'Proactive Trade selects River Barge to best Kingdom and commits real export cargo + meal rations'
    );

    // 5B. Proactive Trade on critical shortages (medicine < 4, components < 3)
    const shortageTradeEval = evaluateProactiveCivilizationInitiatives({
      day: 15,
      seed: 502,
      population: 7,
      architectureTier: 2,
      foodDays: 9,
      resources: {
        silver: 140,
        wood: 90,
        steel: 80,
        meal: 30,
        medicine: 2, // < 4 critical shortage
        component: 1, // < 3 critical shortage
      },
      colonists: makeColonists(7, { armedCount: 2 }),
      neighbors: neighbors.slice(0, 2),
    });
    const shortageTrade = shortageTradeEval.initiatives.find((i) => i.kind === 'proactive_trade');
    check(
      shortageTrade !== undefined &&
        shortageTrade.trade!.triggerReason === 'shortage_relief' &&
        shortageTrade.trade!.desiredImports.includes('medicine') &&
        shortageTrade.trade!.desiredImports.includes('components') &&
        shortageTrade.realCost.silver > 0,
      'Proactive Trade triggers shortage relief for medicine < 4 & components < 3 with real Silver budget'
    );

    // 5C. Proactive Retaliation Raid Safety Gates (ZERO suicide raids!)
    const baseRaidSnap: ProactiveCivDirectorSnapshot = {
      day: 18,
      seed: 503,
      population: 9,
      architectureTier: 2,
      foodDays: 10,
      mayorId: 'col-1',
      mayorName: 'Mira Vance',
      existingLandmarks: ['mayor_manor', 'council_hall'],
      resources: { silver: 120, wood: 100, steel: 100, meal: 45, medicine: 10, component: 5 },
      colonists: makeColonists(9, { armedCount: 5, hpPct: 92 }),
      neighbors,
    };

    const weakGuards = evaluateProactiveCivilizationInitiatives({
      ...baseRaidSnap,
      military: { armedGuards: 3, avgGuardHpPct: 95 },
    });
    check(
      !weakGuards.initiatives.some((i) => i.kind === 'proactive_raid') &&
        weakGuards.blockedInitiatives.some((b) => b.kind === 'proactive_raid'),
      'Retaliation raid blocked when armedGuards < 4 (zero suicide raid)'
    );

    const woundedGuards = evaluateProactiveCivilizationInitiatives({
      ...baseRaidSnap,
      military: { armedGuards: 5, avgGuardHpPct: 72 },
    });
    check(
      !woundedGuards.initiatives.some((i) => i.kind === 'proactive_raid') &&
        woundedGuards.blockedInitiatives.some((b) => b.kind === 'proactive_raid'),
      'Retaliation raid blocked when avgGuardHpPct < 80%'
    );

    const lowMedRaid = evaluateProactiveCivilizationInitiatives({
      ...baseRaidSnap,
      resources: { ...baseRaidSnap.resources, medicine: 4 },
    });
    check(
      !lowMedRaid.initiatives.some((i) => i.kind === 'proactive_raid') &&
        lowMedRaid.blockedInitiatives.some((b) => b.kind === 'proactive_raid'),
      'Retaliation raid blocked when medicine < 6'
    );

    const underAttackRaid = evaluateProactiveCivilizationInitiatives({
      ...baseRaidSnap,
      activeHomeRaid: true,
    });
    check(
      !underAttackRaid.initiatives.some((i) => i.kind === 'proactive_raid') &&
        !underAttackRaid.initiatives.some((i) => i.kind === 'proactive_trade'),
      'External raids and caravans blocked during active home raid'
    );

    // Ready military -> retaliation raid fires!
    const readyRaid = evaluateProactiveCivilizationInitiatives(baseRaidSnap);
    const raidInit = readyRaid.initiatives.find((i) => i.kind === 'proactive_raid');
    check(raidInit !== undefined && raidInit.raid !== undefined, 'Proactive Retaliation Raid fires when military >= 4 guards, HP >= 80%, medicine >= 6');
    check(
      raidInit!.raid!.targetFactionId === 'fac-redfang' &&
        raidInit!.raid!.strikeForceSize >= 3 &&
        raidInit!.raid!.retainedHomeGuards >= 1 &&
        raidInit!.realCost.medicine >= 4 &&
        raidInit!.realCost.meal >= 9,
      'Retaliation Raid targets hostile Outlaw Gang, retains home guards, and commits real medicine & meal provisions'
    );

    // 5D. Proactive Frontier Colonization (Daughter Colony) Gates & Founding
    const prosperousSnap: ProactiveCivDirectorSnapshot = {
      day: 24,
      seed: 504,
      population: 11,
      architectureTier: 2,
      foodDays: 11,
      mayorId: 'col-1',
      mayorName: 'Mira Vance',
      existingLandmarks: ['mayor_manor', 'council_hall'],
      resources: {
        silver: 240,
        wood: 180,
        steel: 150,
        meal: 60,
        medicine: 10,
        component: 6,
      },
      colonists: makeColonists(11, { armedCount: 5, hpPct: 95 }),
      neighbors,
      unclaimedRegions: regions,
      daughterColonies: [],
    };

    // Gate refusals: pop < 10, day < 20, tier < 2, foodDays < 8, silver < 180, 3 existing daughters
    const lowPopCol = evaluateProactiveCivilizationInitiatives({ ...prosperousSnap, population: 9 });
    const earlyDayCol = evaluateProactiveCivilizationInitiatives({ ...prosperousSnap, day: 18 });
    const lowTierCol = evaluateProactiveCivilizationInitiatives({ ...prosperousSnap, architectureTier: 1 });
    const lowFoodCol = evaluateProactiveCivilizationInitiatives({ ...prosperousSnap, foodDays: 6 });
    const lowSilverCol = evaluateProactiveCivilizationInitiatives({
      ...prosperousSnap,
      resources: { ...prosperousSnap.resources, silver: 150 },
    });
    check(
      !lowPopCol.initiatives.some((i) => i.kind === 'proactive_colonize') &&
        !earlyDayCol.initiatives.some((i) => i.kind === 'proactive_colonize') &&
        !lowTierCol.initiatives.some((i) => i.kind === 'proactive_colonize') &&
        !lowFoodCol.initiatives.some((i) => i.kind === 'proactive_colonize') &&
        !lowSilverCol.initiatives.some((i) => i.kind === 'proactive_colonize'),
      'Frontier Colonization strictly gated by pop>=10, day>=20, tier>=2, foodDays>=8, silver>=180/wood>=120/steel>=100'
    );

    const readyCol = evaluateProactiveCivilizationInitiatives(prosperousSnap);
    const colInit = readyCol.initiatives.find((i) => i.kind === 'proactive_colonize');
    check(colInit !== undefined && colInit.colonize !== undefined, 'Proactive Frontier Colonization fires when colony reaches prosperity');
    check(
      colInit!.colonize!.pioneerCount >= 2 &&
        colInit!.colonize!.pioneerCount <= 3 &&
        !colInit!.colonize!.pioneerIds.includes('col-1') && // never sends Mayor
        !colInit!.colonize!.pioneerIds.includes('col-2') && // never sends sole Doctor
        colInit!.colonize!.regionId === 'reg-greenvale' && // avoids mountain, picks fertile plains
        colInit!.realCost.silver === PROACTIVE_COLONIZE_SILVER_COST &&
        colInit!.realCost.wood === PROACTIVE_COLONIZE_WOOD_COST &&
        colInit!.realCost.steel === PROACTIVE_COLONIZE_STEEL_COST,
      'Colonization sends 2-3 non-Mayor/non-sole-Doctor pioneers to fertile unclaimed region with exact 180 Silver / 120 Wood / 100 Steel cost'
    );

    // Execute Colonization -> real resource debit & DaughterColonyRecord created
    let civState = createMayorPetsCivState({ mayorId: 'col-1', mayorName: 'Mira Vance' });
    const execFail = executeProactiveCivilizationInitiative(
      civState,
      colInit!,
      { silver: 50, wood: 50, steel: 50, meal: 10 },
      24
    );
    check(!execFail.ok && execFail.foundedColony === null, 'Execution rejects colonization when stockpile cannot pay charter cost');

    const execCol = executeProactiveCivilizationInitiative(
      civState,
      colInit!,
      prosperousSnap.resources,
      24
    );
    check(execCol.ok && execCol.foundedColony !== null, 'Execution founds real allied DaughterColonyRecord');
    check(
      execCol.remainingResources.silver === 240 - PROACTIVE_COLONIZE_SILVER_COST &&
        execCol.remainingResources.wood === 180 - PROACTIVE_COLONIZE_WOOD_COST &&
        execCol.remainingResources.steel === 150 - PROACTIVE_COLONIZE_STEEL_COST &&
        execCol.state.daughterColonies.length === 1,
      'Colonization execution atomically debits real charter supplies and registers Daughter Colony'
    );

    // Step Daughter Colonies -> sends periodic tribute & reinforcements after 7 days
    const steppedDaughters = stepDaughterColonies(
      execCol.state.daughterColonies,
      24 + DAUGHTER_COLONY_TRIBUTE_INTERVAL_DAYS,
      808
    );
    check(
      steppedDaughters.deliveries.length === 1 &&
        steppedDaughters.totalSilverDelivered > 0 &&
        steppedDaughters.goodsDelivered.grain > 0 &&
        steppedDaughters.totalReinforcementsAvailable >= 1,
      'Founded Daughter Colony sends periodic Silver, trade goods, and reinforcements back to Capital'
    );

    // Daughter colony cap 3 enforcement
    const threeDaughters: DaughterColonyRecord[] = [0, 1, 2].map((i) => ({
      ...execCol.foundedColony!,
      id: `daughter-cap-${i}`,
      name: `Outpost ${i + 1}`,
    }));
    const cappedCol = evaluateProactiveCivilizationInitiatives({
      ...prosperousSnap,
      daughterColonies: threeDaughters,
    });
    check(
      !cappedCol.initiatives.some((i) => i.kind === 'proactive_colonize') &&
        cappedCol.blockedInitiatives.some((b) => b.kind === 'proactive_colonize'),
      `Frontier Colonization respects hard cap of ${MAX_DAUGHTER_COLONIES} daughter colonies`
    );

    // 5E. Proactive Civic Initiative (Council, Landmarks, Pet Training, Diplomacy)
    const civicCouncilEval = evaluateProactiveCivilizationInitiatives({
      day: 12,
      seed: 505,
      population: 6,
      architectureTier: 2,
      foodDays: 9,
      mayorId: 'col-1',
      mayorName: 'Mira Vance',
      legitimacy: 58,
      coupDrift: 32,
      daysSinceLastCouncil: 7,
      existingLandmarks: ['mayor_manor', 'council_hall'],
      resources: { silver: 90, wood: 80, stone: 80, steel: 60, meal: 25, medicine: 6, component: 4 },
    });
    const civicCouncil = civicCouncilEval.initiatives.find((i) => i.kind === 'proactive_civic');
    check(
      civicCouncil !== undefined && civicCouncil.civic?.subAction === 'council_meeting',
      'Proactive Civic schedules Town Council meeting when coup drift rises or council is overdue'
    );

    const civicDipEval = evaluateProactiveCivilizationInitiatives({
      day: 12,
      seed: 506,
      population: 6,
      architectureTier: 2,
      foodDays: 9,
      mayorId: 'col-1',
      mayorName: 'Mira Vance',
      legitimacy: 82,
      coupDrift: 5,
      daysSinceLastCouncil: 1,
      existingLandmarks: ['mayor_manor', 'council_hall'],
      resources: { silver: 110, wood: 80, stone: 80, steel: 60, meal: 25, medicine: 6, component: 4 },
      neighbors: [neighbors[0]],
    });
    const civicDip = civicDipEval.initiatives.find((i) => i.kind === 'proactive_civic');
    check(
      civicDip !== undefined &&
        civicDip.civic?.subAction === 'diplomatic_treaty' &&
        civicDip.realCost.silver === PROACTIVE_DIPLOMACY_GIFT_SILVER,
      'Proactive Civic negotiates diplomatic treaty with real 50 Silver envoy gift'
    );

    // Execute proactive trade, retaliation raid, civic council & diplomacy with exact real debits
    const execTrade = executeProactiveCivilizationInitiative(
      civState,
      tradeInit!,
      surplusTradeEval.initiatives.length > 0
        ? {
            silver: 120,
            wood: 150,
            stone: 140,
            steel: 220,
            cloth: 65,
            ale: 14,
            sculptures: 2,
            meal: 40,
            medicine: 8,
            component: 6,
          }
        : {},
      14
    );
    check(
      execTrade.ok &&
        execTrade.dispatch?.kind === 'proactive_trade' &&
        execTrade.remainingResources.sculptures === 2 - tradeInit!.realCost.sculptures &&
        execTrade.remainingResources.steel === 220 - tradeInit!.realCost.steel &&
        execTrade.remainingResources.meal === 40 - tradeInit!.realCost.meal,
      'Executing Proactive Trade Caravan debits exact export cargo and travel meals'
    );

    const execRaid = executeProactiveCivilizationInitiative(
      execTrade.state,
      raidInit!,
      baseRaidSnap.resources,
      18
    );
    check(
      execRaid.ok &&
        execRaid.dispatch?.kind === 'proactive_raid' &&
        execRaid.remainingResources.medicine ===
          (baseRaidSnap.resources.medicine ?? 0) - raidInit!.realCost.medicine &&
        execRaid.remainingResources.meal ===
          (baseRaidSnap.resources.meal ?? 0) - raidInit!.realCost.meal,
      'Executing Proactive Retaliation Raid debits exact field medicine and rations'
    );

    const execDip = executeProactiveCivilizationInitiative(
      execRaid.state,
      civicDip!,
      { silver: 110 },
      19
    );
    check(
      execDip.ok && execDip.remainingResources.silver === 110 - PROACTIVE_DIPLOMACY_GIFT_SILVER,
      'Executing Proactive Civic Diplomacy debits exact 50 Silver gift'
    );

    const execCouncil = executeProactiveCivilizationInitiative(
      { ...execDip.state, builtLandmarks: ['council_hall'], legitimacy: 60, coupDrift: 28 },
      civicCouncil!,
      {},
      20
    );
    check(
      execCouncil.ok &&
        execCouncil.state.legitimacy === 60 + COUNCIL_HALL_LEGITIMACY_BONUS &&
        execCouncil.state.coupDrift < 28 &&
        execCouncil.state.councilSessionsHeld === 1,
      'Executing Proactive Civic Council updates legitimacy (+8 in Council Hall) and reduces coup drift'
    );

    // Prolonged starvation (5 days of 0 raw_food) leads to real pet death & -12 bonded grief
    const adoptHungry = adoptCompanionPet([], {
      id: 'pet-starve-test',
      name: 'Ash',
      species: 'hearth_cat',
      bondedMasterId: 'col-9',
      bondedMasterName: 'Darian Cole',
      day: 1,
      seed: 61,
    });
    let starvingPets = adoptHungry.pets;
    let lastStarveStep = stepPetCareAndTraining(starvingPets, { raw_food: 0 }, [], 2, { seed: 61 });
    for (let d = 3; d <= 6; d++) {
      lastStarveStep = stepPetCareAndTraining(lastStarveStep.pets, { raw_food: 0 }, [], d, {
        seed: 61,
        existingGrief: lastStarveStep.activeGriefRecords,
      });
    }
    check(
      !lastStarveStep.pets[0].alive &&
        lastStarveStep.bonuses.masterMoodDeltas['col-9'] === PET_BOND_GRIEF_MOOD,
      'Prolonged zero raw_food starvation kills unfed pet and inflicts -12 bonded master grief'
    );

    // Verify AiMindFeedPanel explainability & English purity on director outputs
    let dirStream = createAiMindStream();
    dirStream = recordAiThought(dirStream, readyCol.aiThought);
    for (const d of readyCol.aiDialogues) {
      dirStream = recordInterAiDialogue(dirStream, d);
      check(
        !RAW_SNAKE_CASE_RE.test(d.message) && !FORBIDDEN_NON_ENGLISH_RE.test(d.message),
        'Proactive Director dialogue is clean English without raw snake_case'
      );
    }
    check(
      dirStream.thoughts.length === 1 &&
        dirStream.dialogues.length >= 1 &&
        readyCol.aiThought.optionsConsidered.length >= 2 &&
        !RAW_SNAKE_CASE_RE.test(readyCol.aiThought.decision),
      'Proactive Director emits transparent ranked options into AiMindFeedPanel'
    );
  }

  // ==========================================================================
  // 6. Compact < 5 KB Save Serialization Under Maximum Saturation & Zero Non-Seeded RNG
  // ==========================================================================
  let saturatedSaveBytes = 0;
  {
    const saturated = createMayorPetsCivState({
      mayorId: 'col-1',
      mayorName: 'Mira Vance',
      legitimacy: 84,
      coupDrift: 8,
    });
    saturated.lastCouncilDay = 34;
    saturated.councilSessionsHeld = 6;
    saturated.builtLandmarks = ['mayor_manor', 'council_hall', 'wedding_pavilion'];
    saturated.pendingLandmarks = [];

    for (let i = 0; i < 8; i++) {
      saturated.weddings.push({
        id: `wed-${i + 1}`,
        spouseAId: `c-a${i}`,
        spouseAName: `Partner A${i}`,
        spouseBId: `c-b${i}`,
        spouseBName: `Partner B${i}`,
        day: 10 + i * 3,
        inPavilion: i % 2 === 0,
        guestCount: 6,
        mealsSpent: 4,
        aleSpent: 2,
      });
    }

    const spCycle: PetSpeciesId[] = ['tracker_dog', 'hauling_husky', 'guard_mastiff', 'hearth_cat'];
    let satPets: CompanionPet[] = [];
    for (let i = 0; i < MAX_COMPANION_PETS; i++) {
      const r = adoptCompanionPet(satPets, {
        id: `sat-pet-${i + 1}`,
        name: `Companion ${i + 1}`,
        species: spCycle[i % 4],
        bondedMasterId: `col-${i + 1}`,
        bondedMasterName: `Colonist ${i + 1}`,
        day: 6 + i,
        initialSkill: 55 + i * 4,
        seed: 900 + i,
      });
      satPets = r.pets;
    }
    saturated.pets = satPets;

    for (let i = 0; i < 4; i++) {
      saturated.petGrief.push({
        petId: `fallen-${i}`,
        petName: `Old Hound ${i}`,
        species: 'tracker_dog',
        masterId: `col-${i + 1}`,
        masterName: `Colonist ${i + 1}`,
        diedDay: 20 + i,
        expiresDay: 27 + i,
        moodDelta: -12,
      });
    }

    for (let i = 0; i < MAX_DAUGHTER_COLONIES; i++) {
      saturated.daughterColonies.push({
        id: `daughter-${i + 1}`,
        name: `New Frontier Hold ${i + 1}`,
        regionId: `reg-${i + 1}`,
        regionName: `Verdant Basin ${i + 1}`,
        x: 9 + i,
        y: 3 + i,
        foundedDay: 21 + i * 5,
        population: 3 + i,
        pioneerIds: [`p-${i}a`, `p-${i}b`, `p-${i}c`],
        specialtyResource: i === 0 ? 'grain' : i === 1 ? 'steel' : 'furs',
        prosperity: 62 + i * 6,
        garrisonStrength: 4 + i,
        lastTributeDay: 35,
        totalSilverSent: 140 + i * 35,
        totalGoodsSent: 48 + i * 12,
        reinforcementsAvailable: 2,
      });
    }

    for (let i = 0; i < 6; i++) {
      saturated.activeDispatches.push({
        id: `disp-${i + 1}`,
        kind: i % 3 === 0 ? 'proactive_trade' : i % 3 === 1 ? 'proactive_raid' : 'proactive_colonize',
        targetId: `target-${i + 1}`,
        targetName: `Citadel ${i + 1}`,
        travelMode: 'horse_cavalry',
        memberIds: ['col-3', 'col-4', 'col-5'],
        dispatchedDay: 34,
        etaDay: 37,
        summary: `Active mission ${i + 1} to Citadel ${i + 1}`,
      });
    }

    for (let i = 0; i < 10; i++) {
      saturated.chronicle.push({
        day: 25 + i,
        category: i % 2 === 0 ? 'civic' : 'director',
        text: `Day ${25 + i}: Council ratified frontier charter and welcomed federation convoy #${i + 1}.`,
      });
    }

    saturatedSaveBytes = measureMayorPetsCivSaveBytes(saturated);
    check(
      saturatedSaveBytes > 0 && saturatedSaveBytes <= MAYOR_PETS_CIV_SAVE_MAX_BYTES && saturatedSaveBytes < 5000,
      `Fully saturated save payload is strictly < 5 KB (${saturatedSaveBytes} bytes)`
    );

    const raw = serializeMayorPetsCivState(saturated);
    const restored = deserializeMayorPetsCivState(raw);
    check(
      restored.mayorId === saturated.mayorId &&
        restored.legitimacy === saturated.legitimacy &&
        restored.builtLandmarks.length === 3 &&
        restored.pets.length === 8 &&
        restored.daughterColonies.length === 3 &&
        restored.weddings.length === 8 &&
        restored.activeDispatches.length === 6 &&
        restored.chronicle.length === 10 &&
        JSON.stringify(restored) === JSON.stringify(saturated),
      'Compact serialization round-trips losslessly with exact field parity'
    );

    const fallback = deserializeMayorPetsCivState('{corrupt-json');
    check(
      fallback.version === 1 && fallback.pets.length === 0 && fallback.daughterColonies.length === 0,
      'Corrupt save string safely falls back to clean default state'
    );

    // Static source check: zero Math.random() in core module!
    const modulePath = resolveModulePath();
    const moduleSource = fs.readFileSync(modulePath, 'utf8');
    check(
      !/Math\.random\s*\(/.test(moduleSource),
      'Zero Math.random() calls in src/game/systems/mayorPetsAndCivDrive.ts'
    );
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `PASS — ${assertions}/${assertions} assertions passed (Mayor's Manor/Council Hall/Weddings, all 4 Companion Pet species & upkeep/cap/grief, all 4 Proactive Civilization Director initiatives & Daughter Colonies, 0 Math.random(), saturated save ${saturatedSaveBytes} B < 5 KB).`
    : `FAIL — ${assertions - failures.length}/${assertions} passed; failures: ${failures.join(' | ')}`;

  return { passed, assertions, summary };
}
