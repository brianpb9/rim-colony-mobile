import { chooseUtilityJob } from '../src/game/ai/utility';
import { placeBatch } from '../src/game/ai/workshop';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import {
  getLiveColonyRuntimeSnapshot,
  stepLiveRuntimeBridge,
} from '../src/game/liveRuntimeBridge';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  getCivicPolitics16State,
  getEffectiveFestivalWorkMultiplier,
  isColonyFestivalDay,
  triggerColonyFestival,
} from '../src/game/social/civicPolitics16';
import { getPawnPsychology } from '../src/game/social/social';
import {
  enactColonyEdict,
  getActiveColonyEdicts,
  getSocietyLegacy16State,
  repealColonyEdict,
} from '../src/game/social/societyLegacy16';
import { deleteSaveSlot, exportSaveJson, saveNewColony } from '../src/game/storage';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeColony(seed = 14012026): GameState {
  return runWithClock({ rng: seed, sequence: 94000, remainder: 0 }, () =>
    createInitialGameState(
      'Hearthwatch',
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
}

function clearArea(s: GameState, cx: number, cy: number, radius = 8): void {
  for (let y = Math.max(2, cy - radius); y <= Math.min(s.height - 3, cy + radius); y++) {
    for (let x = Math.max(2, cx - radius); x <= Math.min(s.width - 3, cx + radius); x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.fire = 0;
      t.filth = 0;
      t.zone = 'none';
    }
  }
  s.groundItems = [];
  markGridDirty(s);
}

function placeStructure(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>,
  hpOverride?: number
): void {
  const maxHp = STRUCTURES[type].maxHp;
  const t = s.tiles[y][x];
  t.terrain = 'grass';
  t.natural = 'none';
  t.structure = { type, hp: hpOverride ?? maxHp, maxHp };
  t.blueprint = null;
  t.designation = 'none';
  t.fire = 0;
  markGridDirty(s);
}

function buildEnclosedRoom(
  s: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  interior: Array<{ dx: number; dy: number; type: Exclude<StructureType, 'wood_floor' | 'stone_floor'> }>
): void {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const x = x0 + dx;
      const y = y0 + dy;
      const isBorder = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const isDoor = dy === h - 1 && dx === Math.floor(w / 2);
      if (isDoor) {
        placeStructure(s, x, y, 'door');
      } else if (isBorder) {
        placeStructure(s, x, y, 'wood_wall');
      } else {
        const t = s.tiles[y][x];
        t.terrain = 'grass';
        t.natural = 'none';
        t.structure = null;
        t.blueprint = null;
        t.fire = 0;
      }
    }
  }
  for (const item of interior) {
    placeStructure(s, x0 + item.dx, y0 + item.dy, item.type);
  }
  markGridDirty(s);
}

function resetPawnForEval(pawn: Pawn, x: number, y: number): void {
  pawn.x = x;
  pawn.y = y;
  pawn.dead = false;
  pawn.downed = false;
  pawn.drafted = false;
  pawn.bleeding = 0;
  pawn.hp = pawn.maxHp;
  pawn.illness = undefined;
  pawn.bodyParts = undefined;
  pawn.food = 82;
  pawn.rest = 84;
  pawn.joy = 76;
  pawn.social = 76;
  pawn.mood = 72;
  pawn.age = 28;
  pawn.isYouth = false;
  pawn.carrying = null;
  pawn.path = [];
  pawn.thoughts = [];
  pawn.memories = [];
  pawn.mourning = undefined;
  pawn.promiseBrokenAtDay = undefined;
  pawn.mentalBreakUntil = 0;
  pawn.job = { type: 'idle', label: 'Idle' };
  pawn.lastDecisionTrace = [];
  pawn.lastWorkReason = '';
}

function findTraceScore(pawn: Pawn, jobType: Pawn['job']['type'], labelHint?: string): number | null {
  const entry = (pawn.lastDecisionTrace ?? []).find(
    (e) => e.jobType === jobType && (!labelHint || e.label.toLowerCase().includes(labelHint.toLowerCase()))
  );
  return entry ? entry.score : null;
}

