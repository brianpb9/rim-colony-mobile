import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  LIVE_BOOK_TRANSCRIBE_SILVER_COST,
  LIVE_BOOK_TRANSCRIBE_WOOD_COST,
  LIVE_COUNTER_PLOT_SILVER_COST,
  LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST,
  counterLiveSchemerPlot,
  gestateLiveHelperMech,
  getLiveAiMindStream,
  getLiveNorlandCourtState,
  getLiveNorlandCourtSummary,
  renewLiveStewardMandate,
  setLiveNorlandCourtState,
  stepLiveRuntimeBridge,
  transcribeLiveKnowledgeBook,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import {
  BIOTECH_MECH_SPECS,
  MAX_COLONY_HELPER_MECHS,
} from '../src/game/systems/architecturalEvolution';
import {
  SCHEMER_BRIBE_SILVER_COST,
  STEWARD_MANDATE_DURATION_DAYS,
  evaluateStewardMandate,
} from '../src/game/systems/norlandCourtCombat';
import type { GameState } from '../src/game/types';

function ensureTestLocalStorage(): () => void {
  const g = globalThis as unknown as { localStorage?: Storage };
  if (g.localStorage) return () => {};
  const map = new Map<string, string>();
  g.localStorage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
  return () => {
    delete g.localStorage;
  };
}

function makeWave39Colony(
  seed = 390101,
  day = 10,
  hour = 10,
  crewOverride?: ReturnType<typeof generateStartingCrew>
): GameState {
  const s = createInitialGameState(
    `Wave39CourtMechs-${seed}`,
    'temperate',
    'summer',
    'crashlanded',
    crewOverride ? structuredClone(crewOverride) : generateStartingCrew('crashlanded', false),
    [],
    false,
    false,
    true,
    false,
    seed
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.day = day;
  s.hour = hour;
  s.season = 'summer';
  s.gameTime = day * SECONDS_PER_DAY + (hour / 24) * SECONDS_PER_DAY;
  s.speed = 1;
  s.nextEventAt = 1e9;
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.groundItems = [];
  s.crashPods = [];
  s.projectiles = [];
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.pendingEvent = null;
  if (s.autonomy) s.autonomy.nextCheck = 1e9;

  s.resources.wood = 500;
  s.resources.stone = 300;
  s.resources.steel = 1200;
  s.resources.meal = 120;
  s.resources.raw_food = 100;
  s.resources.medicine = 40;
  s.resources.silver = 1200;
  s.resources.component = 40;
  s.resources.chemfuel = 200;

  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.zone = 'none';
      t.designation = 'none';
      t.structure = null;
      t.blueprint = null;
      t.fire = 0;
      t.filth = 0;
    }
  }

  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  s.tiles[cy][cx].structure = {
    type: 'research_bench',
    hp: STRUCTURES.research_bench.maxHp,
    maxHp: STRUCTURES.research_bench.maxHp,
  };
  s.tiles[cy][cx + 1].structure = {
    type: 'solar_panel',
    hp: STRUCTURES.solar_panel.maxHp,
    maxHp: STRUCTURES.solar_panel.maxHp,
  };
  s.tiles[cy][cx + 2].structure = {
    type: 'battery',
    hp: STRUCTURES.battery.maxHp,
    maxHp: STRUCTURES.battery.maxHp,
    storedWh: 600,
  };
  s.batteryCharge = 600;

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.x = cx + 0.5 + (i - 1) * 0.6;
    p.y = cy + 1.5;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.drafted = false;
    p.food = 90;
    p.rest = 88;
    p.joy = 72;
    p.social = 70;
    p.mood = 74;
    p.mentalBreakUntil = 0;
    p.illness = null;
    p.carrying = null;
    p.path = [];
    p.job = { type: 'idle', label: 'Idle' };
    p.skills.intellectual = Math.max(p.skills.intellectual ?? 0, 8);
    p.skills.social = Math.max(p.skills.social ?? 0, 7);
  }
  if (s.pawns[0]) {
    s.mayorId = s.pawns[0].id;
    s.pawns[0].isMayor = true;
    s.pawns[0].skills.intellectual = 12;
  }

  s.research.unlocked.electricity = true;
  markGridDirty(s);
  return s;
}

