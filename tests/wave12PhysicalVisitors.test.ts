import { activateAutopilot } from '../src/game/ai/autopilot';
import { isResting } from '../src/game/character/rest';
import { getColonyIndex, isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY } from '../src/game/constants';
import {
  stepSimulation,
  syncPhysicalInnGuests,
  triggerStorytellerEvent,
} from '../src/game/engine';
import { stepLiveRuntimeBridge } from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Pawn, StructureType } from '../src/game/types';
import {
  admitLodgingGuest,
  ensureGeopoliticsLegacy17,
} from '../src/game/world/geopoliticsLegacy17';

function createTestColony(seed: number, name = 'Tavern Watch'): GameState {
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
  s.speed = 1;
  s.nextEventAt = 1e9;
  s.crashPods = [];

  // Keep starting colonists healthy and clear pre-placed beds for deterministic layout
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 90;
    p.rest = 90;
    p.mood = 80;
    p.joy = 65;
    p.awayOnExpeditionId = undefined;
    p.x = 18.5 + i;
    p.y = 18.5;
    p.path = [];
  }

  for (const row of s.tiles) {
    for (const t of row) {
      if (t.structure?.type === 'bed' || t.structure?.type === 'med_bed') {
        t.structure = null;
      }
      t.fire = 0;
    }
  }
  markGridDirty(s);
  return s;
}

function clearRect(s: GameState, x0: number, y0: number, w: number, h: number): void {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const t = s.tiles[y]?.[x];
      if (!t) continue;
      t.terrain = 'grass';
      t.natural = 'none';
      t.structure = null;
      t.blueprint = null;
      t.fire = 0;
    }
  }
}

function buildEnclosedRoom(
  s: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  doorOffsetX: number,
  interior: Array<{ dx: number; dy: number; type: StructureType }>
): void {
  clearRect(s, x0 - 1, y0 - 1, w + 2, h + 2);
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const t = s.tiles[y][x];
      const onBorder = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      t.terrain = 'wood_floor';
      t.natural = 'none';
      if (onBorder) {
        const isDoor = y === y0 + h - 1 && x === x0 + doorOffsetX;
        t.structure = { type: isDoor ? 'door' : 'wood_wall', hp: 100, maxHp: 100 };
      } else {
        t.structure = null;
      }
    }
  }
  for (const item of interior) {
    const t = s.tiles[y0 + item.dy][x0 + item.dx];
    t.structure = { type: item.type, hp: 120, maxHp: 120 };
  }
  markGridDirty(s);
}

function setClockHour(s: GameState, hour: number): void {
  // Day 1 starts at 07:30 -> totalHours = 7.5 + (gameTime / SECONDS_PER_DAY) * 24
  const dayOffset = Math.max(0, s.day - 1) * 24;
  const targetTotalHours = dayOffset + (hour >= 7.5 ? hour : hour + 24);
  s.gameTime = ((targetTotalHours - 7.5) / 24) * SECONDS_PER_DAY;
  s.hour = ((7.5 + (s.gameTime / SECONDS_PER_DAY) * 24) % 24);
  s.day = Math.floor((7.5 + (s.gameTime / SECONDS_PER_DAY) * 24) / 24) + 1;
}

