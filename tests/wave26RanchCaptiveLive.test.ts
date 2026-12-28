import {
  buyLivestock,
  getLivestockRanchSummary,
  LIVESTOCK_PURCHASE_PRICES,
  MAX_LIVESTOCK_HERD,
  stepAnimalHusbandryDailyBridge,
} from '../src/game/ai/animalHusbandry';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { isWithdrawingUnderTruce } from '../src/game/engine';
import {
  stepLiveRanchAndCaptives,
  stepLiveRuntimeBridge,
} from '../src/game/liveRuntimeBridge';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  captureDownedRaider,
  executeCaptiveNegotiation,
  getCaptiveRosterSummary,
  recordCaptiveTreatment,
} from '../src/game/social/everydayBonds16';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { FactionId, GameState, Pawn } from '../src/game/types';

const RAW_TOKEN_RE =
  /\boutlander_union\b|\bstarfarer_guild\b|\bbloodclaw_pirates\b|\bmechanoid_hive\b|\braw_food\b/;

function isCleanEnglish(text: string): boolean {
  return (
    typeof text === 'string' &&
    text.trim().length > 0 &&
    !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text) &&
    !RAW_TOKEN_RE.test(text)
  );
}

function makeFixture(seed = 262001, day = 6): GameState {
  const s = runWithClock({ rng: seed, sequence: 26200, remainder: 0 }, () =>
    createInitialGameState(
      'Meadowbrook Ranch',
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
  );
  s.speed = 1;
  s.day = day;
  s.hour = 10;
  s.gameTime = day * 120;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.nextEventAt = 1e9;
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.postRaidProposal = null;
  s.defense = undefined;
  s.alerts = [];
  s.eventHistory = [];
  s.eventLog = [];
  s.campNews = undefined;
  s.projectiles = [];
  s.groundItems = [];
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        naturalHp: 0,
        structure: null,
        blueprint: null,
        zone: 'none',
        designation: 'none',
        fire: 0,
        filth: 0,
      });
    }
  }

  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  s.landing = { x: cx, y: cy, landform: 'clearing' };
  s.pawns.forEach((p, idx) => {
    Object.assign(p, {
      x: cx + idx + 0.5,
      y: cy + 0.5,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      fleeing: false,
      drafted: false,
      food: 90,
      rest: 90,
      mood: 80,
      awayOnExpeditionId: null,
      path: [],
      job: { type: 'idle', label: 'Idle' },
    });
  });

  s.resources = {
    wood: 180,
    steel: 120,
    stone: 100,
    raw_food: 30,
    meal: 50,
    medicine: 12,
    silver: 400,
  };
  s.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [], tools: [] };
  markGridDirty(s);
  return s;
}

function addDownedRaider(
  s: GameState,
  id: string,
  name: string,
  factionId: FactionId,
  x: number,
  y: number,
  opts?: { downed?: boolean; fleeing?: boolean; withdrawing?: boolean }
): Pawn {
  const base = createColonist(x + 0.5, y + 0.5, s.pawns.length, 'club', new Set<string>());
  const raider: Pawn = {
    ...base,
    id,
    name,
    faction: 'raider',
    factionId,
    hp: 30,
    maxHp: 100,
    bleeding: 0.2,
    downed: opts?.downed ?? true,
    dead: false,
    fleeing: opts?.withdrawing ? true : (opts?.fleeing ?? false),
    awayOnExpeditionId: null,
    job: opts?.withdrawing
      ? { type: 'move', label: 'Leaving with tribute' }
      : { type: 'idle', label: 'Downed' },
  };
  s.pawns.push(raider);
  return raider;
}

function putStructure(s: GameState, x: number, y: number, type: 'bed' | 'prison_bed'): void {
  s.tiles[y][x].structure = { type, hp: 100, maxHp: 100 };
  markGridDirty(s);
}

