import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  LIVE_DYNASTY_START_DAY,
  LIVE_INNOVATION_START_DAY,
  fundLiveColonyInnovation,
  getLiveAiMindStream,
  getLiveDynastyInnovSnapshot,
  stepLiveRuntimeBridge,
  type CompactLiveDynastyInnovSave,
  type DynastyChildStage,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Structure, StructureType } from '../src/game/types';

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

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.fire = 0;
      t.filth = 0;
    }
  }
}

function buildBoxRoom(
  s: GameState,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor'
): void {
  const doorDx = Math.floor((w - 1) / 2);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const t = s.tiles[y + dy][x + dx];
      if (edge) {
        const type: Structure['type'] = dy === h - 1 && dx === doorDx ? 'door' : wall;
        const hp = STRUCTURES[type].maxHp;
        t.structure = { type, hp, maxHp: hp };
      } else {
        t.terrain = floor;
      }
    }
  }
}

function placeBuilt(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
}

function makeWave43Colony(
  seed = 430101,
  day = 12,
  hour = 10,
  crewOverride?: ReturnType<typeof generateStartingCrew>
): GameState {
  const s = runWithClock({ rng: seed, sequence: 43000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave43Dynasty-${seed}`,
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
    )
  );
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  clearArea(s, cx - 18, cy - 18, cx + 18, cy + 18);
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.groundItems = [];
  s.crashPods = [];
  s.projectiles = [];
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.pendingEvent = null;
  s.nextEventAt = 1e9;
  s.day = day;
  s.hour = hour;
  s.season = 'summer';
  s.gameTime = day * SECONDS_PER_DAY + (hour / 24) * SECONDS_PER_DAY;
  s.speed = 1;
  s.weather = { type: 'clear', endsAt: 1e9 };

  while (s.pawns.length < 5) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `w43-pawn-${idx}`,
      name: `Citizen ${idx}`,
      thoughts: [],
      memories: [],
      skills: { ...base.skills, construction: 9, intellectual: 9 },
      roles: { ...base.roles, builder: true, hauler: true },
    });
  }
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 90;
    p.rest = 90;
    p.mood = 84;
    p.targetMood = 84;
    p.mentalBreakUntil = 0;
    p.x = cx - 2 + i;
    p.y = cy + 2;
    p.skills.intellectual = Math.max(7, p.skills.intellectual);
    p.skills.construction = Math.max(7, p.skills.construction);
  }

  buildBoxRoom(s, cx - 7, cy - 5, 5, 4, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy - 4, 'bed');
  placeBuilt(s, cx - 5, cy - 4, 'bed');
  placeBuilt(s, cx - 4, cy - 4, 'bed');
  placeBuilt(s, cx - 6, cy - 3, 'bed');
  placeBuilt(s, cx - 4, cy - 3, 'bed');

  buildBoxRoom(s, cx + 1, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx + 2, cy - 4, 'research_bench');
  placeBuilt(s, cx + 3, cy - 4, 'forge');
  placeBuilt(s, cx + 4, cy - 4, 'table');

  buildBoxRoom(s, cx - 7, cy + 4, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy + 5, 'hearth_cafe');
  placeBuilt(s, cx - 5, cy + 5, 'tavern_bar');
  placeBuilt(s, cx - 4, cy + 5, 'table');

  placeBuilt(s, cx - 10, cy - 1, 'solar_panel');
  placeBuilt(s, cx - 10, cy, 'geothermal_generator');
  placeBuilt(s, cx - 11, cy - 1, 'battery');
  s.batteryCharge = 240;

  s.resources.wood = 800;
  s.resources.stone = 700;
  s.resources.steel = 600;
  s.resources.component = 30;
  s.resources.meal = 80;
  s.resources.raw_food = 80;
  s.resources.medicine = 25;
  s.resources.silver = 550;
  s.resources.chemfuel = 100;

  startHandsFree(s);
  setPolicy(s, { mode: 'delegate', radius: 24, reserve: 30, woodTarget: 120 });
  activateAutopilot(s);
  if (s.autonomy) s.autonomy.nextCheck = 1e9;
  markGridDirty(s);
  return s;
}

export function runWave43LiveDynastyKidsBridgeTests(): {
  assertions: number;
  detail: string;
} {
  let assertions = 0;
  const check = (cond: boolean, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 43 Live Dynasty & Kids Bridge FAIL: ${msg}`);
    }
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  try {
    // ------------------------------------------------------------------------
    // 1. Strict Day 1-11 untouched & pure read-only getLiveDynastyInnovSnapshot
    // ------------------------------------------------------------------------
    check(
      LIVE_DYNASTY_START_DAY === 12 && LIVE_INNOVATION_START_DAY === 14,
      `Unlock days must be 12/14 (got ${LIVE_DYNASTY_START_DAY}/${LIVE_INNOVATION_START_DAY})`
    );

    for (const earlyDay of [1, 6, 11]) {
      const early = makeWave43Colony(430000 + earlyDay, earlyDay, 10);
      const keysBefore = Object.keys(early).sort().join(',');

      const snapBefore = getLiveDynastyInnovSnapshot(early);
      check(
        !snapBefore.initialized &&
          !snapBefore.dynastyUnlocked &&
          !snapBefore.innovationUnlocked &&
          snapBefore.saveBytes === 0 &&
          snapBefore.marriages.length === 0 &&
          snapBefore.children.length === 0 &&
          snapBefore.innovations.length === 0,
        `Day ${earlyDay} pure getter must report uninitialized/locked with 0 bytes`
      );
      check(
        Object.keys(early).sort().join(',') === keysBefore &&
          !(early as unknown as { livingExpansion?: { dynastyInnov?: unknown } }).livingExpansion
            ?.dynastyInnov &&
          !(early as unknown as { wave43DynastyInnov?: unknown }).wave43DynastyInnov,
        `Day ${earlyDay} getLiveDynastyInnovSnapshot must not mutate GameState`
      );

      stepLiveRuntimeBridge(early, 1 / 30);
      early.gameTime += 25;
      stepLiveRuntimeBridge(early, 1 / 30);

      const earlyFund = fundLiveColonyInnovation(early, 'thermal-reclaim');
      const snapAfterEarly = getLiveDynastyInnovSnapshot(early);
      check(
        !earlyFund.ok &&
          earlyFund.reason === 'too_early' &&
          !(early as unknown as { livingExpansion?: { dynastyInnov?: unknown } }).livingExpansion
            ?.dynastyInnov &&
          !(early as unknown as { wave43DynastyInnov?: unknown }).wave43DynastyInnov &&
          !snapAfterEarly.initialized &&
          snapAfterEarly.saveBytes === 0,
        `Day ${earlyDay} stepLiveRuntimeBridge & fundLiveColonyInnovation must leave dynastyInnov 100% untouched`
      );
      stopAutopilot(early);
    }

    // ------------------------------------------------------------------------
    // 2. Day 12+ weddings, Day 13+ child schooling progression (infant -> young_adult)
    //    & Day 12-13 innovation shield
    // ------------------------------------------------------------------------
    const col = makeWave43Colony(430012, 12, 10);
    stepLiveRuntimeBridge(col, 1 / 30);

    const le12 = (
      col as unknown as { livingExpansion?: { dynastyInnov?: CompactLiveDynastyInnovSave } }
    ).livingExpansion?.dynastyInnov;
    const mirror12 = (col as unknown as { wave43DynastyInnov?: CompactLiveDynastyInnovSave })
      .wave43DynastyInnov;
    const snap12 = getLiveDynastyInnovSnapshot(col);

    check(
      Boolean(le12 && mirror12 && le12.v === 1 && le12.d === 12) &&
        snap12.initialized &&
        snap12.dynastyUnlocked &&
        !snap12.innovationUnlocked &&
        snap12.marriages.length === 1 &&
        snap12.totalWeddings === 1 &&
        snap12.innovations.length === 0,
      `Day 12 must initialize dynasty with 1 wedding and 0 innovations (weddings=${snap12.marriages.length}, innov=${snap12.innovations.length})`
    );

    // Day 13: newborn child arrives as infant with inherited trait & mentor; still 0 innovations
    col.day = 13;
    col.gameTime += SECONDS_PER_DAY;
    stepLiveRuntimeBridge(col, 1 / 30);
    const snap13 = getLiveDynastyInnovSnapshot(col);
    const firstChild13 = snap13.children[0];
    check(
      Boolean(firstChild13) &&
        firstChild13.stage === 'infant' &&
        firstChild13.schoolingPct === 0 &&
        firstChild13.inheritedTrait.length > 0 &&
        Boolean(firstChild13.mentorId && firstChild13.mentorName) &&
        snap13.innovations.length === 0,
      `Day 13 must spawn infant child with inherited trait & mentor while keeping innovations locked (child=${JSON.stringify(firstChild13)}, innov=${snap13.innovations.length})`
    );

    // Advance Days 14 -> 18 to observe full stage progression: infant -> child -> apprentice -> young_adult
    const stagesSeen = new Set<DynastyChildStage>([firstChild13.stage]);
    let prevSchooling = firstChild13.schoolingPct;
    let proposalOnDay14Id: string | null = null;

    for (let nextDay = 14; nextDay <= 18; nextDay++) {
      col.day = nextDay;
      col.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(col, 1 / 30);
      const snap = getLiveDynastyInnovSnapshot(col);
      const c0 = snap.children.find((c) => c.id === firstChild13.id);
      check(Boolean(c0), `Child ${firstChild13.id} must remain tracked on Day ${nextDay}`);
      stagesSeen.add(c0!.stage);
      check(
        c0!.schoolingPct >= prevSchooling && c0!.schoolingPct <= 100,
        `Schooling must progress monotonically 0..100% (prev=${prevSchooling}, now=${c0!.schoolingPct})`
      );
      prevSchooling = c0!.schoolingPct;

      if (nextDay === 14) {
        check(
          snap.innovationUnlocked && snap.innovations.length >= 1,
          `Day 14 must unlock Colony Innovation Proposals (got ${snap.innovations.length})`
        );
        proposalOnDay14Id = snap.innovations[0].id;
      }
    }

    const snap18 = getLiveDynastyInnovSnapshot(col);
    const graduatedChild = snap18.children.find((c) => c.id === firstChild13.id)!;
    check(
      stagesSeen.has('infant') &&
        stagesSeen.has('child') &&
        stagesSeen.has('apprentice') &&
        stagesSeen.has('young_adult') &&
        graduatedChild.stage === 'young_adult' &&
        graduatedChild.schoolingPct === 100 &&
        graduatedChild.graduatedDay !== null &&
        snap18.totalGraduations >= 1,
      `Child must traverse infant->child->apprentice->young_adult to 100% graduation (seen=${Array.from(stagesSeen).join(',')}, pct=${graduatedChild.schoolingPct})`
    );

    // ------------------------------------------------------------------------
    // 3. Day 14+ paid fundLiveColonyInnovation (real cost, zero freebies, breakthrough)
    // ------------------------------------------------------------------------
    const innovCol = makeWave43Colony(430014, 14, 10);
    stepLiveRuntimeBridge(innovCol, 1 / 30);
    const innovSnap0 = getLiveDynastyInnovSnapshot(innovCol);
    check(
      innovSnap0.innovations.length >= 1 && Boolean(proposalOnDay14Id),
      'Day 14 colony must have at least one open innovation proposal'
    );
    const targetProp = innovSnap0.innovations[0];

    // Zero freebies on broke colony
    const brokeCol = makeWave43Colony(430015, 14, 10);
    brokeCol.resources.wood = 5;
    brokeCol.resources.steel = 5;
    brokeCol.resources.silver = 5;
    brokeCol.resources.component = 0;
    stepLiveRuntimeBridge(brokeCol, 1 / 30);
    const brokeProp = getLiveDynastyInnovSnapshot(brokeCol).innovations[0];
    const brokeRes = fundLiveColonyInnovation(brokeCol, brokeProp.id);
    check(
      !brokeRes.ok &&
        brokeRes.reason === 'insufficient_resources' &&
        brokeCol.resources.wood === 5 &&
        brokeCol.resources.steel === 5 &&
        brokeCol.resources.silver === 5 &&
        brokeCol.resources.component === 0 &&
        getLiveDynastyInnovSnapshot(brokeCol).innovations[0].progressPct === 0,
      'Zero freebies: broke colony must fail fundLiveColonyInnovation with 0 resource deduction'
    );
    stopAutopilot(brokeCol);

    // Paid tranche 1 -> in_progress (50%)
    const woodBefore = innovCol.resources.wood;
    const steelBefore = innovCol.resources.steel;
    const silverBefore = innovCol.resources.silver;
    const compBefore = innovCol.resources.component ?? 0;

    const fund1 = fundLiveColonyInnovation(innovCol, targetProp.id);
    check(
      fund1.ok &&
        fund1.reason === 'funded' &&
        fund1.status === 'in_progress' &&
        fund1.progressPct === 50 &&
        !fund1.breakthroughReached &&
        innovCol.resources.wood === woodBefore - targetProp.cost.wood &&
        innovCol.resources.steel === steelBefore - targetProp.cost.steel &&
        innovCol.resources.silver === silverBefore - targetProp.cost.silver &&
        (innovCol.resources.component ?? 0) === compBefore - targetProp.cost.component,
      `First paid funding tranche must deduct exact real cost and reach 50% (got ${JSON.stringify(fund1)})`
    );

    // Paid tranche 2 -> completed breakthrough (100%)
    const fund2 = fundLiveColonyInnovation(innovCol, targetProp.id);
    const innovSnapDone = getLiveDynastyInnovSnapshot(innovCol);
    const doneProp = innovSnapDone.innovations.find((x) => x.id === targetProp.id)!;
    check(
      fund2.ok &&
        fund2.reason === 'breakthrough' &&
        fund2.status === 'completed' &&
        fund2.progressPct === 100 &&
        fund2.breakthroughReached &&
        doneProp.status === 'completed' &&
        doneProp.breakthroughDay === 14 &&
        innovSnapDone.totalBreakthroughs >= 1,
      `Second paid funding tranche must achieve 100% breakthrough (got ${JSON.stringify(fund2)})`
    );

    // Duplicate funding after breakthrough must fail cleanly with 0 deduction
    const silverAfterDone = innovCol.resources.silver;
    const fund3 = fundLiveColonyInnovation(innovCol, targetProp.id);
    check(
      !fund3.ok &&
        fund3.reason === 'already_completed' &&
        innovCol.resources.silver === silverAfterDone,
      'Funding an already completed innovation must return already_completed with 0 cost'
    );

    // Verify plain-English Chronicle & AI Mind Thought Stream entries (weddings, graduations, breakthroughs)
    const mindCol = getLiveAiMindStream(col);
    const mindInnov = getLiveAiMindStream(innovCol);
    const dynastyThoughts = mindCol.thoughts.filter(
      (t) => t.actorId === 'colony_dynasty_steward'
    );
    const innovThoughts = mindInnov.thoughts.filter(
      (t) => t.actorId === 'colony_innovation_lead'
    );
    const weddingNews = (col.campNews?.entries ?? []).filter((e) =>
      e.title.includes('Colony Wedding')
    );
    const gradNews = (col.campNews?.entries ?? []).filter((e) =>
      e.title.includes('Schooling Graduation')
    );
    const breakthroughNews = (innovCol.campNews?.entries ?? []).filter((e) =>
      e.title.includes('Innovation Breakthrough')
    );

    check(
      dynastyThoughts.length >= 2 &&
        innovThoughts.length >= 2 &&
        weddingNews.length >= 1 &&
        gradNews.length >= 1 &&
        breakthroughNews.length >= 1 &&
        [...weddingNews, ...gradNews, ...breakthroughNews].every(
          (e) => !e.title.includes('_') && !e.text.includes('_')
        ),
      `Weddings, graduations, and breakthroughs must emit plain-English Chronicle & AI Mind entries (dynT=${dynastyThoughts.length}, innT=${innovThoughts.length}, wed=${weddingNews.length}, grad=${gradNews.length}, bt=${breakthroughNews.length})`
    );
    stopAutopilot(col);
    stopAutopilot(innovCol);

    // ------------------------------------------------------------------------
    // 4. Compact payload < 1.2 KB, Day-61 save < 116 KB & lossless reload
    // ------------------------------------------------------------------------
    const day61 = makeWave43Colony(430061, 61, 10);
    stepLiveRuntimeBridge(day61, 1 / 30);
    // Advance 2 days to populate wedding + child + innovation, then fund innovation
    day61.day = 62;
    day61.gameTime += SECONDS_PER_DAY;
    stepLiveRuntimeBridge(day61, 1 / 30);
    const d61Prop = getLiveDynastyInnovSnapshot(day61).innovations[0];
    if (d61Prop) {
      fundLiveColonyInnovation(day61, d61Prop.id);
    }

    const d61SnapBefore = getLiveDynastyInnovSnapshot(day61);
    check(
      d61SnapBefore.initialized &&
        d61SnapBefore.saveBytes > 0 &&
        d61SnapBefore.saveBytes < 1228,
      `Day-61 dynastyInnov compact payload must stay strictly < 1.2 KB (got ${d61SnapBefore.saveBytes}B)`
    );

    const saveRes = saveGame(day61);
    check(saveRes.ok, `Day-61 saveGame must succeed (${saveRes.error ?? ''})`);
    createdSlotIds.push(day61.colonyId);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      saveKb > 1 && saveKb < 116,
      `Full Day-61 Autopilot save with Live Dynasty & Innovation must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    const loaded = loadSaveSlot(day61.colonyId);
    check(loaded !== null, 'Day-61 save with Live Dynasty & Innovation must load cleanly');
    const reloadedSnap = getLiveDynastyInnovSnapshot(loaded!);
    check(
      reloadedSnap.initialized &&
        reloadedSnap.lastEvaluatedDay === d61SnapBefore.lastEvaluatedDay &&
        reloadedSnap.lastEvaluatedBucket === d61SnapBefore.lastEvaluatedBucket &&
        reloadedSnap.totalWeddings === d61SnapBefore.totalWeddings &&
        reloadedSnap.totalGraduations === d61SnapBefore.totalGraduations &&
        reloadedSnap.totalBreakthroughs === d61SnapBefore.totalBreakthroughs &&
        reloadedSnap.marriages.length === d61SnapBefore.marriages.length &&
        reloadedSnap.children.length === d61SnapBefore.children.length &&
        reloadedSnap.innovations.length === d61SnapBefore.innovations.length,
      'Save/load round-trip must losslessly preserve Live Dynasty & Innovation state'
    );
    stopAutopilot(day61);

    // ------------------------------------------------------------------------
    // 5. 30Hz === 60Hz deterministic parity
    // ------------------------------------------------------------------------
    const crewTemplate = generateStartingCrew('crashlanded', false);
    const runParity = (hz: 30 | 60) => {
      const simCol = makeWave43Colony(430777, 14, 10, crewTemplate);
      const dt = 1 / hz;
      const totalTicks = 20 * hz; // 20 full seconds on Day 14
      for (let i = 0; i < totalTicks; i++) {
        stepSimulation(simCol, dt);
      }
      const snap = getLiveDynastyInnovSnapshot(simCol);
      const raw = (
        simCol as unknown as {
          livingExpansion?: { dynastyInnov?: CompactLiveDynastyInnovSave };
        }
      ).livingExpansion?.dynastyInnov;
      stopAutopilot(simCol);
      return {
        snap,
        wire: JSON.stringify(raw),
      };
    };

    const r30 = runParity(30);
    const r60 = runParity(60);
    check(
      r30.snap.initialized &&
        r30.wire === r60.wire &&
        JSON.stringify(r30.snap) === JSON.stringify(r60.snap),
      `30Hz === 60Hz Live Dynasty & Innovation parity must match bit-for-bit (wireEq=${r30.wire === r60.wire}, lb30=${r30.snap.lastEvaluatedBucket}, lb60=${r60.snap.lastEvaluatedBucket})`
    );

    // ------------------------------------------------------------------------
    // 6. Static 0 Math.random() audit on Wave 43 bridge
    // ------------------------------------------------------------------------
    const bridgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
      'utf8'
    );
    const w43Idx = bridgeSrc.indexOf(
      'Wave 43 Track 2 — Live Marriages, Children, Schooling & Colony Innovation Bridge'
    );
    const pubIdx = bridgeSrc.indexOf('// Public Entry Points', w43Idx);
    const w43Slice = w43Idx >= 0 && pubIdx > w43Idx ? bridgeSrc.slice(w43Idx, pubIdx) : '';

    check(
      w43Slice.length > 500 && !w43Slice.includes('Math.random('),
      'Wave 43 live dynasty & innovation bridge must contain 0 Math.random() calls'
    );

    return {
      assertions,
      detail: `Wave 43 live Dynasty (Marriages/Children/Schooling) & Colony Innovation bridge verified (Day 1-11 untouched, Day 12+ weddings & infant->young_adult schooling graduation, Day 14+ innovation proposals & paid funding, payload=${d61SnapBefore.saveBytes}B < 1.2KB, Day-61 save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random()).`,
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

if (process.argv[1]?.includes('wave43LiveDynastyKidsBridge.test')) {
  const res = runWave43LiveDynastyKidsBridgeTests();
  console.log(`PASS wave43LiveDynastyKidsBridge (${res.assertions} assertions) — ${res.detail}`);
}