export function runWave12PhysicalVisitorsTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`[wave12PhysicalVisitors] ${msg}`);
    assertions += 1;
  };

  // =========================================================================
  // 1. Frontier Inn Guest Check-In Spawns Physical Visitor Pawn Walking In
  // =========================================================================
  {
    const s = createTestColony(12401, 'Inn Harbor');
    buildEnclosedRoom(s, 14, 10, 7, 5, 3, [
      { dx: 2, dy: 2, type: 'tavern_bar' },
      { dx: 4, dy: 2, type: 'table' },
    ]);

    const res = admitLodgingGuest(s, {
      name: 'Bram Wayfarer',
      originFactionId: 'outlander_union',
      skill: 'cooking',
      skillLevel: 7,
      dailyBedFeeSilver: 4,
      dailyMealFeeSilver: 2,
      seasonLengthDays: 6,
      availableGuestBeds: 3,
    });
    check(res.ok && Boolean(res.guest), 'Frontier Inn guest admits cleanly');
    const guest = res.guest!;

    // Trigger via liveRuntimeBridge (the real live loop path)
    stepLiveRuntimeBridge(s);

    const expectedId = `inn_${guest.id}`;
    const phys = s.pawns.find((p) => p.id === expectedId);
    check(Boolean(phys), `Physical inn pawn (${expectedId}) must spawn on the map`);
    check(phys!.faction === 'visitor', 'Physical inn pawn must remain faction: visitor');
    check(phys!.name === 'Bram Wayfarer', 'Physical inn pawn must carry guest name');
    check(
      (phys!.leavesAt ?? 0) >= s.gameTime + 5 * SECONDS_PER_DAY,
      'Physical inn pawn leavesAt must match remaining stay days'
    );
    check(
      Boolean(phys!.speechBubble?.text?.includes('Frontier Inn')),
      `Physical inn pawn must show arrival bubble (got "${phys!.speechBubble?.text ?? ''}")`
    );
    check(
      phys!.path.length > 0,
      'Physical inn pawn spawned at map edge must have an active path into camp'
    );

    // Idempotency: calling syncPhysicalInnGuests again must NOT duplicate the pawn
    const secondSync = syncPhysicalInnGuests(s);
    check(secondSync.spawned === 0, 'Repeated syncPhysicalInnGuests must not duplicate existing inn pawn');
    check(
      s.pawns.filter((p) => p.id === expectedId).length === 1,
      'Exactly one physical pawn per staying inn guest'
    );

    // Verify guest actually walks from the edge into the Frontier Tavern
    const startDist = Math.hypot(phys!.x - 16.5, phys!.y - 12.5);
    for (let i = 0; i < 650; i++) {
      stepSimulation(s, 1 / 30);
      if (Math.hypot(phys!.x - 16.5, phys!.y - 12.5) <= 2.2) break;
    }
    const endDist = Math.hypot(phys!.x - 16.5, phys!.y - 12.5);
    check(
      endDist < startDist && endDist <= 2.5,
      `Inn guest must walk from map edge to the Frontier Tavern (start=${startDist.toFixed(1)}, end=${endDist.toFixed(1)})`
    );
  }

  // =========================================================================
  // 2. Max 3 Concurrent Cap + Clean Walk-Off Departure & Pruning
  // =========================================================================
  {
    const s = createTestColony(12402, 'Wayfarer Cap');
    buildEnclosedRoom(s, 14, 11, 7, 5, 3, [{ dx: 3, dy: 2, type: 'hearth_cafe' }]);

    const guestNames = ['Sera Flint', 'Orin Vale', 'Kira Moss', 'Talen Brook', 'Mila Reed'];
    for (let i = 0; i < guestNames.length; i++) {
      const r = admitLodgingGuest(s, {
        name: guestNames[i],
        originFactionId: 'outlander_union',
        skill: 'growing',
        skillLevel: 6,
        dailyBedFeeSilver: 3,
        dailyMealFeeSilver: 2,
        seasonLengthDays: 5,
        availableGuestBeds: 6,
      });
      check(r.ok, `Admit guest ${guestNames[i]}`);
    }

    const syncRes = syncPhysicalInnGuests(s);
    const livingInnPawns = s.pawns.filter((p) => p.id.startsWith('inn_') && !p.dead);
    check(
      syncRes.activeInnPawns === 3 && livingInnPawns.length === 3,
      `Physical inn pawns must cap strictly at 3 concurrent (got ${livingInnPawns.length})`
    );
    check(
      livingInnPawns.every((p) => p.faction === 'visitor'),
      'All physical inn pawns must stay faction: visitor'
    );

    // Move first inn pawn near center, then flip its guest record to departed_amicable
    const geo = ensureGeopoliticsLegacy17(s);
    const firstGuest = geo.lodgingGuests[0];
    const firstPawn = s.pawns.find((p) => p.id === `inn_${firstGuest.id}`)!;
    firstPawn.x = 18.5;
    firstPawn.y = 18.5;
    firstPawn.path = [];
    firstGuest.status = 'departed_amicable';

    const depSync = syncPhysicalInnGuests(s);
    check(depSync.departing === 1, 'Departed guest must trigger physical departure');
    check(
      (firstPawn.leavesAt ?? Infinity) <= s.gameTime,
      'Departed guest pawn must have leavesAt <= current gameTime'
    );

    // Step until departing pawn walks to the map edge and despawns (dead = true)
    for (let i = 0; i < 900 && !firstPawn.dead; i++) {
      stepSimulation(s, 1 / 30);
    }
    check(
      firstPawn.dead &&
        Math.min(firstPawn.x, firstPawn.y, s.width - firstPawn.x, s.height - firstPawn.y) <= 3.0,
      `Departed inn guest must walk off the map edge cleanly (dead=${firstPawn.dead}, pos=${firstPawn.x.toFixed(1)},${firstPawn.y.toFixed(1)})`
    );

    // Next sync prunes the dead departed pawn cleanly AND allows the 4th staying guest to walk in (still capped at 3!)
    const afterSync = syncPhysicalInnGuests(s);
    check(afterSync.pruned >= 1, 'Dead departed inn pawn must be pruned from state.pawns');
    check(
      !s.pawns.some((p) => p.id === `inn_${firstGuest.id}`),
      'Pruned departed inn pawn must no longer bloat state.pawns'
    );
    const activeAfter = s.pawns.filter((p) => p.id.startsWith('inn_') && !p.dead);
    check(
      activeAfter.length === 3,
      `After departure, waiting 4th guest fills slot up to strict cap of 3 (got ${activeAfter.length})`
    );
  }

  // =========================================================================
  // 3. Trader & Visitor Venue-Seeking, Atmospheric Bubbles & Two-Way Banter
  // =========================================================================
  {
    const s = createTestColony(12403, 'Lively Tavern');
    // Build enclosed Frontier Tavern + Hearth Cafe + Entertainment Hall + Table
    buildEnclosedRoom(s, 14, 10, 9, 5, 4, [
      { dx: 2, dy: 2, type: 'tavern_bar' },
      { dx: 4, dy: 2, type: 'hearth_cafe' },
      { dx: 6, dy: 2, type: 'game_hall' },
    ]);
    // Place an outdoor table too
    s.tiles[16][18].terrain = 'grass';
    s.tiles[16][18].natural = 'none';
    s.tiles[16][18].structure = { type: 'table', hp: 85, maxHp: 85 };
    markGridDirty(s);

    // Spawn a Trade Caravan via storyteller event
    runWithClock(s.simulation!, () => triggerStorytellerEvent(s, 'trader'));
    const traders = s.pawns.filter((p) => p.faction === 'trader' && !p.dead);
    check(traders.length >= 1, 'Trade caravan must spawn trader pawns');

    const trader = traders[0];
    // Verify trader targets a built venue right away
    check(
      trader.path.length > 0 &&
        (trader.job.label.includes('Tavern') ||
          trader.job.label.includes('Cafe') ||
          trader.job.label.includes('Game') ||
          trader.job.label.includes('Dining')),
      `Arriving trader must route to a built social venue (got "${trader.job.label}")`
    );

    const idx = getColonyIndex(s);
    const venueTiles = [
      ...(idx.structureTiles.tavern_bar ?? []),
      ...(idx.structureTiles.hearth_cafe ?? []),
      ...(idx.structureTiles.game_hall ?? []),
      ...(idx.structureTiles.table ?? []),
    ];
    const distToNearestVenue = (p: Pawn) =>
      Math.min(...venueTiles.map((t) => Math.hypot(p.x - (t.x + 0.5), p.y - (t.y + 0.5))));

    // Walk trader to venue & observe atmospheric venue speech bubble
    let sawVenueArrival = false;
    let sawAtmosphericBubble = false;
    for (let i = 0; i < 1200; i++) {
      stepSimulation(s, 1 / 30);
      if (distToNearestVenue(trader) <= 2.2) sawVenueArrival = true;
      if (trader.speechBubble?.text && trader.speechBubble.until > s.gameTime) {
        sawAtmosphericBubble = true;
      }
      if (sawVenueArrival && sawAtmosphericBubble) break;
    }
    check(sawVenueArrival, 'Trader must physically reach a built Tavern/Cafe/Game Hall/Table');
    check(sawAtmosphericBubble, 'Trader must emit crisp atmospheric speech bubble at venue');

    // Now test friendly two-way exchange within 3.5 tiles (joy +2, zero free items, cooldown-gated)
    const col = s.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    col.x = 16.5;
    col.y = 13.5;
    col.path = [];
    col.job = { type: 'idle', label: 'Taking a break' };
    col.speechBubble = undefined;
    col.joy = 60;

    trader.x = 17.5;
    trader.y = 13.5;
    trader.path = [];
    trader.idleWaitUntil = s.gameTime + 10;
    trader.speechBubble = undefined;
    trader.joy = 60;

    // Move other colonists away so we observe exact 1-to-1 pair
    for (const other of s.pawns) {
      if (other.faction === 'colony' && other.id !== col.id) {
        other.x = 30.5;
        other.y = 28.5;
        other.path = [];
      }
    }

    const resourcesBefore = JSON.stringify(s.resources);
    const stashBefore = JSON.stringify(s.weaponStash ?? {});
    const colJoyBefore = col.joy;
    const traderJoyBefore = trader.joy;

    // Advance gameTime past any previous banter cooldown
    s.classicMomentTriggered = true;
    s.gameTime += 40;
    trader.leavesAt = s.gameTime + 120;
    trader.idleWaitUntil = s.gameTime + 10;

    stepSimulation(s, 1 / 30);
    check(
      Boolean(trader.speechBubble?.text && col.speechBubble?.text),
      `Friendly two-way exchange must set speech bubbles on both visitor/trader and colonist (trader="${trader.speechBubble?.text}", col="${col.speechBubble?.text}")`
    );
    check(
      (col.joy ?? 0) >= colJoyBefore + 1.5 && (trader.joy ?? 0) >= traderJoyBefore + 1.5,
      `Two-way exchange must grant gentle +2 joy (col=${col.joy}, trader=${trader.joy})`
    );
    check(
      JSON.stringify(s.resources) === resourcesBefore &&
        JSON.stringify(s.weaponStash ?? {}) === stashBefore,
      'Visitor/trader banter must grant ZERO free resources or weapons'
    );

    // Cooldown guard: clearing bubbles immediately and stepping again must NOT spam +2 joy or bubbles
    const traderJoyAfterFirstChat = trader.joy ?? 0;
    trader.speechBubble = undefined;
    col.speechBubble = undefined;
    for (let i = 0; i < 30; i++) stepSimulation(s, 1 / 30);
    check(
      (trader.joy ?? 0) === traderJoyAfterFirstChat && !trader.speechBubble,
      `Visitor-colonist banter must be cooldown-gated so zero joy/bubble spam occurs (joyBefore=${traderJoyAfterFirstChat}, joyAfter=${trader.joy}, bubble=${trader.speechBubble?.text})`
    );
  }

  // =========================================================================
  // 4. Overnight Lodging in Spare Sheltered Beds + Dawn Wakeup
  // =========================================================================
  {
    const s = createTestColony(12404, 'Warm Bunk Inn');
    // Build an enclosed dorm with 4 sheltered beds for 3 colonists (1 genuine spare sheltered bed)
    buildEnclosedRoom(s, 14, 12, 8, 5, 4, [
      { dx: 1, dy: 1, type: 'bed' },
      { dx: 3, dy: 1, type: 'bed' },
      { dx: 5, dy: 1, type: 'bed' },
      { dx: 6, dy: 1, type: 'bed' },
    ]);
    // Verify beds are actually enclosed/sheltered
    check(isTileEnclosed(s, 15, 13), 'Dorm beds must be enclosed/sheltered');

    const res = admitLodgingGuest(s, {
      name: 'Nora Hearthbound',
      originFactionId: 'outlander_union',
      skill: 'medical',
      skillLevel: 7,
      dailyBedFeeSilver: 4,
      dailyMealFeeSilver: 2,
      seasonLengthDays: 5,
      availableGuestBeds: 2,
    });
    check(res.ok && Boolean(res.guest), 'Admit overnight inn guest');
    syncPhysicalInnGuests(s);

    const innPawn = s.pawns.find((p) => p.id === `inn_${res.guest!.id}`)!;
    innPawn.x = 18.5;
    innPawn.y = 18.5; // Right outside dorm door at (18, 16)
    innPawn.path = [];
    innPawn.rest = 55;
    innPawn.idleWaitUntil = 0;

    // Set clock to 22:30 (nighttime: hour >= 22 || hour < 6)
    setClockHour(s, 22.5);
    innPawn.leavesAt = s.gameTime + 4 * SECONDS_PER_DAY;

    let sleptIndoors = false;
    let restDuringSleep = innPawn.rest;
    for (let i = 0; i < 450; i++) {
      stepSimulation(s, 1 / 30);
      if (isResting(innPawn) && innPawn.job.targetX !== undefined && innPawn.job.targetY !== undefined) {
        const bedTile = s.tiles[innPawn.job.targetY]?.[innPawn.job.targetX];
        if (bedTile?.structure?.type === 'bed' && isTileEnclosed(s, bedTile.x, bedTile.y)) {
          sleptIndoors = true;
          restDuringSleep = innPawn.rest;
          if (restDuringSleep > 62) break;
        }
      }
    }
    check(
      sleptIndoors,
      `Inn guest must walk indoors and sleep in an unoccupied sheltered bed at night (job=${innPawn.job.type}:${innPawn.job.label}, pos=${innPawn.x.toFixed(1)},${innPawn.y.toFixed(1)})`
    );
    check(
      restDuringSleep > 60,
      `Inn guest must recover rest while sleeping indoors (rest=${restDuringSleep.toFixed(1)})`
    );

    // Advance to dawn (06:15) and verify clean wake-up!
    setClockHour(s, 6.25);
    innPawn.leavesAt = s.gameTime + 4 * SECONDS_PER_DAY;
    stepSimulation(s, 1 / 30);
    check(
      innPawn.job.type !== 'sleep',
      `Inn guest must wake cleanly at dawn (got job=${innPawn.job.type}:${innPawn.job.label})`
    );
    check(
      Boolean(innPawn.speechBubble?.text?.includes('Good morning')),
      `Inn guest should greet the morning on wakeup (got "${innPawn.speechBubble?.text ?? ''}")`
    );
  }

  // =========================================================================
  // 5. Zero Silent Recruitment, Save < 120 KB & 30Hz/60Hz Deterministic Parity
  // =========================================================================
  {
    const s = createTestColony(12405, 'Parity Inn');
    buildEnclosedRoom(s, 14, 10, 8, 5, 4, [
      { dx: 1, dy: 1, type: 'bed' },
      { dx: 3, dy: 1, type: 'bed' },
      { dx: 5, dy: 1, type: 'bed' },
      { dx: 6, dy: 1, type: 'bed' },
    ]);
    buildEnclosedRoom(s, 14, 17, 7, 5, 3, [
      { dx: 2, dy: 2, type: 'tavern_bar' },
      { dx: 4, dy: 2, type: 'hearth_cafe' },
    ]);
    s.resources.meal = 45;

    admitLodgingGuest(s, {
      name: 'Corin Stargazer',
      originFactionId: 'outlander_union',
      skill: 'intellectual',
      skillLevel: 8,
      dailyBedFeeSilver: 4,
      dailyMealFeeSilver: 2,
      seasonLengthDays: 6,
      availableGuestBeds: 3,
    });
    admitLodgingGuest(s, {
      name: 'Vexa Timber',
      originFactionId: 'starfarer_guild',
      skill: 'construction',
      skillLevel: 7,
      dailyBedFeeSilver: 4,
      dailyMealFeeSilver: 2,
      seasonLengthDays: 5,
      availableGuestBeds: 3,
    });

    // Save/Reload & Autopilot Zero Silent Recruitment check
    const auto = structuredClone(s);
    activateAutopilot(auto);
    auto.speed = 3;
    for (let i = 0; i < 500; i++) {
      auto.pendingEvent = null;
      auto.pendingRaidNegotiation = null;
      if (auto.speed === 0) auto.speed = 3;
      stepSimulation(auto, 0.09);
    }

    const innPawnsAuto = auto.pawns.filter((p) => p.id.startsWith('inn_'));
    check(innPawnsAuto.length >= 2, 'Autopilot run must spawn physical inn pawns for staying guests');
    check(
      innPawnsAuto.every((p) => p.faction === 'visitor'),
      'ZERO silent recruitment: every inn_* pawn must remain faction: visitor'
    );
    check(
      auto.pawns.filter((p) => p.faction === 'colony').length === 3,
      `Colony headcount must remain strictly 3 with zero silent recruitment (got ${auto.pawns.filter((p) => p.faction === 'colony').length})`
    );

    const saveRes = saveGame(auto);
    check(saveRes.ok, `saveGame must succeed (err=${saveRes.error ?? 'none'})`);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      (saveRes.bytes ?? 0) < 120 * 1024,
      `Save payload with physical inn guests must stay strictly < 120 KB (got ${saveKb.toFixed(1)} KB)`
    );
    const reloaded = loadSaveSlot(auto.colonyId!);
    check(Boolean(reloaded), 'Reloaded save must exist');
    check(
      reloaded!.pawns.filter((p) => p.id.startsWith('inn_') && p.faction === 'visitor').length ===
        innPawnsAuto.length,
      'Physical inn visitor pawns must survive save/reload cleanly'
    );
    deleteSaveSlot(auto.colonyId!);

    // Deterministic Replay Parity: 1x vs 3x × 30Hz vs 60Hz with active inn guests & tavern!
    const sample = (st: GameState) =>
      JSON.stringify([
        st.simulation!.rng,
        st.simulation!.sequence,
        st.day,
        Math.round(st.hour * 100),
        st.resources,
        st.pawns.map((p) => [
          p.id,
          p.faction,
          p.dead,
          Math.round(p.x * 100),
          Math.round(p.y * 100),
          Math.round((p.joy ?? 0) * 10),
          p.job.type,
        ]),
      ]);

    let baseline = '';
    for (const speed of [1, 3] as const) {
      for (const hz of [30, 60] as const) {
        const clone = structuredClone(s);
        clone.speed = speed;
        const steps = (48 * hz) / (speed === 3 ? 3.2 : 1);
        for (let i = 0; i < steps; i++) {
          if (hz === 60) Math.random(); // External Math.random noise must never drift sim
          stepSimulation(clone, 1 / hz);
        }
        const sig = sample(clone);
        if (!baseline) baseline = sig;
        check(
          sig === baseline,
          `Physical inn guests & venue AI must preserve exact deterministic replay parity (${speed}x @ ${hz}Hz)`
        );
      }
    }
  }

  return {
    assertions,
    detail: `Physical Frontier Inn guests (inn_* spawn/cap<=3/departure/pruning), Tavern/Cafe/Game Hall/Table venue-seeking, two-way colonist banter (+2 joy, 0 free items), overnight sheltered lodging + dawn wakeup, zero silent recruitment, <120KB save & 30Hz/60Hz deterministic parity (${assertions} checks).`,
  };
}