export function runWave26RanchCaptiveLiveTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`[Wave 26 Ranch & Captive Live] ${msg}`);
    assertions += 1;
  };

  // ==========================================================================
  // 1. Paid Livestock Acquisition, Prices, Herd Cap <= 14 & Pure Read-Only Summary
  // ==========================================================================
  {
    const s = makeFixture(262001, 6);

    check(
      LIVESTOCK_PURCHASE_PRICES.chicken === 30 &&
        LIVESTOCK_PURCHASE_PRICES.goat === 65 &&
        LIVESTOCK_PURCHASE_PRICES.sheep === 75 &&
        LIVESTOCK_PURCHASE_PRICES.muffalo === 120,
      'LIVESTOCK_PURCHASE_PRICES must match exact Silver prices (30/65/75/120)'
    );

    // Pure read-only check on fresh/legacy colony (no animalHusbandry store yet)
    const emptySummary = getLivestockRanchSummary(s);
    check(
      s.animalHusbandry === undefined &&
        emptySummary.animals.length === 0 &&
        emptySummary.pensCount === 0 &&
        emptySummary.shelteredCount === 0 &&
        emptySummary.dailyMilkEggs === 0 &&
        emptySummary.dailyWool === 0 &&
        emptySummary.prices.muffalo === 120,
      'getLivestockRanchSummary must be pure read-only on fresh colony without creating store'
    );

    // Empty herd daily bridge must be 100% no-op
    const rawBeforeEmpty = s.resources.raw_food;
    const clothBeforeEmpty = s.wardrobe?.cloth ?? 0;
    const emptyBridge = stepAnimalHusbandryDailyBridge(s);
    check(
      emptyBridge === null &&
        s.animalHusbandry === undefined &&
        s.resources.raw_food === rawBeforeEmpty &&
        (s.wardrobe?.cloth ?? 0) === clothBeforeEmpty,
      'stepAnimalHusbandryDailyBridge must be 100% no-op when herd is empty'
    );

    // Insufficient Silver strictly rejected with ZERO debit and ZERO free animals
    s.resources.silver = 25;
    const poorBuy = buyLivestock(s, 'chicken');
    check(
      !poorBuy.ok &&
        poorBuy.costSilver === 0 &&
        s.resources.silver === 25 &&
        s.animalHusbandry === undefined,
      'buyLivestock must reject insufficient Silver atomically without creating animals'
    );

    // Real paid purchases across all 4 species
    s.resources.silver = 500;
    const b1 = buyLivestock(s, 'chicken', 'Clucky');
    check(
      b1.ok &&
        b1.costSilver === 30 &&
        s.resources.silver === 470 &&
        b1.animal?.name === 'Clucky' &&
        b1.animal?.species === 'chicken' &&
        Boolean(b1.pen?.id),
      'Buying chicken must debit 30 Silver, register default pen, and add named hen'
    );
    const b2 = buyLivestock(s, 'goat');
    const b3 = buyLivestock(s, 'sheep');
    const b4 = buyLivestock(s, 'muffalo');
    check(
      b2.ok &&
        b3.ok &&
        b4.ok &&
        s.resources.silver === 500 - (30 + 65 + 75 + 120),
      `Buying all 4 species must deduct exact total 290 Silver (got silver=${s.resources.silver})`
    );

    // Clean English alert & chronicle
    check(
      s.alerts.length >= 4 && s.alerts.every((a) => isCleanEnglish(a.title) && isCleanEnglish(a.detail)),
      'Livestock acquisition alerts must be clean English with zero raw IDs'
    );

    const summary4 = getLivestockRanchSummary(s);
    check(
      summary4.animals.length === 4 &&
        summary4.livestockCount === 4 &&
        summary4.pensCount === 1 &&
        summary4.shelteredCount === 4 &&
        summary4.dailyMilkEggs > 0 &&
        summary4.dailyWool > 0,
      `Ranch summary must reflect 4 sheltered livestock with positive milk/eggs & wool rates (milkEggs=${summary4.dailyMilkEggs}, wool=${summary4.dailyWool})`
    );

    // Herd cap <= 14 enforcement
    s.resources.silver = 2000;
    while (getLivestockRanchSummary(s).livestockCount < MAX_LIVESTOCK_HERD) {
      const r = buyLivestock(s, 'chicken');
      check(r.ok, 'Buying livestock below cap 14 must succeed');
    }
    const silverAtCap = s.resources.silver;
    const overCap = buyLivestock(s, 'chicken');
    check(
      !overCap.ok &&
        overCap.costSilver === 0 &&
        s.resources.silver === silverAtCap &&
        getLivestockRanchSummary(s).livestockCount === MAX_LIVESTOCK_HERD,
      '15th livestock purchase must be rejected at herd cap 14 with zero Silver debit'
    );
  }

  // ==========================================================================
  // 2. Daily Milk/Eggs -> Real raw_food & Wool -> Real wardrobe.cloth Conversion
  // ==========================================================================
  {
    const s = makeFixture(262002, 5);
    s.resources.silver = 400;
    buyLivestock(s, 'chicken', 'Pip');
    buyLivestock(s, 'goat', 'Bramble');
    buyLivestock(s, 'sheep', 'Fleece');
    buyLivestock(s, 'muffalo', 'Drift');

    const rawBefore = s.resources.raw_food;
    const clothBefore = s.wardrobe?.cloth ?? 0;

    // Advance 3 days one day at a time through daily bridge
    let totalRawHarvested = 0;
    let totalClothConverted = 0;
    for (let d = 6; d <= 9; d++) {
      s.day = d;
      const step = stepAnimalHusbandryDailyBridge(s);
      check(step !== null, `Daily bridge should step on Day ${d} when livestock exist`);
      totalRawHarvested += (step?.harvestedMilk ?? 0) + (step?.harvestedEggs ?? 0);
      totalClothConverted += step?.convertedCloth ?? 0;

      // Same-day repeat call must be strictly idempotent
      const dup = stepAnimalHusbandryDailyBridge(s);
      check(dup === null, `Same-day repeat daily bridge call on Day ${d} must be a no-op`);
    }

    check(
      totalRawHarvested > 0 && s.resources.raw_food > rawBefore,
      `Milk & eggs must deposit real raw_food (before=${rawBefore}, after=${s.resources.raw_food}, harvested=${totalRawHarvested})`
    );
    check(
      totalClothConverted > 0 && (s.wardrobe?.cloth ?? 0) > clothBefore,
      `Sheared wool must convert into real colony cloth (before=${clothBefore}, after=${s.wardrobe?.cloth ?? 0}, converted=${totalClothConverted})`
    );
  }

  // ==========================================================================
  // 3. Live Captive Capture, Warden Care & Recruit / Ransom / Release Outcomes
  // ==========================================================================
  {
    const s = makeFixture(262003, 7);
    const [warden] = s.pawns;
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    putStructure(s, cx - 3, cy, 'prison_bed');
    putStructure(s, cx - 2, cy, 'prison_bed');

    // Pure read-only roster on fresh colony
    const emptyRoster = getCaptiveRosterSummary(s);
    check(
      emptyRoster.held.length === 0 &&
        emptyRoster.totalHeld === 0 &&
        emptyRoster.prisonBedCount === 2 &&
        (s as GameState & { everydayBonds16?: unknown }).everydayBonds16 === undefined,
      'getCaptiveRosterSummary must be pure read-only on fresh colony'
    );

    // Reject standing raider, fleeing raider, and withdrawing tribute raider (Suite 13!)
    const standing = addDownedRaider(s, 'r_stand', 'Krag', 'bloodclaw_pirates', cx + 4, cy, {
      downed: false,
    });
    const withdrawing = addDownedRaider(s, 'r_truce', 'Truce', 'bloodclaw_pirates', cx + 5, cy, {
      downed: true,
      withdrawing: true,
    });
    const fleeing = addDownedRaider(s, 'r_flee', 'Bolt', 'bloodclaw_pirates', cx + 6, cy, {
      downed: true,
      fleeing: true,
    });
    check(isWithdrawingUnderTruce(withdrawing), 'Fixture truce raider must satisfy isWithdrawingUnderTruce');
    check(!captureDownedRaider(s, standing.id).ok, 'Must reject capturing non-downed raider');
    check(!captureDownedRaider(s, withdrawing.id).ok, 'Must NEVER capture withdrawing tribute raider (Suite 13)');
    check(!captureDownedRaider(s, fleeing.id).ok, 'Must reject capturing fleeing raider');

    // Valid capture of 3 downed non-withdrawing raiders
    const rRecruit = addDownedRaider(s, 'r_rec', 'Vex', 'outlander_union', cx + 3, cy + 2);
    const rRansom = addDownedRaider(s, 'r_ran', 'Milo', 'bloodclaw_pirates', cx + 4, cy + 2);
    const rRelease = addDownedRaider(s, 'r_rel', 'Sera', 'outlander_union', cx + 5, cy + 2);

    const c1 = captureDownedRaider(s, rRecruit.id, warden.id);
    const c2 = captureDownedRaider(s, rRansom.id, warden.id);
    const c3 = captureDownedRaider(s, rRelease.id, warden.id);
    check(
      c1.ok &&
        c2.ok &&
        c3.ok &&
        rRecruit.downed &&
        rRecruit.bleeding === 0 &&
        isCleanEnglish(c1.reason),
      'captureDownedRaider must safely detain downed raiders with clean English log'
    );

    const rosterBefore = getCaptiveRosterSummary(s);
    const recEntry0 = rosterBefore.held.find((c) => c.pawnId === rRecruit.id);
    check(
      rosterBefore.totalHeld === 3 &&
        Boolean(recEntry0) &&
        recEntry0!.factionLabel === 'Outlander Union' &&
        !recEntry0!.canRecruit &&
        recEntry0!.canRansom &&
        recEntry0!.canRelease &&
        recEntry0!.ransomSilver >= 20 &&
        recEntry0!.releaseGoodwill > 0 &&
        recEntry0!.resistance > 0,
      'getCaptiveRosterSummary must expose clean English factionLabel, resistance, ransomSilver, and releaseGoodwill'
    );

    // Warden care builds trust -> lowers resistance -> enables recruit
    recordCaptiveTreatment(s, rRecruit.id, 'medical_tend');
    recordCaptiveTreatment(s, rRecruit.id, 'humane_meal');
    recordCaptiveTreatment(s, rRecruit.id, 'respectful_talk');
    const recEntry1 = getCaptiveRosterSummary(s).held.find((c) => c.pawnId === rRecruit.id);
    check(
      Boolean(recEntry1) &&
        recEntry1!.canRecruit &&
        recEntry1!.resistance < recEntry0!.resistance &&
        recEntry1!.trustPct === 100,
      'Humane warden care must lower resistance and unlock recruitment'
    );

    // Execute Recruit
    const recExec = executeCaptiveNegotiation(s, rRecruit.id, 'recruit', warden.id);
    check(
      recExec.ok && rRecruit.faction === 'colony' && !rRecruit.downed,
      'Recruit negotiation must convert captive into active colony member'
    );

    // Execute Ransom
    const silverBeforeRansom = s.resources.silver;
    const ranExec = executeCaptiveNegotiation(s, rRansom.id, 'ransom', warden.id);
    check(
      ranExec.ok &&
        (ranExec.silverGained ?? 0) >= 20 &&
        s.resources.silver === silverBeforeRansom + (ranExec.silverGained ?? 0) &&
        rRansom.faction === 'visitor',
      'Ransom negotiation must pay real Silver and release captive to depart'
    );

    // Execute Release (+Goodwill)
    const outlander = s.factions.find((f) => f.id === 'outlander_union');
    if (outlander) outlander.goodwill = 10;
    const gwBefore = outlander?.goodwill ?? 0;
    const relExec = executeCaptiveNegotiation(s, rRelease.id, 'release', warden.id);
    check(
      relExec.ok &&
        (relExec.goodwillDelta ?? 0) > 0 &&
        (!outlander || outlander.goodwill === gwBefore + (relExec.goodwillDelta ?? 0)) &&
        rRelease.faction === 'visitor',
      'Humane release must award positive faction goodwill and release captive'
    );

    const rosterAfter = getCaptiveRosterSummary(s);
    check(
      rosterAfter.totalHeld === 0 &&
        rosterAfter.recruitedCount === 1 &&
        rosterAfter.ransomedCount === 1 &&
        rosterAfter.releasedCount === 1,
      'Final captive roster summary must tally 0 held, 1 recruited, 1 ransomed, 1 released'
    );
  }

  // ==========================================================================
  // 4. Autopilot Safe Ranch & Captive Progression vs Manual & Trader-Care Silence
  // ==========================================================================
  {
    // 4a. Manual mode silence (Suite 64 invariant!)
    const manual = makeFixture(262004, 8);
    stopAutopilot(manual);
    manual.resources.silver = 500;
    manual.resources.meal = 60;
    const cx = Math.floor(manual.width / 2);
    const cy = Math.floor(manual.height / 2);
    const downedManual = addDownedRaider(manual, 'r_man', 'Grit', 'bloodclaw_pirates', cx + 4, cy);

    const manStep = stepLiveRanchAndCaptives(manual);
    check(
      manStep.autopilotAction === 'none' &&
        manStep.silverSpent === 0 &&
        manStep.captivesCaptured.length === 0 &&
        manual.resources.silver === 500 &&
        getLivestockRanchSummary(manual).livestockCount === 0 &&
        getCaptiveRosterSummary(manual).totalHeld === 0 &&
        downedManual.faction === 'raider',
      'Manual mode must never autonomously buy livestock or detain/resolve captives (Suite 64)'
    );

    // 4b. Active trader care silence (Suite 61 invariant!)
    const careTrader = makeFixture(262005, 8);
    activateAutopilot(careTrader);
    startHandsFree(careTrader);
    careTrader.care = {
      active: { kind: 'trader', at: careTrader.gameTime, deadline: careTrader.gameTime + 120 },
    } as GameState['care'];
    careTrader.resources.silver = 500;
    careTrader.resources.meal = 60;
    const careStep = stepLiveRanchAndCaptives(careTrader);
    check(
      careStep.autopilotAction === 'none' &&
        careStep.silverSpent === 0 &&
        careTrader.resources.silver === 500 &&
        getLivestockRanchSummary(careTrader).livestockCount === 0,
      'Active trader care must block Autopilot livestock spending (Suite 61)'
    );

    // 4c. Hands-Free Autopilot peaceful starter ranching + captive warden lifecycle
    const auto = makeFixture(262006, 6);
    activateAutopilot(auto);
    startHandsFree(auto);
    for (const f of auto.factions) {
      if (f.kind !== 'pirate' && f.kind !== 'mech') f.goodwill = 80;
    }
    auto.resources.silver = 420;
    auto.resources.meal = 55;
    const ax = Math.floor(auto.width / 2);
    const ay = Math.floor(auto.height / 2);
    putStructure(auto, ax - 3, ay, 'prison_bed');
    putStructure(auto, ax - 4, ay, 'bed'); // free bed for potential recruit

    // Add both a valid downed raider AND a withdrawing tribute raider (Suite 13 protection)
    const downedAuto = addDownedRaider(auto, 'r_auto_1', 'Dax', 'outlander_union', ax + 4, ay);
    const truceAuto = addDownedRaider(auto, 'r_auto_truce', 'TruceGuard', 'bloodclaw_pirates', ax + 5, ay, {
      downed: true,
      withdrawing: true,
    });

    // Day 6 step via full stepLiveRuntimeBridge -> buys 1 starter goat (-65 Silver), detains Dax (NOT TruceGuard), feeds 1 real meal
    const silverStart = auto.resources.silver;
    const mealStart = auto.resources.meal;
    stepLiveRuntimeBridge(auto, 0.05);

    check(
      getLivestockRanchSummary(auto).livestockCount === 1 &&
        getLivestockRanchSummary(auto).animals[0].species === 'goat' &&
        auto.resources.silver === silverStart - LIVESTOCK_PURCHASE_PRICES.goat,
      `Autopilot Day 6+ with surplus Silver/meals must buy 1 starter goat for 65 Silver (silver=${auto.resources.silver})`
    );
    check(
      getCaptiveRosterSummary(auto).totalHeld === 1 &&
        getCaptiveRosterSummary(auto).held[0].pawnId === downedAuto.id &&
        auto.resources.meal === mealStart - 1 &&
        auto.pendingEvent === null,
      'Autopilot must detain downed raider (never truce raider), spend 1 real meal on warden care, and trigger ZERO blocking popups'
    );
    check(
      !getCaptiveRosterSummary(auto).held.some((c) => c.pawnId === truceAuto.id),
      'Autopilot must never capture withdrawing tribute raider'
    );

    // Advance to Day 7 -> second daily warden care pushes trust >= 20 -> recruits Dax cleanly with zero popups!
    auto.day = 7;
    auto.gameTime += 120;
    stepLiveRuntimeBridge(auto, 0.05);
    check(
      downedAuto.faction === 'colony' &&
        !downedAuto.downed &&
        getCaptiveRosterSummary(auto).recruitedCount === 1 &&
        auto.pendingEvent === null,
      'Autopilot warden care must resolve ready captive into recruit with zero popups'
    );

    // Advance to Day 9 (3-day purchase cadence elapsed) -> buys 2nd starter animal (chicken, -30 Silver), then caps Autopilot starter herd at 2
    auto.resources.silver = 400;
    auto.resources.meal = 50;
    auto.day = 9;
    auto.gameTime += 240;
    stepLiveRuntimeBridge(auto, 0.05);
    check(
      getLivestockRanchSummary(auto).livestockCount === 2 &&
        auto.resources.silver === 400 - LIVESTOCK_PURCHASE_PRICES.chicken,
      'Autopilot should buy 2nd starter animal (chicken) after cadence elapsed'
    );

    auto.day = 13;
    auto.gameTime += 480;
    const silverAtTwo = auto.resources.silver;
    const atCapStep = stepLiveRanchAndCaptives(auto);
    check(
      atCapStep.autopilotAction !== 'bought_livestock' &&
        atCapStep.silverSpent === 0 &&
        getLivestockRanchSummary(auto).livestockCount === 2 &&
        auto.resources.silver === silverAtTwo,
      'Autopilot must stop starter livestock buying once livestockCount >= 2'
    );
  }

  // ==========================================================================
  // 5. < 120 KB Save/Load Round-Trip with Full Herd & Active Captive
  // ==========================================================================
  {
    const s = makeFixture(262007, 10);
    s.resources.silver = 3000;
    const speciesOrder: Array<'chicken' | 'goat' | 'sheep' | 'muffalo'> = [
      'chicken',
      'goat',
      'sheep',
      'muffalo',
    ];
    for (let i = 0; i < MAX_LIVESTOCK_HERD; i++) {
      const res = buyLivestock(s, speciesOrder[i % speciesOrder.length]);
      check(res.ok, `Herd fill #${i + 1} should succeed`);
    }
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    putStructure(s, cx - 3, cy, 'prison_bed');
    const capRaider = addDownedRaider(s, 'r_save', 'Kora', 'outlander_union', cx + 3, cy);
    check(captureDownedRaider(s, capRaider.id).ok, 'Capture before save must succeed');

    const saveRes = saveGame(s);
    check(
      saveRes.ok && (saveRes.bytes ?? 0) < 120 * 1024,
      `Save with 14 livestock + captive must succeed and stay < 120 KB (got ${saveRes.bytes} bytes)`
    );

    const loaded = loadSaveSlot(s.colonyId!);
    check(Boolean(loaded), 'Saved ranch & captive colony must reload cleanly');
    if (loaded) {
      const ranchAfter = getLivestockRanchSummary(loaded);
      const rosterAfter = getCaptiveRosterSummary(loaded);
      check(
        ranchAfter.livestockCount === MAX_LIVESTOCK_HERD &&
          ranchAfter.pensCount >= 1 &&
          rosterAfter.totalHeld === 1 &&
          rosterAfter.held[0].pawnId === capRaider.id,
        'Reloaded save must preserve all 14 livestock, pasture pen, and held captive'
      );
      if (s.colonyId) deleteSaveSlot(s.colonyId);
    }
  }

  return {
    assertions,
    detail:
      'Wave 26 Track 2 Live Livestock Ranching & Captive/Warden Governance: paid buyLivestock (30/65/75/120 Silver, insufficient rejection, cap <= 14), daily milk/eggs -> raw_food & wool -> cloth bridge (100% no-op when empty), captureDownedRaider (Suite 13 truce protection) + pure read-only getCaptiveRosterSummary + recruit/ransom/release outcomes, Autopilot safe ranching & warden care vs manual/trader-care silence, and < 120 KB save round-trip',
  };
}