export function runWave14LiveCivicLoopTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`[wave14LiveCivicLoop] ${msg}`);
    assertions += 1;
  };

  if (typeof localStorage !== 'undefined') {
    localStorage.clear();
  }

  // =========================================================================
  // 1. Live Runtime Bridge: Daily Rollover Applies Edicts Once/Day (Days 1..3 + Day 4+)
  //    & Steps Organic Enterprises + Festivals + Compact Civic Highlights (<120 KB Save)
  // =========================================================================
  {
    const s = makeColony(140101);
    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    check(crew.length >= 3, 'Expected at least 3 starting colonists');

    for (const p of crew) {
      p.age = 28;
      p.isYouth = false;
      p.mood = 72;
      getPawnPsychology(p).stress = 10;
    }

    // Enact Double Watch Shifts on Day 2 (proves bridge runs edict effects even before Day 4)
    s.day = 2;
    s.hour = 9;
    s.gameTime = 240;
    s.speed = 1;
    const enactWatch = enactColonyEdict(s, 'double_watch_shifts');
    check(enactWatch.ok, 'Enacting double_watch_shifts should succeed');

    const stressBeforeDay2 = crew.map((p) => getPawnPsychology(p).stress);
    const moodBeforeDay2 = crew.map((p) => p.mood);

    stepLiveRuntimeBridge(s);
    const soc = getSocietyLegacy16State(s);
    check(soc.lastEdictEffectDay === 2, `Expected lastEdictEffectDay === 2 (got ${soc.lastEdictEffectDay})`);
    const day2StressDeltas: number[] = [];
    for (let i = 0; i < crew.length; i++) {
      const stressDelta = getPawnPsychology(crew[i]).stress - stressBeforeDay2[i];
      const moodDelta = crew[i].mood - moodBeforeDay2[i];
      day2StressDeltas.push(stressDelta);
      check(
        stressDelta >= 5 && stressDelta <= 8,
        `Day 2 double_watch_shifts must apply single-day stress (+5..+8 after bond resistance, never +14..+16; got +${stressDelta} for ${crew[i].name})`
      );
      check(
        moodDelta === -4,
        `Day 2 double_watch_shifts must apply -4 mood exactly ONCE (got ${moodDelta} for ${crew[i].name})`
      );
    }

    // Repeated ticks on the SAME Day 2 must NEVER double-apply daily edict effects
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    for (let i = 0; i < crew.length; i++) {
      check(
        getPawnPsychology(crew[i]).stress === stressBeforeDay2[i] + day2StressDeltas[i],
        `Repeated ticks on Day 2 must NOT stack stress for ${crew[i].name}`
      );
      check(
        crew[i].mood === moodBeforeDay2[i] - 4,
        `Repeated ticks on Day 2 must NOT stack mood penalty for ${crew[i].name}`
      );
    }

    // Roll over to Day 3 -> applies ONCE more (same single-day delta, never doubled)
    const stressBeforeDay3 = crew.map((p) => getPawnPsychology(p).stress);
    const moodBeforeDay3 = crew.map((p) => p.mood);
    s.day = 3;
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    check(soc.lastEdictEffectDay === 3, `Expected lastEdictEffectDay === 3 (got ${soc.lastEdictEffectDay})`);
    for (let i = 0; i < crew.length; i++) {
      const d3Stress = getPawnPsychology(crew[i]).stress - stressBeforeDay3[i];
      const d3Mood = crew[i].mood - moodBeforeDay3[i];
      check(
        d3Stress === day2StressDeltas[i],
        `Day 3 rollover must apply single-day stress once (expected +${day2StressDeltas[i]}, got +${d3Stress})`
      );
      check(d3Mood === -4, `Day 3 rollover must apply -4 mood once (got ${d3Mood})`);
    }

    // Now test Day 4+ rollover (where advanceCalendarLifeStages ALSO touches stepOrganicEnterprisesAndFestivals):
    // Verify daily edict effects STILL apply strictly ONCE (never double-applied on Day 4!)
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    clearArea(s, cx, cy, 8);
    placeStructure(s, cx, cy, 'tavern_bar');
    placeStructure(s, cx + 2, cy, 'hearth_cafe');
    s.resources.meal = 40;
    s.resources.raw_food = 40;
    s.resources.wood = 120;
    s.resources.silver = 100;
    const stressBeforeDay4 = crew.map((p) => getPawnPsychology(p).stress);
    const moodBeforeDay4 = crew.map((p) => p.mood);

    s.day = 4;
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);

    const cp = getCivicPolitics16State(s);
    check(soc.lastEdictEffectDay === 4, `Expected lastEdictEffectDay === 4 (got ${soc.lastEdictEffectDay})`);
    check(cp.lastOrganicEnterpriseDay === 4, `Expected lastOrganicEnterpriseDay === 4 (got ${cp.lastOrganicEnterpriseDay})`);
    check(
      cp.enterprises.filter((e) => e.active).length >= 1,
      `Day 4 rollover must organically open citizen tavern/cafe enterprises (got ${cp.enterprises.length})`
    );
    for (let i = 0; i < crew.length; i++) {
      const d4Delta = getPawnPsychology(crew[i]).stress - stressBeforeDay4[i];
      const d4Mood = crew[i].mood - moodBeforeDay4[i];
      check(
        d4Delta >= 5 && d4Delta <= 8 && d4Delta <= day2StressDeltas[i],
        `Day 4 rollover must apply double_watch_shifts stress ONCE (never doubled; got +${d4Delta})`
      );
      check(
        d4Mood === -4,
        `Day 4 rollover must apply double_watch_shifts mood ONCE (-4, never -8; got ${d4Mood})`
      );
    }

    // Roll over to Founding Day (Day 12) with Festival Charter active -> festival triggers & surfaces in recentCivicHighlights!
    const enactFest = enactColonyEdict(s, 'festival_charter');
    check(enactFest.ok, 'Enacting second edict festival_charter should succeed');
    s.resources.meal = 45;
    s.day = 12;
    s.gameTime += 30;
    stepLiveRuntimeBridge(s);

    check(isColonyFestivalDay(s), 'Founding Day (Day 12) rollover should trigger Colony Festival automatically');
    check(
      getEffectiveFestivalWorkMultiplier(s) < 1,
      `Festival Day + Festival Charter must set work mult < 1 (got ${getEffectiveFestivalWorkMultiplier(s)})`
    );

    const mealsAfterFest = s.resources.meal;
    // Extra same-day ticks must NOT re-trigger festival or re-spend meals
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    check(s.resources.meal === mealsAfterFest, 'Same-day bridge ticks must not re-spend festival meals');

    // Pure read-only snapshot checks: active festival, active charter edicts, citizen tavern/cafe highlights
    const jsonBeforeSnap = JSON.stringify({
      edicts: getActiveColonyEdicts(s),
      enterprises: cp.enterprises.length,
      festivals: cp.festivalHistory?.length ?? 0,
    });
    const snap = getLiveColonyRuntimeSnapshot(s);
    const jsonAfterSnap = JSON.stringify({
      edicts: getActiveColonyEdicts(s),
      enterprises: cp.enterprises.length,
      festivals: cp.festivalHistory?.length ?? 0,
    });
    check(jsonBeforeSnap === jsonAfterSnap, 'getLiveColonyRuntimeSnapshot must stay pure read-only');
    check(
      snap.recentCivicHighlights.length <= 6 && snap.recentCivicHighlights.length >= 3,
      `recentCivicHighlights must be capped cleanly at <=6 (got ${snap.recentCivicHighlights.length})`
    );
    check(
      snap.recentCivicHighlights.some((h) => h.includes('Festival Day:') && h.includes('Founding Day')),
      `recentCivicHighlights must surface active Festival Day (got ${JSON.stringify(snap.recentCivicHighlights)})`
    );
    check(
      snap.recentCivicHighlights.some(
        (h) =>
          h.includes('Charter Edicts (2):') &&
          h.includes('Double Watch Shifts') &&
          h.includes('Festival Charter')
      ),
      `recentCivicHighlights must surface active Charter Edicts count & labels (got ${JSON.stringify(snap.recentCivicHighlights)})`
    );
    check(
      snap.recentCivicHighlights.some((h) => h.includes('Citizen Taverns/Cafes (')),
      `recentCivicHighlights must surface organic citizen tavern/cafe count (got ${JSON.stringify(snap.recentCivicHighlights)})`
    );

    // Compact save size check (< 120 KB)
    const saved = saveNewColony(s);
    check(saved.ok, `saveNewColony should succeed (${saved.error ?? 'ok'})`);
    const exported = exportSaveJson(s.colonyId!);
    check(Boolean(exported), 'exportSaveJson should return payload');
    const saveBytes = Buffer.byteLength(exported!, 'utf8');
    check(saveBytes < 120 * 1024, `Save payload must remain < 120 KB (actual ${(saveBytes / 1024).toFixed(1)} KB)`);
    if (s.colonyId) deleteSaveSlot(s.colonyId);
  }

  // =========================================================================
  // 2. Utility AI: Open Hearth Hospitality, Festival Charter & Active Festival Day
  // =========================================================================
  {
    const s = makeColony(140202);
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    clearArea(s, cx, cy, 8);
    buildEnclosedRoom(s, cx - 2, cy - 2, 5, 5, [{ dx: 2, dy: 2, type: 'tavern_bar' }]);
    // Stockpile + loose wood nearby for a competing routine hauling task
    s.tiles[cy + 4][cx].zone = 'stockpile';
    s.groundItems.push({ id: 'gi_wood_1', type: 'wood', amount: 15, x: cx + 3.5, y: cy + 3.5 });
    markGridDirty(s);

    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const worker = crew[0];
    const buddy = crew[1];
    s.day = 6;
    s.hour = 11; // Midday non-hearth workday
    s.gameTime = 6 * 120 + 40;
    s.resources.meal = 30;
    s.resources.raw_food = 20;

    // 2A: Compare Open Hearth Hospitality daytime Tavern score (with no competing work)
    s.groundItems = [];
    resetPawnForEval(worker, cx, cy + 3);
    resetPawnForEval(buddy, cx + 2, cy + 3);
    worker.roles = { builder: false, miner: false, grower: false, cook: false, doctor: true, hauler: true, researcher: false };
    worker.priorities = { builder: 0, miner: 0, grower: 0, cook: 0, doctor: 2, hauler: 2, researcher: 0 };

    check(chooseUtilityJob(s, worker, 20, true), 'Baseline tavern evaluation should pick a job');
    const baselineTavernScore = findTraceScore(worker, 'recreation', 'Tavern');
    check(baselineTavernScore !== null, `Baseline trace should contain Tavern (got ${JSON.stringify(worker.lastDecisionTrace)})`);

    enactColonyEdict(s, 'open_hearth_hospitality');
    resetPawnForEval(worker, cx, cy + 3);
    check(chooseUtilityJob(s, worker, 20, true), 'Open Hearth evaluation should pick a job');
    const openHearthTavernScore = findTraceScore(worker, 'recreation', 'Tavern');
    const openHearthReason =
      worker.lastDecisionTrace?.find((e) => e.jobType === 'recreation')?.reason ?? '';
    check(
      openHearthTavernScore !== null && openHearthTavernScore > baselineTavernScore!,
      `open_hearth_hospitality must raise Tavern score (baseline=${baselineTavernScore}, openHearth=${openHearthTavernScore})`
    );
    check(
      openHearthReason.includes('Open Hearth Hospitality'),
      `Tavern decision trace must explain Open Hearth Hospitality (got "${openHearthReason}")`
    );

    // 2B: Festival Day + Festival Charter shifts colonist from routine hauling to Frontier Tavern celebration!
    repealColonyEdict(s, 'open_hearth_hospitality');
    s.groundItems = [{ id: 'gi_wood_fest', type: 'wood', amount: 15, x: cx + 2.5, y: cy + 3.5 }];
    resetPawnForEval(worker, cx, cy + 3);
    check(chooseUtilityJob(s, worker, 20, true), 'Baseline routine workday should pick hauling');
    check(
      worker.job.type === 'haul',
      `Without festival, midday worker should haul loose wood (got ${worker.job.type})`
    );

    enactColonyEdict(s, 'festival_charter');
    const festRes = triggerColonyFestival(s, 'harvest_feast');
    check(festRes.ok, `triggerColonyFestival should succeed: ${festRes.reason}`);
    check(
      getEffectiveFestivalWorkMultiplier(s) < 1,
      `Active Festival Day + Festival Charter must reduce work multiplier below 1 (got ${getEffectiveFestivalWorkMultiplier(s)})`
    );

    resetPawnForEval(worker, cx, cy + 3);
    check(chooseUtilityJob(s, worker, 20, true), 'Festival Day worker should pick a job');
    check(
      worker.job.type === 'recreation',
      `On active Festival Day with Tavern built, healthy worker should celebrate at Frontier Tavern instead of hauling (got ${worker.job.type}, trace=${JSON.stringify(worker.lastDecisionTrace)})`
    );
    const festTrace = worker.lastDecisionTrace?.find((e) => e.chosen);
    check(
      Boolean(festTrace && Number.isFinite(festTrace.score) && festTrace.reason.includes('Festival Day')),
      `Festival Day Tavern trace must be finite and explainable (got ${JSON.stringify(festTrace)})`
    );
  }

  // =========================================================================
  // 3. Utility AI: Double Watch Shifts (Defense Repair, Defense Build & Perimeter Watch)
  // =========================================================================
  {
    const s = makeColony(140303);
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    clearArea(s, cx, cy, 8);
    s.day = 5;
    s.hour = 13;
    s.gameTime = 5 * 120 + 60;

    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const guard = crew[0];
    guard.roles = { builder: true, miner: false, grower: false, cook: false, doctor: true, hauler: false, researcher: false };
    guard.priorities = { builder: 2, miner: 0, grower: 0, cook: 0, doctor: 2, hauler: 0, researcher: 0 };
    guard.skills.shooting = 8;

    // 3A: Damaged sandbag repair readiness boost
    placeStructure(s, cx + 2, cy, 'sandbag', 40);
    resetPawnForEval(guard, cx, cy);
    check(chooseUtilityJob(s, guard, 20, true), 'Baseline repair eval should succeed');
    const baseRepairScore = findTraceScore(guard, 'repair');
    check(baseRepairScore !== null, 'Baseline trace should include repair');

    enactColonyEdict(s, 'double_watch_shifts');
    resetPawnForEval(guard, cx, cy);
    check(chooseUtilityJob(s, guard, 20, true), 'Double Watch repair eval should succeed');
    const watchRepairScore = findTraceScore(guard, 'repair');
    const watchRepairReason = guard.lastDecisionTrace?.find((e) => e.jobType === 'repair')?.reason ?? '';
    check(
      watchRepairScore !== null && watchRepairScore > baseRepairScore!,
      `double_watch_shifts must boost defense repair score (base=${baseRepairScore}, watch=${watchRepairScore})`
    );
    check(
      watchRepairReason.includes('Double Watch Shifts'),
      `Repair trace must explain Double Watch Shifts (got "${watchRepairReason}")`
    );

    // 3B: Perimeter Watch patrol when perimeter risk / raider exists and sandbag is undamaged
    placeStructure(s, cx + 5, cy, 'sandbag'); // undamaged perimeter post > 2.2 tiles away
    s.tiles[cy][cx + 2].structure = null;
    markGridDirty(s);

    // Spawn an active raider at camp to create genuine raid risk (zero enemy nerfs!)
    const usedNames = new Set(s.pawns.map((p) => p.name));
    const raider = createColonist(cx + 12, cy, s.pawns.length, 'pistol', usedNames);
    raider.id = 'raider_watch_test';
    raider.faction = 'raider';
    raider.hp = 100;
    raider.maxHp = 100;
    s.pawns.push(raider);

    // Baseline without edict: no Perimeter Watch candidate
    repealColonyEdict(s, 'double_watch_shifts');
    resetPawnForEval(guard, cx, cy);
    chooseUtilityJob(s, guard, 20, true);
    check(
      guard.job.label !== 'Patrolling perimeter watch',
      'Without double_watch_shifts, guard should not start Double Watch perimeter patrol'
    );

    // With double_watch_shifts: guard patrols perimeter defenses
    enactColonyEdict(s, 'double_watch_shifts');
    resetPawnForEval(guard, cx, cy);
    check(chooseUtilityJob(s, guard, 20, true), 'Guard under double_watch_shifts should pick Perimeter Watch');
    check(
      guard.job.type === 'move' && guard.job.label === 'Patrolling perimeter watch',
      `Guard should patrol perimeter under double_watch_shifts when raider exists (got ${guard.job.type}: ${guard.job.label})`
    );
    check(raider.hp === 100, 'Double Watch Shifts must NEVER nerf raider HP');
  }

  // =========================================================================
  // 4. Utility AI: Guild Craft Standards (Boosts Crafting/Research ONLY When Food & Shelter Are Stable)
  // =========================================================================
  {
    const s = makeColony(140404);
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    clearArea(s, cx, cy, 8);
    placeStructure(s, cx + 1, cy, 'research_bench');
    placeStructure(s, cx - 1, cy, 'forge');
    s.day = 5;
    s.hour = 11;
    s.gameTime = 5 * 120 + 40;
    s.research.activeTech = 'stonecutting';
    s.resources.steel = 120;
    s.resources.wood = 160;

    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const artisan = crew[0];
    artisan.roles = { builder: true, miner: false, grower: false, cook: false, doctor: true, hauler: false, researcher: true };
    artisan.priorities = { builder: 2, miner: 0, grower: 0, cook: 0, doctor: 2, hauler: 0, researcher: 2 };

    // 4A: Unstable shelter (0 sheltered beds) & low food -> Guild Craft Standards must NOT boost research
    s.resources.meal = 1;
    s.resources.raw_food = 0;
    resetPawnForEval(artisan, cx, cy + 2);
    check(chooseUtilityJob(s, artisan, 20, true), 'Baseline unstable research eval should succeed');
    const baseResearchScore = findTraceScore(artisan, 'research');
    check(baseResearchScore !== null, 'Trace should include Research');

    enactColonyEdict(s, 'guild_craft_standards');
    resetPawnForEval(artisan, cx, cy + 2);
    check(chooseUtilityJob(s, artisan, 20, true), 'Unstable Guild Craft research eval should succeed');
    const unstableGuildResearch = findTraceScore(artisan, 'research');
    check(
      unstableGuildResearch === baseResearchScore,
      `Guild Craft Standards must NOT boost research when food & shelter are unstable (base=${baseResearchScore}, unstable=${unstableGuildResearch})`
    );

    // 4B: Stabilize food + sheltered beds >= colonists -> Research AND Forge Workshop scores rise!
    s.resources.meal = crew.length * 4;
    s.resources.raw_food = 20;
    buildEnclosedRoom(
      s,
      cx - 3,
      cy + 3,
      7,
      4,
      crew.slice(0, 5).map((_, idx) => ({ dx: 1 + idx, dy: 1, type: 'bed' as const }))
    );

    resetPawnForEval(artisan, cx, cy + 2);
    check(chooseUtilityJob(s, artisan, 20, true), 'Stable Guild Craft research eval should succeed');
    const stableGuildResearch = findTraceScore(artisan, 'research');
    const guildResReason = artisan.lastDecisionTrace?.find((e) => e.jobType === 'research')?.reason ?? '';
    check(
      stableGuildResearch !== null && stableGuildResearch > baseResearchScore!,
      `Guild Craft Standards must boost research when food & shelter are stable (base=${baseResearchScore}, stable=${stableGuildResearch})`
    );
    check(
      guildResReason.includes('Guild Craft Standards'),
      `Research trace must explain Guild Craft Standards (got "${guildResReason}")`
    );

    // Also verify Forge smithing workshop batch gets boosted when stable
    check(placeBatch(s, 'tools'), 'Queuing Forge tools batch should succeed');
    repealColonyEdict(s, 'guild_craft_standards');
    resetPawnForEval(artisan, cx, cy + 2);
    check(chooseUtilityJob(s, artisan, 20, true), 'Baseline forge batch eval should succeed');
    const baseForgeScore = findTraceScore(artisan, 'workshop');
    check(baseForgeScore !== null, 'Trace should include Forge workshop batch');

    enactColonyEdict(s, 'guild_craft_standards');
    resetPawnForEval(artisan, cx, cy + 2);
    check(chooseUtilityJob(s, artisan, 20, true), 'Guild Craft forge batch eval should succeed');
    const guildForgeScore = findTraceScore(artisan, 'workshop');
    check(
      guildForgeScore !== null && guildForgeScore > baseForgeScore!,
      `Guild Craft Standards must boost Forge smithing score when stable (base=${baseForgeScore}, guild=${guildForgeScore})`
    );
  }

  // =========================================================================
  // 5. CRITICAL SAFETY INVARIANT: Survival Emergencies ALWAYS Outrank Festival & Edict Leisure
  // =========================================================================
  {
    const makeFestivalEmergencyState = (seed: number): { s: GameState; hero: Pawn; ally: Pawn; cx: number; cy: number } => {
      const s = makeColony(seed);
      const cx = Math.floor(s.width / 2);
      const cy = Math.floor(s.height / 2);
      clearArea(s, cx, cy, 8);
      buildEnclosedRoom(s, cx - 2, cy - 2, 5, 5, [{ dx: 2, dy: 2, type: 'tavern_bar' }]);
      placeStructure(s, cx + 4, cy, 'campfire');
      s.day = 7;
      s.hour = 18.5; // Evening hearth window + full festival + hospitality!
      s.gameTime = 7 * 120 + 90;
      s.resources.meal = 30;
      s.resources.raw_food = 20;

      const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
      const hero = crew[0];
      const ally = crew[1];
      for (const p of crew) {
        resetPawnForEval(p, cx, cy + 3);
      }
      hero.roles = { builder: true, miner: true, grower: true, cook: true, doctor: true, hauler: true, researcher: false };
      hero.priorities = { builder: 2, miner: 2, grower: 2, cook: 2, doctor: 1, hauler: 2, researcher: 0 };

      enactColonyEdict(s, 'open_hearth_hospitality');
      enactColonyEdict(s, 'festival_charter');
      const fest = triggerColonyFestival(s, 'harvest_feast');
      check(fest.ok && isColonyFestivalDay(s), 'Emergency test setup must have active Festival Day');
      resetPawnForEval(hero, cx, cy + 3);
      resetPawnForEval(ally, cx + 2, cy + 3);
      return { s, hero, ally, cx, cy };
    };

    // 5A: Starving beats Festival + Open Hearth Tavern
    {
      const { s, hero } = makeFestivalEmergencyState(140501);
      hero.food = 10;
      check(chooseUtilityJob(s, hero, 20, true), 'Starving colonist must pick a job');
      check(
        hero.job.type === 'eat',
        `CRITICAL: Starving colonist must EAT even on Festival Day + Open Hearth (got ${hero.job.type})`
      );
    }

    // 5B: Active Fire beats Festival + Open Hearth Tavern
    {
      const { s, hero, cx, cy } = makeFestivalEmergencyState(140502);
      s.tiles[cy + 3][cx + 1].fire = 0.85;
      markGridDirty(s);
      check(chooseUtilityJob(s, hero, 20, true), 'Colonist near fire must pick a job');
      check(
        hero.job.type === 'firefight',
        `CRITICAL: Active fire must beat Festival Day Tavern (got ${hero.job.type})`
      );
    }

    // 5C: Downed / Bleeding Ally beats Festival + Open Hearth Tavern
    {
      const { s, hero, ally } = makeFestivalEmergencyState(140503);
      hero.skills.medical = 12;
      ally.downed = true;
      ally.bleeding = 2.2;
      ally.hp = 20;
      check(chooseUtilityJob(s, hero, 20, true), 'Doctor near downed ally must pick a job');
      check(
        hero.job.type === 'rescue' || hero.job.type === 'tend',
        `CRITICAL: Downed/bleeding ally must beat Festival Day Tavern (got ${hero.job.type}, trace=${JSON.stringify(hero.lastDecisionTrace)})`
      );
    }

    // 5D: Freezing Outdoors beats Festival + Open Hearth Tavern
    {
      const { s, hero, cx, cy } = makeFestivalEmergencyState(140504);
      // Place hero outdoors far enough from campfire (> 2.8 tiles) in sub-zero cold
      resetPawnForEval(hero, cx - 3, cy + 4);
      check(chooseUtilityJob(s, hero, -12, true), 'Freezing outdoor colonist must pick a job');
      check(
        hero.job.type === 'warm_up',
        `CRITICAL: Freezing outdoors (-12°C) must beat Festival Day Tavern (got ${hero.job.type}, trace=${JSON.stringify(hero.lastDecisionTrace)})`
      );
    }

    // 5E: Active Raid suppresses Festival/Edict leisure boosts (zero Festival boost during combat threat!)
    {
      const { s, hero, cx, cy } = makeFestivalEmergencyState(140505);
      s.hour = 11; // Midday
      s.tiles[cy + 4][cx].zone = 'stockpile';
      s.groundItems.push({ id: 'gi_raid_wood', type: 'wood', amount: 10, x: cx + 1.5, y: cy + 3.5 });
      markGridDirty(s);

      const used = new Set(s.pawns.map((p) => p.name));
      const raider = createColonist(cx + 10, cy, s.pawns.length, 'pistol', used);
      raider.id = 'raider_emergency_test';
      raider.faction = 'raider';
      s.pawns.push(raider);

      resetPawnForEval(hero, cx, cy + 3);
      check(chooseUtilityJob(s, hero, 20, true), 'Colonist during raid must pick a job');
      check(
        hero.job.type !== 'recreation',
        `CRITICAL: Active raid must suppress Festival Day Tavern leisure boost (got ${hero.job.type})`
      );
      const tavernEntry = hero.lastDecisionTrace?.find((e) => e.jobType === 'recreation');
      check(
        !tavernEntry || (!tavernEntry.reason.includes('Festival Day') && !tavernEntry.reason.includes('Open Hearth')),
        `Active raid must strip festival/open-hearth leisure boost from Tavern trace (got ${JSON.stringify(tavernEntry)})`
      );
    }
  }

  return {
    assertions,
    detail: `live daily rollover (once/day edicts + organic tavern/festival + compact <120KB highlights) & utility AI edict/festival modifiers with 5-way survival safety invariant verified`,
  };
}

// Allow direct execution via `npx tsx tests/wave14LiveCivicLoop.test.ts`
const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('wave14LiveCivicLoop.test.ts');

if (isDirectRun) {
  if (typeof globalThis.localStorage === 'undefined') {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => {
          store.set(k, String(v));
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => {
          store.clear();
        },
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() {
          return store.size;
        },
      },
      configurable: true,
    });
  }
  const res = runWave14LiveCivicLoopTests();
  console.log(`PASS wave14LiveCivicLoop (${res.assertions} assertions): ${res.detail}`);
}