export function runWave39LiveCourtMechsBridgeTests(): { assertions: number; detail: string } {
  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];
  let assertions = 0;

  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave39LiveCourtMechsBridge FAIL: ${msg}`);
    }
  };

  try {
    // 1. Static source guard: 0 Math.random() in bridge + core court/mech modules
    const stripComments = (src: string) =>
      src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    for (const relPath of [
      'src/game/liveRuntimeBridge.ts',
      'src/game/systems/norlandCourtCombat.ts',
      'src/game/systems/architecturalEvolution.ts',
    ]) {
      const src = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      check(
        !stripComments(src).includes('Math.random('),
        `${relPath} must contain 0 Math.random() calls`
      );
    }

    // 2. Day 1-9 strictly untouched + pure read-only getLiveNorlandCourtState
    const earlyCol = makeWave39Colony(390109, 9, 10);
    stepLiveRuntimeBridge(earlyCol, 1 / 30);
    const earlyAug = earlyCol as unknown as {
      livingExpansion?: { norlandCourt?: unknown };
      wave39NorlandCourt?: unknown;
    };
    check(
      earlyAug.livingExpansion?.norlandCourt === undefined &&
        earlyAug.wave39NorlandCourt === undefined,
      'Day 9 colony must NOT lazy-initialize livingExpansion.norlandCourt'
    );

    const beforeReadJson = JSON.stringify(earlyCol);
    const readOnlyState = getLiveNorlandCourtState(earlyCol);
    const readOnlySummary = getLiveNorlandCourtSummary(earlyCol);
    const afterReadJson = JSON.stringify(earlyCol);
    check(
      readOnlyState.mandates.length >= 1 &&
        readOnlyState.books.length >= 2 &&
        readOnlySummary.activeMandateCount >= 1,
      'Pure read-only accessor must synthesize deterministic court & book view on Day 9'
    );
    check(
      beforeReadJson === afterReadJson && earlyAug.livingExpansion?.norlandCourt === undefined,
      'getLiveNorlandCourtState & getLiveNorlandCourtSummary must be 100% pure read-only'
    );

    // 3. Day 10+ lazy-initialization + plain-English Chronicle & Live AI Mind
    const col = makeWave39Colony(390201, 10, 10);
    stepLiveRuntimeBridge(col, 1 / 30);
    const colAug = col as unknown as {
      livingExpansion?: { norlandCourt?: unknown };
      wave39NorlandCourt?: unknown;
    };
    check(
      colAug.livingExpansion?.norlandCourt !== undefined,
      'Day 10+ stepLiveRuntimeBridge must lazy-initialize livingExpansion.norlandCourt'
    );
    const initMind = getLiveAiMindStream(col);
    check(
      initMind.thoughts.some((t) => t.actorId === 'norland_court_chancellor'),
      'Day 10 lazy-init must record a Live AI Mind thought'
    );
    check(
      (col.campNews?.entries ?? []).some((e) => e.title.includes('Norland Court')),
      'Day 10 lazy-init must announce plain-English Chronicle entry'
    );

    // 4. 3-day Steward Mandate expiry & paid zero-freebie renewLiveStewardMandate
    const initSt = getLiveNorlandCourtState(col);
    const stewardId = initSt.mandates[0].stewardId;
    check(
      initSt.mandates[0].issuedDay === 10 &&
        initSt.mandates[0].expiresDay === 10 + STEWARD_MANDATE_DURATION_DAYS,
      'Initial Steward Mandate must span 3 days (Day 10 -> Day 13)'
    );

    // Advance to Day 14 -> mandate expires
    col.day = 14;
    col.gameTime = 14 * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(col, 1 / 30);
    const expiredEval = evaluateStewardMandate(getLiveNorlandCourtState(col).mandates[0], 14);
    check(
      expiredEval.expired && expiredEval.efficiencyBonus === 0,
      'Steward Mandate must expire on Day 14 with 0 efficiency bonus until renewed'
    );
    check(
      (col.campNews?.entries ?? []).some((e) => e.title.includes('Steward Mandate Expired')),
      'Expired Steward Mandate must emit plain-English Chronicle alert'
    );

    // Zero-freebie rejection when Silver < 15
    const savedSilver = col.resources.silver;
    col.resources.silver = LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST - 1;
    const poorRenew = renewLiveStewardMandate(col, stewardId);
    check(
      !poorRenew.ok &&
        poorRenew.reason === 'insufficient_silver' &&
        col.resources.silver === LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST - 1,
      'renewLiveStewardMandate must reject without debiting when Silver is insufficient'
    );
    col.resources.silver = savedSilver;

    // Paid renewal on Day 14 -> expires Day 17
    const silverPreRenew = col.resources.silver;
    const renewRes = renewLiveStewardMandate(col, stewardId);
    check(
      renewRes.ok &&
        renewRes.silverSpent === LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST &&
        col.resources.silver === silverPreRenew - LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST &&
        renewRes.mandate?.expiresDay === 14 + STEWARD_MANDATE_DURATION_DAYS &&
        renewRes.evaluation?.active === true &&
        (renewRes.evaluation?.efficiencyBonus ?? 0) > 0,
      'renewLiveStewardMandate must debit real Silver and restore +18% 3-day mandate'
    );

    // 5. Noble jealousy/ambition, Schemer bribes & paid counterLiveSchemerPlot
    const preIntrigueSt = getLiveNorlandCourtState(col);
    const schemerNobleId = preIntrigueSt.nobles[1]?.nobleId ?? preIntrigueSt.nobles[0].nobleId!;
    const mutatedNobles = preIntrigueSt.nobles.map((n) =>
      n.nobleId === schemerNobleId
        ? {
            ...n,
            loyalty: 22,
            ambition: 76,
            jealousy: 55,
            personalSilver: 120,
            isSchemer: false,
            exposed: false,
            coupPlotProgress: 0,
          }
        : n
    );
    setLiveNorlandCourtState(col, { ...preIntrigueSt, nobles: mutatedNobles });

    col.day = 15;
    col.gameTime = 15 * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(col, 1 / 30);

    const afterIntrigueSt = getLiveNorlandCourtState(col);
    const schemerAfter = afterIntrigueSt.nobles.find((n) => n.nobleId === schemerNobleId)!;
    check(
      schemerAfter.isSchemer &&
        schemerAfter.personalSilver === 120 - SCHEMER_BRIBE_SILVER_COST &&
        (schemerAfter.coupPlotProgress ?? 0) > 0,
      `Daily intrigue must turn low-loyalty high-ambition noble into schemer, spend ${SCHEMER_BRIBE_SILVER_COST} personalSilver, and advance coupPlotProgress (got plot=${schemerAfter.coupPlotProgress}, silver=${schemerAfter.personalSilver})`
    );

    // Zero-freebie rejection for counterLiveSchemerPlot
    const silverPreFailCounter = col.resources.silver;
    col.resources.silver = LIVE_COUNTER_PLOT_SILVER_COST - 1;
    const poorCounter = counterLiveSchemerPlot(col, schemerNobleId);
    check(
      !poorCounter.ok &&
        poorCounter.reason === 'insufficient_silver' &&
        col.resources.silver === LIVE_COUNTER_PLOT_SILVER_COST - 1,
      'counterLiveSchemerPlot must reject without debiting when Silver is insufficient'
    );
    col.resources.silver = silverPreFailCounter;

    // Paid expose counter-plot
    const counterRes = counterLiveSchemerPlot(col, schemerNobleId);
    check(
      counterRes.ok &&
        counterRes.silverSpent === LIVE_COUNTER_PLOT_SILVER_COST &&
        col.resources.silver === silverPreFailCounter - LIVE_COUNTER_PLOT_SILVER_COST &&
        counterRes.remainingPlotProgress === 0 &&
        counterRes.noble?.exposed === true &&
        counterRes.noble?.isSchemer === false,
      'counterLiveSchemerPlot must debit real Silver and neutralize schemer coup plot to 0%'
    );

    // 6. Physical Knowledge Books: paid transcribeLiveKnowledgeBook + sole-master mortal loss
    const woodPreFailBook = col.resources.wood;
    const silverPreFailBook = col.resources.silver;
    col.resources.wood = 0;
    const poorTranscribe = transcribeLiveKnowledgeBook(col, 'book-frontier-agronomy');
    check(
      !poorTranscribe.ok &&
        poorTranscribe.reason === 'insufficient_resources' &&
        col.resources.wood === 0 &&
        col.resources.silver === silverPreFailBook,
      'transcribeLiveKnowledgeBook must reject without debiting when Wood is insufficient'
    );
    col.resources.wood = woodPreFailBook;

    const transRes = transcribeLiveKnowledgeBook(col, 'book-frontier-agronomy');
    check(
      transRes.ok &&
        transRes.woodSpent === LIVE_BOOK_TRANSCRIBE_WOOD_COST &&
        transRes.silverSpent === LIVE_BOOK_TRANSCRIBE_SILVER_COST &&
        col.resources.wood === woodPreFailBook - LIVE_BOOK_TRANSCRIBE_WOOD_COST &&
        col.resources.silver === silverPreFailBook - LIVE_BOOK_TRANSCRIBE_SILVER_COST &&
        transRes.copies === 2,
      'transcribeLiveKnowledgeBook must debit real Wood + Silver and create a backup copy (copies=2)'
    );

    // Simulate physical copy loss on 'book-bastion-masonry' (copies=0) and death of sole master
    const preDeathSt = getLiveNorlandCourtState(col);
    const masonryBook = preDeathSt.books.find((b) => b.id === 'book-bastion-masonry')!;
    const soleMasterId = masonryBook.masteredByPawnIds[0];
    setLiveNorlandCourtState(col, {
      ...preDeathSt,
      books: preDeathSt.books.map((b) =>
        b.id === 'book-bastion-masonry' ? { ...b, copies: 0 } : b
      ),
    });
    const soleMasterPawn = col.pawns.find((p) => p.id === soleMasterId);
    check(Boolean(soleMasterPawn), 'Sole master scholar must exist in colony pawns');
    if (soleMasterPawn) {
      soleMasterPawn.dead = true;
    }

    col.day = 16;
    col.gameTime = 16 * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(col, 1 / 30);

    const postDeathSt = getLiveNorlandCourtState(col);
    check(
      postDeathSt.lostDoctrines.includes('high_masonry') &&
        !postDeathSt.lostDoctrines.includes('deep_agronomy'),
      `Sole-master death must trigger mortal knowledge loss ONLY for 0-copy book ('high_masonry'), preserving transcribed 'deep_agronomy' (lost=${postDeathSt.lostDoctrines.join(',')})`
    );
    check(
      (col.campNews?.entries ?? []).some((e) => e.title.includes('Mortal Knowledge Lost')),
      'Sole-master mortal book loss must emit plain-English Chronicle alert'
    );

    // 7. Biotech Helper Mechs (Agrihand, Lifter, Constructoid): tech/resource gates, gestation & live labor bonuses
    const mechCol = makeWave39Colony(390301, 10, 10);
    stepLiveRuntimeBridge(mechCol, 1 / 30);

    // Missing deep tech -> must reject with zero debits
    const steelPreTechFail = mechCol.resources.steel;
    const compPreTechFail = mechCol.resources.component;
    const noTechRes = gestateLiveHelperMech(mechCol, 'Agrihand');
    check(
      !noTechRes.ok &&
        noTechRes.reason === 'missing_tech' &&
        mechCol.resources.steel === steelPreTechFail &&
        mechCol.resources.component === compPreTechFail,
      'gestateLiveHelperMech must reject without debiting when biotech_gestation/mechanized_farming is locked'
    );

    // Unlock biotech_gestation from deepTechTree
    (mechCol.research.unlocked as Record<string, boolean>).biotech_gestation = true;

    // Insufficient steel/component -> must reject with zero debits
    const savedSteel = mechCol.resources.steel;
    mechCol.resources.steel = 10;
    const poorMechRes = gestateLiveHelperMech(mechCol, 'Lifter');
    check(
      !poorMechRes.ok &&
        poorMechRes.reason === 'insufficient_resources' &&
        mechCol.resources.steel === 10 &&
        mechCol.resources.component === compPreTechFail,
      'gestateLiveHelperMech must reject without debiting when Steel/Components are insufficient'
    );
    mechCol.resources.steel = savedSteel;

    // Gestate Agrihand, Lifter, and Constructoid with exact real Steel (55) + Component (4) debits
    for (const mechName of ['Agrihand', 'Lifter', 'Constructoid'] as const) {
      const kind = mechName.toLowerCase() as 'agrihand' | 'lifter' | 'constructoid';
      const spec = BIOTECH_MECH_SPECS[kind];
      const stPre = mechCol.resources.steel;
      const cpPre = mechCol.resources.component;
      const gRes = gestateLiveHelperMech(mechCol, mechName);
      check(
        gRes.ok &&
          gRes.steelSpent === spec.cost.steel &&
          gRes.componentSpent === spec.cost.component &&
          mechCol.resources.steel === stPre - spec.cost.steel &&
          mechCol.resources.component === cpPre - spec.cost.component,
        `gestateLiveHelperMech(${mechName}) must debit exact ${spec.cost.steel} Steel and ${spec.cost.component} Components`
      );
    }
    check(
      getLiveNorlandCourtState(mechCol).gestationJobs.length === 3,
      'All 3 helper mech gestation jobs must be queued'
    );

    // Advance 4 powered days (Day 10 -> Day 14) -> all 3 finish gestation (2.5d, 3.0d, 3.5d)
    mechCol.day = 14;
    mechCol.gameTime = 14 * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(mechCol, 1 / 30);

    const readyMechSt = getLiveNorlandCourtState(mechCol);
    const readySummary = getLiveNorlandCourtSummary(mechCol);
    check(
      readyMechSt.gestationJobs.length === 0 &&
        readyMechSt.helperMechs.length === 3 &&
        readySummary.activeAgrihands === 1 &&
        readySummary.activeLifters === 1 &&
        readySummary.activeConstructoids === 1,
      `All 3 helper mechs must complete gestation after 4 powered days (active=${readySummary.totalActiveMechs}, jobs=${readyMechSt.gestationJobs.length})`
    );

    // Verify live labor bonuses on Day 14 -> Day 15:
    // - Agrihand boosts cropGrowth & adds raw_food
    // - Lifter hauls groundItems into s.resources
    // - Constructoid repairs damaged structure HP
    const mcx = Math.floor(mechCol.width / 2);
    const mcy = Math.floor(mechCol.height / 2);
    mechCol.tiles[mcy + 2][mcx].crop = 'rice';
    mechCol.tiles[mcy + 2][mcx].cropGrowth = 0.4;
    mechCol.groundItems.push({
      id: 'gi-test-wood',
      type: 'wood',
      amount: 15,
      x: mcx + 2,
      y: mcy + 2,
    });
    const damagedBench = mechCol.tiles[mcy][mcx].structure!;
    damagedBench.hp = Math.max(1, damagedBench.maxHp - 30);
    const rawFoodBefore = mechCol.resources.raw_food;
    const woodBefore = mechCol.resources.wood;
    const benchHpBefore = damagedBench.hp;

    mechCol.day = 15;
    mechCol.gameTime = 15 * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(mechCol, 1 / 30);

    check(
      mechCol.resources.raw_food > rawFoodBefore &&
        mechCol.tiles[mcy + 2][mcx].cropGrowth > 0.4,
      `Active Agrihand must harvest raw food (${rawFoodBefore}->${mechCol.resources.raw_food}) and accelerate crop growth (${mechCol.tiles[mcy + 2][mcx].cropGrowth})`
    );
    check(
      mechCol.resources.wood === woodBefore + 15 &&
        mechCol.groundItems.length === 0 &&
        getLiveNorlandCourtState(mechCol).totalMechHaulTrips > 0,
      `Active Lifter must haul ground wood into stockpile (${woodBefore}->${mechCol.resources.wood}) and log haul trips`
    );
    check(
      damagedBench.hp > benchHpBefore &&
        getLiveNorlandCourtState(mechCol).totalMechBuildWork > 0,
      `Active Constructoid must repair damaged structure HP (${benchHpBefore}->${damagedBench.hp})`
    );

    // Power loss halts active Helper Mechs cleanly (zero freebies unpowered)
    mechCol.tiles[mcy][mcx + 1].structure = null;
    mechCol.tiles[mcy][mcx + 2].structure = null;
    markGridDirty(mechCol);
    const unpoweredSummary = getLiveNorlandCourtSummary(mechCol);
    check(
      !unpoweredSummary.gridPowered && unpoweredSummary.totalActiveMechs === 0,
      'Unpowered colony must halt active Helper Mechs cleanly'
    );

    // 8. Compact persistence (< 2.5 KB), Day-61 Autopilot save (< 116 KB) & lossless reload
    const autoCol = makeWave39Colony(390610, 61, 12);
    createdSlotIds.push(autoCol.colonyId);
    (autoCol.research.unlocked as Record<string, boolean>).biotech_gestation = true;
    startHandsFree(autoCol);
    activateAutopilot(autoCol);
    stepLiveRuntimeBridge(autoCol, 1 / 30);
    renewLiveStewardMandate(autoCol, getLiveNorlandCourtState(autoCol).mandates[0].stewardId);
    transcribeLiveKnowledgeBook(autoCol, 'book-frontier-agronomy');
    gestateLiveHelperMech(autoCol, 'Agrihand');
    gestateLiveHelperMech(autoCol, 'Lifter');
    gestateLiveHelperMech(autoCol, 'Constructoid');
    stopAutopilot(autoCol);

    const autoAug = autoCol as unknown as {
      livingExpansion?: { norlandCourt?: unknown };
    };
    const payloadBytes = new TextEncoder().encode(
      JSON.stringify(autoAug.livingExpansion?.norlandCourt ?? {})
    ).length;
    check(
      payloadBytes > 0 && payloadBytes < 2560,
      `Compact livingExpansion.norlandCourt payload must stay strictly < 2.5 KB (got ${payloadBytes} B)`
    );

    const saveRes = saveGame(autoCol);
    check(saveRes.ok, `Day 61 Autopilot saveGame must succeed (${saveRes.error ?? ''})`);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      (saveRes.bytes ?? 0) < 116 * 1024,
      `Full Day 61 Autopilot save with Live NorlandCourt & Helper Mechs must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    const reloaded = loadSaveSlot(autoCol.colonyId);
    check(reloaded !== null, 'loadSaveSlot must restore Day 61 Wave 39 colony');
    if (reloaded) {
      const rSt = getLiveNorlandCourtState(reloaded);
      check(
        rSt.mandates.length >= 1 &&
          rSt.totalMandatesRenewed === 1 &&
          rSt.totalBooksTranscribed === 1 &&
          rSt.gestationJobs.length === 3 &&
          rSt.books.some((b) => b.id === 'book-frontier-agronomy' && b.copies === 2),
        `Reloaded save must losslessly preserve mandates, transcribed books, and 3 gestating helper mechs (jobs=${rSt.gestationJobs.length}, renewed=${rSt.totalMandatesRenewed})`
      );
    }

    // 9. 30Hz === 60Hz Deterministic Parity crossing Day 10 -> Day 11
    const parityCrew = generateStartingCrew('crashlanded', false);
    const runParity = (hz: 30 | 60) => {
      const pCol = makeWave39Colony(390999, 10, 22, parityCrew);
      (pCol.research.unlocked as Record<string, boolean>).biotech_gestation = true;
      stepLiveRuntimeBridge(pCol, 1 / hz);
      // Seed an active schemer, a gestating Constructoid, and an active Agrihand
      const pSt = getLiveNorlandCourtState(pCol);
      const targetNobleId = pSt.nobles[1]?.nobleId ?? pSt.nobles[0].nobleId!;
      setLiveNorlandCourtState(pCol, {
        ...pSt,
        nobles: pSt.nobles.map((n) =>
          n.nobleId === targetNobleId
            ? { ...n, loyalty: 20, ambition: 80, jealousy: 45, personalSilver: 100 }
            : n
        ),
        helperMechs: [
          {
            id: 'mech_agrihand_d10_1',
            kind: 'agrihand',
            gestatedDay: 10,
            chargePct: 100,
            active: true,
          },
        ],
      });
      gestateLiveHelperMech(pCol, 'Constructoid');

      const dt = 1 / hz;
      const totalSeconds = 20; // crosses 22:00 -> 02:00 next day (Day 10 -> Day 11)
      const ticks = totalSeconds * hz;
      for (let i = 0; i < ticks; i++) {
        stepSimulation(pCol, dt);
      }
      return {
        day: pCol.day,
        silver: pCol.resources.silver,
        steel: pCol.resources.steel,
        wood: pCol.resources.wood,
        rawFood: pCol.resources.raw_food,
        component: pCol.resources.component,
        st: getLiveNorlandCourtState(pCol),
        summary: getLiveNorlandCourtSummary(pCol),
      };
    };

    const r30 = runParity(30);
    const r60 = runParity(60);
    check(
      r30.day === r60.day &&
        r30.day >= 11 &&
        r30.silver === r60.silver &&
        r30.steel === r60.steel &&
        r30.wood === r60.wood &&
        r30.rawFood === r60.rawFood &&
        r30.component === r60.component,
      `30Hz vs 60Hz core day/resources must match bit-for-bit (d=${r30.day}/${r60.day}, Ag=${r30.silver}/${r60.silver}, St=${r30.steel}/${r60.steel}, Rf=${r30.rawFood}/${r60.rawFood})`
    );
    check(
      r30.st.nobles.some((n) => n.isSchemer) &&
        r30.st.totalMechRawFoodHarvested > 0 &&
        JSON.stringify(r30.st) === JSON.stringify(r60.st) &&
        JSON.stringify(r30.summary) === JSON.stringify(r60.summary),
      `30Hz vs 60Hz Wave 39 Live NorlandCourt & Helper Mechs states and summaries must match bit-for-bit (schemer=${r30.st.nobles.some((n) => n.isSchemer)}, food=${r30.st.totalMechRawFoodHarvested}, stEq=${JSON.stringify(r30.st) === JSON.stringify(r60.st)}, sumEq=${JSON.stringify(r30.summary) === JSON.stringify(r60.summary)}, powered=${r30.summary.gridPowered}/${r60.summary.gridPowered})`
    );

    // Silence unused constant lint if needed by checking cap > 0
    check(MAX_COLONY_HELPER_MECHS === 6, 'Biotech helper mech hard cap must remain 6');

    return {
      assertions,
      detail: `Wave 39 live Norland Court & Biotech Helper Mechs bridge verified (Day 1-9 untouched, Day 10+ lazy-init, 3-day Steward mandates + paid renewal, Schemer bribes + paid counter-plot, Knowledge Books transcription + sole-master mortal loss, Agrihand/Lifter/Constructoid real Steel+Component gestation + powered labor bonuses, payload=${payloadBytes}B < 2.5KB, full Day-61 save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random()).`,
    };
  } finally {
    for (const id of createdSlotIds) {
      try {
        deleteSaveSlot(id);
      } catch {
        // ignore cleanup error
      }
    }
    restoreLs();
  }
}

if (process.argv[1]?.includes('wave39LiveCourtMechsBridge.test')) {
  const res = runWave39LiveCourtMechsBridgeTests();
  console.log(`PASS wave39LiveCourtMechsBridge (${res.assertions} assertions) — ${res.detail}`);
}
