import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { getCivicSystems14State } from '../src/game/ai/civicSystems14';
import { markGridDirty } from '../src/game/colonyIndex';
import { getTacticalMedicine17State } from '../src/game/combat/tacticalMedicine17';
import { stepSimulation, triggerStorytellerEvent } from '../src/game/engine';
import {
  getLiveColonyRuntimeSnapshot,
  stepLiveRuntimeBridge,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { getCivicPolitics16State } from '../src/game/social/civicPolitics16';
import { getEverydayBonds16State } from '../src/game/social/everydayBonds16';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import { getSignatureStories16State } from '../src/game/story/signatureStories16';
import type { GameState } from '../src/game/types';
import {
  admitLodgingGuest,
  ensureGeopoliticsLegacy17,
} from '../src/game/world/geopoliticsLegacy17';

export function runLiveRuntimeBridgeTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`liveRuntimeBridge: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Paused & dt <= 0 guard + pure read-only snapshot before any step
  // =========================================================================
  {
    const s = createInitialGameState(
      'PauseGuard',
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew(),
      [],
      false,
      false,
      true
    );
    s.nextEventAt = 1e9;
    const snapBefore = getLiveColonyRuntimeSnapshot(s);
    check(
      snapBefore.settlementTier.tier === 'Camp',
      `Initial tier should be Camp (got ${snapBefore.settlementTier.tier})`
    );
    check(
      (s as unknown as Record<string, unknown>).geopoliticsLegacy17 === undefined,
      'getLiveColonyRuntimeSnapshot must be pure read-only and never mutate state'
    );

    // Paused ticks must not trigger bridge
    s.speed = 0;
    stepSimulation(s, 0.1);
    stepLiveRuntimeBridge(s);
    check(
      (s as unknown as Record<string, unknown>).signatureStories16 === undefined,
      'Paused ticks (speed=0) must never invoke live runtime bridge'
    );

    // dt <= 0 ticks must not trigger bridge
    s.speed = 1;
    stepSimulation(s, 0);
    stepSimulation(s, -0.5);
    check(
      (s as unknown as Record<string, unknown>).signatureStories16 === undefined,
      'Non-positive dt ticks must never invoke live runtime bridge'
    );
  }

  // =========================================================================
  // 2. Ordinary 30-minute (multi-day) Autopilot simulation + Save/Reload < 120 KB
  // =========================================================================
  let autopilotSaveKb = 0;
  let avgTickMs = 0;
  {
    const s = createInitialGameState(
      'Autopilot Frontier',
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew(),
      [],
      false,
      false,
      true
    );
    // Keep raids quiet during the baseline 30-min watch portion so we verify calm living systems
    s.nextEventAt = 1e9;
    activateAutopilot(s);
    s.speed = 3;

    // Place a campfire & 1 sheltered bed (fewer than 3 colonists) so everyday bonds & Sari hearth breathe naturally
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const t = s.tiles[cy + dy]?.[cx + dx];
        if (t && t.terrain !== 'water') {
          t.natural = 'none';
          t.structure = null;
          t.blueprint = null;
        }
      }
    }
    s.tiles[cy][cx].structure = { type: 'campfire', hp: 80, maxHp: 80 };
    s.tiles[cy][cx + 1].structure = { type: 'bed', hp: 90, maxHp: 90 };
    markGridDirty(s);

    // Simulate ~30 minutes of gameTime (1800s = 15 full in-game days at 120s/day)
    // Using 3x speed (3.2x pace), dt=0.09 -> ~0.288s gameTime/call; run 1200 calls (~345s = ~3 days)
    // plus advance cleanly across 3+ full days so daily boundaries & coarse passes run repeatedly!
    const t0 = performance.now();
    const totalCalls = 1200;
    const fixedTicksPerCall = 0.09 * 3.2 * 30; // ~8.64 fixed 30Hz ticks per 3x stepSimulation call
    for (let i = 0; i < totalCalls; i++) {
      s.pendingEvent = null;
      s.pendingRaidNegotiation = null;
      if (s.speed === 0) s.speed = 3;
      stepSimulation(s, 0.09);
    }
    avgTickMs = (performance.now() - t0) / (totalCalls * fixedTicksPerCall);

    check(s.day >= 3, `Autopilot run should span multiple days (got Day ${s.day})`);
    check(avgTickMs < 4.0, `Average fixed-step tick time must stay fast (got ${avgTickMs.toFixed(3)} ms)`);

    // Measure direct stepLiveRuntimeBridge overhead over 3000 simulated 30Hz ticks (< 0.1ms/tick budget)
    const b0 = performance.now();
    const baseSim = s.gameTime;
    for (let i = 0; i < 3000; i++) {
      s.gameTime = baseSim + (i + 1) / 30;
      stepLiveRuntimeBridge(s);
    }
    const bridgeAvgMs = (performance.now() - b0) / 3000;
    check(
      bridgeAvgMs < 0.1,
      `Live runtime bridge overhead must stay < 0.1ms/tick (got ${bridgeAvgMs.toFixed(4)} ms/tick)`
    );

    // Verify Signature Stories: Weather history + Rex attachment
    const ss = getSignatureStories16State(s);
    check(
      ss.weatherHistory.length >= 4,
      `Weather history should record live hourly observations (got ${ss.weatherHistory.length})`
    );
    const hasPet = s.pawns.some((p) => p.faction === 'pet' && !p.dead);
    if (hasPet) {
      check(Boolean(ss.rexAttachment), 'Rex caregiver attachment should be initialized when pet is alive');
    }

    // Verify Pre-Landing World History (RF-262) & Autonomous Cities (RF-257)
    const geo = ensureGeopoliticsLegacy17(s);
    check(
      Boolean(geo.preLandingHistory && geo.preLandingHistory.figures.length >= 3),
      'Pre-landing world history must be generated once per world'
    );
    const initialHistorySeed = geo.preLandingHistory!.seed;
    check(
      geo.autonomousCities.length >= 2,
      `Autonomous distant cities should be registered (got ${geo.autonomousCities.length})`
    );
    check(
      geo.autonomousCities[0].leader.tenureDays > 40,
      `Autonomous city politics should advance across daily boundaries (tenure=${geo.autonomousCities[0].leader.tenureDays})`
    );

    // Verify Everyday Bonds & Sari Hearth + Last-bed contention
    const eb = getEverydayBonds16State(s);
    check(eb.sariArcs.length >= 1, 'Sari hearth story arc should initiate in live simulation');
    check(
      eb.sariArcs[0].chronicle.length >= 2,
      `Sari hearth arc should progress on real campfire/stove (chronicle=${eb.sariArcs[0].chronicle.length})`
    );
    if (hasPet) {
      check(eb.openingArcs.length >= 1, 'Opening human arc should initiate when pet is present');
    }
    // Autopilot builds sheltered beds quickly; bed contention only triggers when shelteredBeds < livingColonists
    check(
      Array.isArray(eb.bedContentions),
      'Bed contentions ledger must remain valid in everydayBonds16'
    );

    // Verify Civic Politics calendar life-stage sync
    const cp = getCivicPolitics16State(s);
    const livingCols = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    check(
      Object.keys(cp.lifeStageRecords).length >= livingCols.length,
      'Calendar life stages must stay synced for all living colonists'
    );

    // Verify Civic Systems 14 & Read-Only Snapshot
    const cs = getCivicSystems14State(s);
    check(cs.version === 1, 'CivicSystems14 should be initialized by live progression evaluation');

    const snap = getLiveColonyRuntimeSnapshot(s);
    check(
      ['Camp', 'Homestead', 'Town', 'Frontier Power'].includes(snap.settlementTier.tier),
      `Valid settlement display tier (got ${snap.settlementTier.tier})`
    );
    check(
      Number.isFinite(snap.forecastSummary.daysOfFoodLeft) &&
        Number.isFinite(snap.forecastSummary.woodStock) &&
        Number.isFinite(snap.forecastSummary.powerNetW) &&
        Number.isFinite(snap.forecastSummary.haulAvgOneWayTiles),
      'Forecast & haul summary values must all be finite'
    );
    check(
      snap.activeStoriesCount >= 3,
      `Active stories count should reflect live modules (got ${snap.activeStoriesCount})`
    );
    check(
      snap.worldHistorySummary.includes('year') && snap.worldHistorySummary.includes('figures'),
      `World history summary should reflect generated history (got "${snap.worldHistorySummary}")`
    );
    check(
      snap.endingReadiness.stayAndProsper.score >= 0 &&
        snap.endingReadiness.migrateFrontier.score >= 0 &&
        snap.endingReadiness.leaveOrbit.score >= 0,
      'All 3 ending readiness branches must be evaluated'
    );
    check(
      snap.recentCivicHighlights.length >= 1,
      'Concise English civic highlights should be surfaced without spamming'
    );
    check(
      (s.campNews?.entries.length ?? 0) <= 36,
      'campNews entries must stay strictly bounded'
    );

    // Zero integrity flags: no NaN pawn coords, no negative resources
    for (const p of s.pawns) {
      check(
        Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.hp),
        `Zero NaN coordinates/HP for pawn ${p.id}`
      );
    }
    for (const [k, v] of Object.entries(s.resources)) {
      check(Number.isFinite(v) && v >= 0, `Resource ${k} must be finite & >= 0 (got ${v})`);
    }

    // Save/Reload round-trip < 120 KB
    const saveRes = saveGame(s);
    check(saveRes.ok, `saveGame must succeed (error=${saveRes.error ?? 'none'})`);
    autopilotSaveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      (saveRes.bytes ?? 0) < 120 * 1024,
      `Save payload must stay strictly < 120 KB (got ${autopilotSaveKb.toFixed(1)} KB)`
    );

    const loaded = loadSaveSlot(s.colonyId!);
    check(Boolean(loaded), 'loadSaveSlot must reload saved colony');
    const loadedGeo = ensureGeopoliticsLegacy17(loaded!);
    check(
      loadedGeo.preLandingHistory?.seed === initialHistorySeed,
      'Pre-landing world history seed must persist identically across save/reload'
    );
    const loadedSs = getSignatureStories16State(loaded!);
    check(
      loadedSs.weatherHistory.length >= 4,
      'Weather history must persist across save/reload'
    );

    stopAutopilot(s);
    if (s.colonyId) deleteSaveSlot(s.colonyId);
  }

  // =========================================================================
  // 3. Real Event Wiring: Deer-Bush (RF-053), Rejected Traveler (RF-054),
  //    Rex Caregiver (RF-055), Kinship Grief, Flank Raid Memory (RF-186), Lodging (RF-267)
  // =========================================================================
  {
    const s = createInitialGameState(
      'EventHooks',
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew(),
      [],
      false,
      false,
      true
    );
    s.nextEventAt = 1e9;
    s.speed = 1;

    // Initial coarse step
    stepLiveRuntimeBridge(s);

    // 3a. RF-053: Deer-bush harvest + cooked meal + shared meal (zero fake resources!)
    const cols = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const bx = Math.floor(s.width / 2) + 2;
    const by = Math.floor(s.height / 2);
    s.tiles[by][bx].natural = 'berry_bush';
    s.tiles[by][bx].cropGrowth = 1.0;
    s.deerShelter = {
      stage: 'found',
      deerId: 'deer_test',
      petId: s.pawns.find((p) => p.faction === 'pet')?.id ?? 'pet_1',
      ownerId: cols[0].id,
      fireX: bx - 2,
      fireY: by,
      targetX: bx,
      targetY: by,
      deadline: s.gameTime + 100,
    };

    const rawBefore = s.resources.raw_food;
    s.gameTime += 25;
    stepLiveRuntimeBridge(s); // Observes ripe deer-shelter bush
    check(s.resources.raw_food === rawBefore, 'Observing deer bush must not add fake raw_food');

    // Simulate genuine engine harvest dropping cropGrowth to 0
    s.tiles[by][bx].cropGrowth = 0;
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    const ss = getSignatureStories16State(s);
    check(
      ss.berryProvenance.lots.length === 1 && ss.berryProvenance.lots[0].deerTrailOrigin,
      'Bridge must record provenance lot when deer-trail bush is genuinely harvested'
    );
    check(
      s.resources.raw_food === rawBefore,
      'Recording deer-trail berry provenance must NEVER fabricate extra raw_food'
    );

    // Simulate real cooked meal + 2 colonists eating
    const mealsBefore = s.resources.meal;
    s.stats.mealsCooked += 1;
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    check(
      ss.berryProvenance.cookedBatches.length === 1,
      'Bridge must link cooked meal to harvested deer-trail berries'
    );
    check(s.resources.meal === mealsBefore, 'Linking cooked batch must not fabricate extra meals');

    cols[0].job = { type: 'eat', label: 'Eating meal' };
    cols[1].job = { type: 'eat', label: 'Eating meal' };
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    check(
      ss.berryProvenance.namedRecipes.length === 1,
      'Two colonists sharing the deer-trail meal should create a named shared recipe'
    );

    // 3b. RF-054: Rejected traveler synced from s.exiledNames with zero resource cost
    const medBefore = s.resources.medicine;
    s.exiledNames = [...(s.exiledNames ?? []), { name: 'Kael Drifter', day: s.day, trait: 'Guarded' }];
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    check(
      ss.rejectedTravelers.some((r) => r.name === 'Kael Drifter'),
      'Declined traveler in s.exiledNames must be tracked in signatureStories16.rejectedTravelers'
    );
    check(s.resources.medicine === medBefore, 'Tracking rejected traveler must spend 0 medicine');

    // 3c. RF-055: Rex caregiver attachment while owner is away
    const pet = s.pawns.find((p) => p.faction === 'pet' && !p.dead);
    if (pet && ss.rexAttachment) {
      const owner = s.pawns.find((p) => p.id === ss.rexAttachment!.originalOwnerId);
      const caregiver = cols.find((c) => c.id !== owner?.id);
      if (owner && caregiver) {
        owner.awayOnExpeditionId = 'exp_test';
        caregiver.x = pet.x + 1;
        caregiver.y = pet.y;
        s.day += 1;
        s.gameTime += 120;
        stepLiveRuntimeBridge(s);
        check(
          ss.rexAttachment.ownerAwaySinceDay !== null &&
            Object.keys(ss.rexAttachment.caregivers).includes(caregiver.id),
          'Rex caregiver attachment should record care while original owner is away'
        );
        owner.awayOnExpeditionId = undefined;
      }
    }

    // 3d. Kinship-scaled grief on real colonist death
    const victim = cols[cols.length - 1];
    victim.dead = true;
    victim.hp = 0;
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    const cp = getCivicPolitics16State(s);
    check(
      cp.griefRecords.some((g) => g.deceasedId === victim.id),
      'Real colonist death must trigger kinship-scaled grief record'
    );

    // 3e. RF-186: Eyewitness flank raid memory on real raid
    s.pendingRaidNegotiation = null;
    triggerStorytellerEvent(s, 'raid');
    s.pendingRaidNegotiation = null;
    s.speed = 1;
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    const tm = getTacticalMedicine17State(s);
    const totalFlankEncounters = (['N', 'S', 'E', 'W'] as const).reduce(
      (sum, f) => sum + tm.flankMemory[f].encounters,
      0
    );
    check(
      totalFlankEncounters >= 1,
      `Active raid must record eyewitness flank memory (got ${totalFlankEncounters})`
    );

    // 3f. RF-267: Seasonal lodging guest advances on daily boundary
    const admit = admitLodgingGuest(s, {
      name: 'Maren Tinker',
      originFactionId: 'outlander_union',
      skill: 'construction',
      skillLevel: 8,
      dailyBedFeeSilver: 4,
      dailyMealFeeSilver: 2,
      seasonLengthDays: 5,
      availableGuestBeds: 2,
    });
    check(admit.ok && Boolean(admit.guest), 'Lodging guest should admit cleanly');
    s.day += 1;
    s.gameTime += 120;
    stepLiveRuntimeBridge(s);
    const geo = ensureGeopoliticsLegacy17(s);
    check(
      geo.lodgingGuests[0].daysStayed >= 1,
      `Lodging guest must step on daily boundary (daysStayed=${geo.lodgingGuests[0].daysStayed})`
    );

    // 3g. Last-bed yield when shelteredBeds < livingColonists and 1 bed remains
    for (const row of s.tiles) {
      for (const tile of row) {
        if (tile.structure?.type === 'bed' || tile.structure?.type === 'med_bed') {
          tile.structure = null;
        }
      }
    }
    const bedX = Math.floor(s.width / 2);
    const bedY = Math.floor(s.height / 2);
    s.tiles[bedY][bedX].natural = 'none';
    s.tiles[bedY][bedX].structure = { type: 'bed', hp: 90, maxHp: 90 };
    markGridDirty(s);
    s.day += 1;
    s.hour = 20;
    s.gameTime = Math.max(s.gameTime + 120, 400);
    stepLiveRuntimeBridge(s);
    const ebHooks = getEverydayBonds16State(s);
    check(
      ebHooks.bedContentions.some((c) => c.outcome === 'yielded_last_bed'),
      'Last-bed contention must yield the sole remaining bed when shelteredBeds < livingColonists'
    );
  }

  // =========================================================================
  // 4. Deterministic Replay Parity (1x vs 3x, 30Hz vs 60Hz) — Zero RNG drift!
  // =========================================================================
  {
    const base = createInitialGameState(
      'ParityCheck',
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew(),
      [],
      false,
      false,
      true
    );
    base.nextEventAt = 1e9;
    const sample = (st: GameState) =>
      JSON.stringify([
        st.simulation!.rng,
        st.simulation!.sequence,
        st.resources,
        st.day,
        Math.round(st.hour * 100),
        st.pawns.map((p) => [p.id, p.hp, Math.round(p.x * 100), Math.round(p.y * 100), p.job.type]),
        getSignatureStories16State(st).weatherHistory.length,
        ensureGeopoliticsLegacy17(st).preLandingHistory?.seed ?? 0,
      ]);

    let baseline = '';
    for (const speed of [1, 3] as const) {
      for (const hz of [30, 60] as const) {
        const clone = structuredClone(base);
        clone.speed = speed;
        const steps = (32 * hz) / (speed === 3 ? 3.2 : 1);
        for (let i = 0; i < steps; i++) {
          if (hz === 60) Math.random(); // unrelated external draws must not alter simulation
          stepSimulation(clone, 1 / hz);
        }
        const sig = sample(clone);
        if (!baseline) baseline = sig;
        check(
          sig === baseline,
          `Bridge must preserve exact deterministic replay parity (${speed}x @ ${hz}Hz)`
        );
      }
    }
  }

  return {
    assertions,
    detail: `Live runtime bridge wired (Autopilot save=${autopilotSaveKb.toFixed(1)}KB, avgTick=${avgTickMs.toFixed(2)}ms, deterministic parity & all event hooks verified).`,
  };
}
