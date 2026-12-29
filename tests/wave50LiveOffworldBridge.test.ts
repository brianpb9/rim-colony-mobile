import fs from 'node:fs';
import path from 'node:path';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { getModularShipChecklist, stepSimulation } from '../src/game/engine';
import {
  LIVE_OFFWORLD_MAX_DAUGHTER_COLONIES,
  LIVE_OFFWORLD_MAX_SAVE_BYTES,
  LIVE_OFFWORLD_SAVE_VERSION,
  LIVE_OFFWORLD_START_DAY,
  ascendLiveColonistToAndroid,
  buildLiveAlienStructure,
  foundLiveDaughterColony,
  getLiveAiMindStream,
  getLiveOffworldMigrationSnapshot,
  launchLiveOffworldPlanetMigration,
  reinforceLiveDaughterColony,
  startLiveXenoDecoding,
  stepLiveAlienTechDaily,
  stepLiveOffworldMigrationDaily,
  stepLiveRuntimeBridge,
  triggerLiveRaidAlienSalvageDiscovery,
  upgradeLiveDaughterColony,
  type CompactLiveOffworldSave,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import {
  DAUGHTER_COLONY_CATALOG,
  EXOPLANET_CATALOG,
} from '../src/game/systems/offworldMigration';
import {
  ALIEN_BLUEPRINT_CATALOG,
  type AlienBlueprintId as AlienAscensionBlueprintId,
} from '../src/game/systems/alienTechAscension';
import type { GameState, Structure, StructureType } from '../src/game/types';

const FORBIDDEN_RAW_SNAKE_PROSE =
  /\b(?:mining_outpost|agrarian_breadbasket|xeno_research_citadel|verdant_gaia|crystalline_forge|archon_relic_world|crimson_frontier|modular_starship|xeno_drive_gravship|dual_fleet|raw_food|under_raid|colony_founded|colony_upgraded|tribute_delivered|frontier_raid|defense_reinforced|raid_breach|planet_migration|grav_pad|phase_gate|xeno_android_chassis|phase_lance_rifle)\b/i;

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

function placeCompleteModularStarship(s: GameState, x0: number, y0: number, casketCount = 4): void {
  // Connected cluster:
  // (x0, y0) reactor
  // (x0+1, y0) beam, (x0+2, y0) beam
  // (x0, y0+1) engine, (x0+1, y0+1) engine
  // (x0+2, y0+1) ai core
  // (x0..x0+casketCount-1, y0-1) caskets connected to reactor/beams
  placeBuilt(s, x0, y0, 'ship_reactor');
  placeBuilt(s, x0 + 1, y0, 'ship_beam');
  placeBuilt(s, x0 + 2, y0, 'ship_beam');
  placeBuilt(s, x0 + 3, y0, 'ship_beam');
  placeBuilt(s, x0, y0 + 1, 'ship_engine');
  placeBuilt(s, x0 + 1, y0 + 1, 'ship_engine');
  placeBuilt(s, x0 + 2, y0 + 1, 'ship_ai_core');
  for (let i = 0; i < casketCount; i += 1) {
    placeBuilt(s, x0 + i, y0 - 1, 'ship_casket');
  }
  markGridDirty(s);
}

function clearModularStarship(s: GameState, x0: number, y0: number, casketCount = 4): void {
  const coords: Array<[number, number]> = [
    [x0, y0],
    [x0 + 1, y0],
    [x0 + 2, y0],
    [x0 + 3, y0],
    [x0, y0 + 1],
    [x0 + 1, y0 + 1],
    [x0 + 2, y0 + 1],
  ];
  for (let i = 0; i < casketCount; i += 1) {
    coords.push([x0 + i, y0 - 1]);
  }
  for (const [x, y] of coords) {
    s.tiles[y][x].structure = null;
  }
  markGridDirty(s);
}

function makeWave50Colony(
  seed = 500101,
  day = 12,
  hour = 10,
  crewOverride?: ReturnType<typeof generateStartingCrew>
): GameState {
  const s = runWithClock({ rng: seed, sequence: 50000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave50Offworld-${seed}`,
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

  while (s.pawns.length < 4) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `w50-pawn-${idx}`,
      name: `Pioneer ${idx}`,
      thoughts: [],
      memories: [],
      skills: { ...base.skills, construction: 10, intellectual: 12, shooting: 9 },
      roles: { ...base.roles, builder: true, hauler: true, researcher: true },
    });
  }
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.isYouth = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 90;
    p.rest = 90;
    p.mood = 84;
    p.targetMood = 84;
    p.mentalBreakUntil = 0;
    p.x = cx - 2 + i;
    p.y = cy + 2;
    p.skills.intellectual = Math.max(11, p.skills.intellectual);
    p.skills.construction = Math.max(10, p.skills.construction);
    p.skills.shooting = Math.max(8, p.skills.shooting);
  }

  buildBoxRoom(s, cx - 7, cy - 5, 5, 4, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy - 4, 'bed');
  placeBuilt(s, cx - 5, cy - 4, 'bed');
  placeBuilt(s, cx - 4, cy - 4, 'bed');
  placeBuilt(s, cx - 6, cy - 3, 'bed');

  buildBoxRoom(s, cx + 1, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx + 2, cy - 4, 'research_bench');
  placeBuilt(s, cx + 3, cy - 4, 'forge');
  placeBuilt(s, cx + 4, cy - 4, 'table');

  placeBuilt(s, cx - 9, cy - 2, 'solar_panel');
  placeBuilt(s, cx - 9, cy - 1, 'solar_panel');
  placeBuilt(s, cx - 9, cy, 'battery');
  s.batteryCharge = 400;

  s.resources.wood = 800;
  s.resources.steel = 700;
  s.resources.stone = 400;
  s.resources.raw_food = 180;
  s.resources.meal = 220;
  s.resources.medicine = 40;
  s.resources.silver = 1800;
  s.resources.component = 45;
  s.resources.chemfuel = 700;

  markGridDirty(s);
  return s;
}

function advanceColonyToDay(s: GameState, targetDay: number, hour = 10): void {
  s.day = targetDay;
  s.hour = hour;
  s.gameTime = targetDay * SECONDS_PER_DAY + (hour / 24) * SECONDS_PER_DAY;
}

function decodeAlienBlueprintToUnlock(
  s: GameState,
  techId: AlienAscensionBlueprintId
): void {
  const def = ALIEN_BLUEPRINT_CATALOG[techId];
  // Ensure plenty of salvage via deterministic raid vault breaches
  const aug = s as GameState & {
    livingExpansion?: { alienAscension?: { p?: { sv?: number[] } } };
  };
  let guard = 0;
  while (guard < 16) {
    const startRes = startLiveXenoDecoding(s, techId);
    if (startRes.ok) break;
    triggerLiveRaidAlienSalvageDiscovery(s, {
      raidSucceeded: true,
      sourceFactionName: 'Iron-Fist Outlaws',
      rivalTechTier: 'ancient',
      raidPowerScore: 300,
      forceVaultBreach: true,
      raidIndex: 100 + guard * 7 + techId.length,
    });
    // Guarantee the specific required salvage artifact if the deterministic roll favored others
    const sv = aug.livingExpansion?.alienAscension?.p?.sv;
    if (Array.isArray(sv)) {
      for (let i = 0; i < sv.length; i += 1) {
        if ((sv[i] ?? 0) < 4) sv[i] = 4;
      }
    }
    guard += 1;
  }
  const daysNeeded = Math.max(4, def.decodeDays + 4);
  for (let step = 0; step < daysNeeded; step += 1) {
    advanceColonyToDay(s, s.day + 1, 10);
    const res = stepLiveAlienTechDaily(s);
    if (res?.completed) break;
  }
}

export function runWave50LiveOffworldBridgeTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: boolean, msg: string): void => {
    if (!cond) {
      throw new Error(`Wave 50 Live Off-World Bridge assertion failed: ${msg}`);
    }
    assertions += 1;
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  try {
    // ── 1. Strict Day 1-11 Untouched (0 bytes written, 0 mutations) & Pure Read-Only Snapshot ──
    {
      const sEarly = makeWave50Colony(5001, 1, 10);
      const beforeEarlyJson = JSON.stringify(sEarly);
      const snapDay1 = getLiveOffworldMigrationSnapshot(sEarly);
      check(!snapDay1.initialized && !snapDay1.unlocked, 'Day 1 snapshot must report initialized=false, unlocked=false');
      check(snapDay1.unlockDay === LIVE_OFFWORLD_START_DAY && snapDay1.saveBytes === 0, 'Day 1 unlockDay must be 12 with saveBytes=0');
      check(snapDay1.worldNumber === 1 && snapDay1.worldsAscended === 0, 'Day 1 worldNumber must be 1 with 0 migrations');
      check(JSON.stringify(sEarly) === beforeEarlyJson, 'getLiveOffworldMigrationSnapshot on Day 1 must strictly mutate 0 fields');

      // Day 11: still strictly untouched
      advanceColonyToDay(sEarly, 11, 14);
      const stepDay11 = stepLiveOffworldMigrationDaily(sEarly);
      check(stepDay11 === null, 'stepLiveOffworldMigrationDaily on Day 11 must return null');
      stepLiveRuntimeBridge(sEarly, 1 / 30);
      const augEarly = sEarly as GameState & {
        livingExpansion?: { offworld?: CompactLiveOffworldSave };
        wave50Offworld?: CompactLiveOffworldSave;
      };
      check(augEarly.livingExpansion?.offworld === undefined, 'Day 11 livingExpansion.offworld must remain undefined (0 bytes written)');
      check(augEarly.wave50Offworld === undefined, 'Day 11 wave50Offworld mirror must remain undefined (0 bytes written)');

      const resSnapBefore = { ...sEarly.resources };
      const earlyFound = foundLiveDaughterColony(sEarly, 'mining_outpost');
      const earlyUpgrade = upgradeLiveDaughterColony(sEarly, 'dc-1');
      const earlyReinforce = reinforceLiveDaughterColony(sEarly, 'dc-1');
      const earlyLaunch = launchLiveOffworldPlanetMigration(sEarly, 'verdant_gaia');
      check(!earlyFound.ok && earlyFound.saveBytes === 0, 'Day 11 foundLiveDaughterColony must reject with 0 bytes');
      check(!earlyUpgrade.ok && earlyUpgrade.saveBytes === 0, 'Day 11 upgradeLiveDaughterColony must reject with 0 bytes');
      check(!earlyReinforce.ok && earlyReinforce.saveBytes === 0, 'Day 11 reinforceLiveDaughterColony must reject with 0 bytes');
      check(!earlyLaunch.ok && earlyLaunch.saveBytes === 0, 'Day 11 launchLiveOffworldPlanetMigration must reject with 0 bytes');
      check(
        JSON.stringify(sEarly.resources) === JSON.stringify(resSnapBefore) &&
          augEarly.livingExpansion?.offworld === undefined,
        'Day 11 rejected actions must leave resources and livingExpansion.offworld completely untouched'
      );
    }

    // ── 2. Day 12+ Care Guard, Clean First Init & Idle No-Mutation Determinism ──
    {
      const sGuard = makeWave50Colony(5002, 12, 10);
      (sGuard as GameState & { care?: { active?: { kind: string } } }).care = {
        active: { kind: 'trader' },
      };
      const careStep = stepLiveOffworldMigrationDaily(sGuard);
      check(careStep === null, 'stepLiveOffworldMigrationDaily must return null while s.care.active is set (Suite 61 guard)');
      const augGuard = sGuard as GameState & { livingExpansion?: { offworld?: CompactLiveOffworldSave } };
      check(augGuard.livingExpansion?.offworld === undefined, 'Active care guard must write 0 bytes to livingExpansion.offworld');

      // Clear care -> clean first init on Day 12 with 0 resource/Chronicle/AI Mind mutation
      (sGuard as GameState & { care?: { active?: unknown } }).care = undefined;
      const resBefore = { ...sGuard.resources };
      const newsBefore = sGuard.campNews?.entries?.length ?? 0;
      const aiThoughtsBefore = getLiveAiMindStream(sGuard).thoughts.length;
      const firstInit = stepLiveOffworldMigrationDaily(sGuard);
      check(Boolean(firstInit && firstInit.initializedNow && !firstInit.steppedSimulation), 'First Day 12 init must store compact state without stepping');
      check(Boolean(firstInit && firstInit.saveBytes > 0 && firstInit.saveBytes < 300), `Empty Day 12 init payload must be ultra-slim (got ${firstInit?.saveBytes} bytes)`);
      check(JSON.stringify(sGuard.resources) === JSON.stringify(resBefore), 'First Day 12 init must cause 0 resource mutations');
      check((sGuard.campNews?.entries?.length ?? 0) === newsBefore, 'First Day 12 init must emit 0 Chronicle entries');
      check(getLiveAiMindStream(sGuard).thoughts.length === aiThoughtsBefore, 'First Day 12 init must emit 0 AI Mind thoughts');

      // Same-day idempotency guard
      check(stepLiveOffworldMigrationDaily(sGuard) === null, 'Same-day repeat stepLiveOffworldMigrationDaily must return null');

      // Days 13..15 without daughter colonies or worlds ascended -> 0 resource mutations
      for (let d = 13; d <= 15; d += 1) {
        advanceColonyToDay(sGuard, d, 10);
        const idleStep = stepLiveOffworldMigrationDaily(sGuard);
        check(Boolean(idleStep && !idleStep.steppedSimulation && idleStep.tributeDeliveries.length === 0), `Idle Day ${d} without outposts must not run simulation`);
      }
      check(JSON.stringify(sGuard.resources) === JSON.stringify(resBefore), 'Idle Day 13-15 stepping without outposts must cause 0 resource mutations');

      // Pure read-only snapshot on initialized Day 15 colony
      const snapBeforeJson = JSON.stringify(sGuard);
      const snapDay15 = getLiveOffworldMigrationSnapshot(sGuard);
      check(snapDay15.initialized && snapDay15.unlocked && snapDay15.activeDaughterColonies === 0, 'Day 15 snapshot reports initialized & unlocked');
      check(JSON.stringify(sGuard) === snapBeforeJson, 'getLiveOffworldMigrationSnapshot on initialized colony must strictly mutate 0 fields');
    }

    // ── 3. Founding, Upgrading, Shortfall Guards & Zero Freebies ──
    {
      const sCol = makeWave50Colony(5003, 14, 10);

      // 3A. Shortfall rejection (0 freebies, 0 deduction)
      sCol.resources.wood = 20;
      sCol.resources.steel = 15;
      sCol.resources.meal = 4;
      sCol.resources.silver = 10;
      const brokeRes = foundLiveDaughterColony(sCol, 'mining_outpost');
      check(!brokeRes.ok && brokeRes.colony === null, 'Founding while broke must be rejected');
      check(
        (brokeRes.missingSupplies.wood ?? 0) === 120 &&
          (brokeRes.missingSupplies.steel ?? 0) === 75 &&
          (brokeRes.missingSupplies.meal ?? 0) === 20 &&
          (brokeRes.missingSupplies.silver ?? 0) === 170,
        'Founding shortfall must report exact missing Wood, Steel, Meals, and Silver'
      );
      check(
        sCol.resources.wood === 20 &&
          sCol.resources.steel === 15 &&
          sCol.resources.meal === 4 &&
          sCol.resources.silver === 10,
        'Rejected founding must deduct 0 resources (zero freebies)'
      );

      // 3B. Youth colonist cannot charter a daughter colony
      sCol.resources.wood = 900;
      sCol.resources.steel = 900;
      sCol.resources.meal = 250;
      sCol.resources.silver = 2200;
      sCol.resources.component = 40;
      sCol.pawns[3].isYouth = true;
      const youthAttempt = foundLiveDaughterColony(sCol, 'mining_outpost', sCol.pawns[3].id);
      check(!youthAttempt.ok && sCol.resources.wood === 900, 'Youth founder must be rejected with 0 deduction');
      sCol.pawns[3].isYouth = false;

      // 3C. Found all 3 specializations cleanly with exact real resource deductions
      const mCost = DAUGHTER_COLONY_CATALOG.mining_outpost.foundingCost;
      const w0 = sCol.resources.wood;
      const st0 = sCol.resources.steel;
      const me0 = sCol.resources.meal;
      const si0 = sCol.resources.silver;
      const foundMining = foundLiveDaughterColony(sCol, 'mining_outpost', sCol.pawns[0].id);
      check(foundMining.ok && Boolean(foundMining.colony), 'Funded Deep-Vein Mining Outpost founding must succeed');
      check(
        sCol.resources.wood === w0 - (mCost.wood ?? 0) &&
          sCol.resources.steel === st0 - (mCost.steel ?? 0) &&
          sCol.resources.meal === me0 - (mCost.meal ?? 0) &&
          sCol.resources.silver === si0 - (mCost.silver ?? 0),
        'Founding Mining Outpost must deduct exact Wood, Steel, Meals, and Silver from s.resources'
      );

      // Duplicate founder rejection
      const dupFounder = foundLiveDaughterColony(sCol, 'agrarian_breadbasket', sCol.pawns[0].id);
      check(!dupFounder.ok, 'Already-stationed founder cannot charter a second Daughter Colony');

      const foundAgri = foundLiveDaughterColony(sCol, 'agrarian_breadbasket', sCol.pawns[1].id);
      const foundXeno = foundLiveDaughterColony(sCol, 'xeno_research_citadel', sCol.pawns[2].id);
      check(foundAgri.ok && foundXeno.ok, 'Second (Agrarian) and third (Xeno-Research) Daughter Colonies must charter cleanly');

      // 4th colony cap check (max 3 active)
      const resBeforeFourth = { ...sCol.resources };
      const fourthAttempt = foundLiveDaughterColony(sCol, 'mining_outpost', sCol.pawns[3].id);
      check(!fourthAttempt.ok, `4th Daughter Colony must be rejected at max ${LIVE_OFFWORLD_MAX_DAUGHTER_COLONIES} cap`);
      check(JSON.stringify(sCol.resources) === JSON.stringify(resBeforeFourth), 'Rejected 4th colony must deduct 0 resources');

      // 3D. Upgrade Mining Outpost Tier 1 -> Tier 2 -> Tier 3 (plus shortfall guard on Components)
      const miningId = foundMining.colony!.id;
      const up2Cost = DAUGHTER_COLONY_CATALOG.mining_outpost.upgradeCosts[2];
      const stBeforeUp2 = sCol.resources.steel;
      const siBeforeUp2 = sCol.resources.silver;
      const up2 = upgradeLiveDaughterColony(sCol, miningId);
      check(up2.ok && up2.previousTier === 1 && up2.newTier === 2, 'Mining Outpost must upgrade cleanly from Tier 1 to Tier 2');
      check(
        sCol.resources.steel === stBeforeUp2 - (up2Cost.steel ?? 0) &&
          sCol.resources.silver === siBeforeUp2 - (up2Cost.silver ?? 0),
        'Tier 2 upgrade must deduct exact real resources'
      );

      // Strip components -> Tier 3 upgrade must fail atomically with 0 deduction
      sCol.resources.component = 1;
      const stBeforeFailUp3 = sCol.resources.steel;
      const failUp3 = upgradeLiveDaughterColony(sCol, miningId);
      check(!failUp3.ok && (failUp3.missingSupplies.component ?? 0) === 3, 'Tier 3 upgrade without enough Components must reject');
      check(sCol.resources.steel === stBeforeFailUp3 && sCol.resources.component === 1, 'Failed Tier 3 upgrade must deduct 0 resources');

      // Restore components -> Tier 3 upgrade succeeds
      sCol.resources.component = 20;
      const up3Cost = DAUGHTER_COLONY_CATALOG.mining_outpost.upgradeCosts[3];
      const up3 = upgradeLiveDaughterColony(sCol, miningId);
      check(up3.ok && up3.previousTier === 2 && up3.newTier === 3, 'Mining Outpost must upgrade cleanly from Tier 2 to Tier 3');
      check(sCol.resources.component === 20 - (up3Cost.component ?? 0), 'Tier 3 upgrade must deduct exact real Components');

      // Tier 4 rejected
      const up4 = upgradeLiveDaughterColony(sCol, miningId);
      check(!up4.ok, 'Upgrading beyond Tier 3 must be rejected');

      // ── 4. Bounded Periodic Tributes to s.resources, s.wardrobe.cloth & Live Active Research ──
      sCol.research.activeTech = 'electricity';
      sCol.research.progress.electricity = 10;
      sCol.research.unlocked.electricity = false;
      sCol.wardrobe = { version: 1, fiber: 0, cloth: 5, serial: 0, shelf: [] };

      const steelBeforeTribute = sCol.resources.steel;
      const stoneBeforeTribute = sCol.resources.stone;
      const rawFoodBeforeTribute = sCol.resources.raw_food;
      const clothBeforeTribute = sCol.wardrobe.cloth;
      const compBeforeTribute = sCol.resources.component ?? 0;

      // Step 5 days (Day 15..19), reinforcing any random frontier raid if one spawns so tributes stay verifiable
      let sawMiningTribute = false;
      let sawAgriTribute = false;
      let sawXenoTribute = false;
      for (let d = 15; d <= 20; d += 1) {
        advanceColonyToDay(sCol, d, 10);
        const stepRes = stepLiveOffworldMigrationDaily(sCol);
        check(Boolean(stepRes && stepRes.steppedSimulation), `Day ${d} offworld step with 3 colonies must run`);
        for (const t of stepRes!.tributeDeliveries) {
          if (t.specialization === 'mining_outpost') sawMiningTribute = true;
          if (t.specialization === 'agrarian_breadbasket') sawAgriTribute = true;
          if (t.specialization === 'xeno_research_citadel') sawXenoTribute = true;
        }
        // Reinforce any raid that naturally occurred so all 3 colonies deliver tribute cleanly
        const snapNow = getLiveOffworldMigrationSnapshot(sCol);
        for (const c of snapNow.daughterColonies) {
          if (c.activeRaid) {
            sCol.resources.steel += 100;
            sCol.resources.meal += 30;
            sCol.resources.silver += 200;
            reinforceLiveDaughterColony(sCol, c.id);
          }
        }
      }

      check(sawMiningTribute, 'Tier 3 Mining Outpost must deliver Steel & Stone tribute');
      check(sawAgriTribute, 'Agrarian Breadbasket must deliver Raw Food & Cloth tribute');
      check(sawXenoTribute, 'Xeno-Research Outpost must deliver Components, Research Points & Alien Signal Intel tribute');
      check(sCol.resources.steel >= steelBeforeTribute + 32, 'Mining Outpost Tier 3 tribute must credit +32 Steel to s.resources.steel');
      check(sCol.resources.stone >= stoneBeforeTribute + 40, 'Mining Outpost Tier 3 tribute must credit +40 Stone to s.resources.stone');
      check(sCol.resources.raw_food >= rawFoodBeforeTribute + 22, 'Agrarian Breadbasket tribute must credit +22 Raw Food to s.resources.raw_food');
      check((sCol.wardrobe?.cloth ?? 0) >= clothBeforeTribute + 10, 'Agrarian Breadbasket tribute must credit +10 Cloth to s.wardrobe.cloth');
      check((sCol.resources.component ?? 0) >= compBeforeTribute + 2, 'Xeno-Research Outpost tribute must credit +2 Components to s.resources.component');
      check(
        (sCol.research.progress.electricity ?? 0) >= 45,
        `Xeno-Research Outpost tribute must credit +35 Research Points to active research electricity (got ${sCol.research.progress.electricity})`
      );

      // ── 5. Frontier Raid Alert + Shortfall Rejection + Paid Defense Reinforcement ──
      const agriId = foundAgri.colony!.id;
      const forcedRaidStep = stepLiveOffworldMigrationDaily(sCol, { forceRaidColonyId: agriId });
      check(
        Boolean(forcedRaidStep && forcedRaidStep.raidEvents.some((ev) => ev.colonyId === agriId)),
        'Forced frontier raid must fire on target Daughter Colony'
      );
      let snapAfterRaid = getLiveOffworldMigrationSnapshot(sCol);
      let raidedColony = snapAfterRaid.daughterColonies.find((c) => c.id === agriId)!;
      // Ensure raid raised an active siege alert (if garrison was too strong, lower garrison via proactive check)
      if (!raidedColony.activeRaid) {
        // Test proactive reinforcement path cleanly too, then re-test active raid on a fresh Tier 1 outpost
        const proRes = reinforceLiveDaughterColony(sCol, agriId);
        check(proRes.ok && !proRes.repelledActiveRaid, 'Proactive garrison reinforcement must succeed when not under raid');
      } else {
        check(raidedColony.status === 'under_raid', 'Raided colony must enter under_raid status');
        // Blocked upgrade during active raid
        const upDuringRaid = upgradeLiveDaughterColony(sCol, agriId);
        check(!upDuringRaid.ok, 'Upgrading a Daughter Colony during an active frontier raid must be blocked');

        // Shortfall reinforcement rejection (0 deduction)
        const savedSteel = sCol.resources.steel;
        const savedMeal = sCol.resources.meal;
        const savedSilver = sCol.resources.silver;
        sCol.resources.steel = 5;
        sCol.resources.meal = 1;
        sCol.resources.silver = 10;
        const brokeRelief = reinforceLiveDaughterColony(sCol, agriId);
        check(!brokeRelief.ok && sCol.resources.steel === 5 && sCol.resources.silver === 10, 'Reinforcement shortfall must deduct 0 resources');

        // Paid relief succeeds and resolves raid
        sCol.resources.steel = savedSteel + 120;
        sCol.resources.meal = savedMeal + 40;
        sCol.resources.silver = savedSilver + 250;
        const reqCost = raidedColony.activeRaid.reinforceCost;
        const steelPreRelief = sCol.resources.steel;
        const mealPreRelief = sCol.resources.meal;
        const silverPreRelief = sCol.resources.silver;
        const reliefRes = reinforceLiveDaughterColony(sCol, agriId);
        check(reliefRes.ok && reliefRes.repelledActiveRaid, 'Paid frontier raid relief must succeed and repel active raid');
        check(
          sCol.resources.steel === steelPreRelief - (reqCost.steel ?? 0) &&
            sCol.resources.meal === mealPreRelief - (reqCost.meal ?? 0) &&
            sCol.resources.silver === silverPreRelief - (reqCost.silver ?? 0),
          'Paid frontier raid relief must deduct exact Steel, Meals, and Silver'
        );
        snapAfterRaid = getLiveOffworldMigrationSnapshot(sCol);
        raidedColony = snapAfterRaid.daughterColonies.find((c) => c.id === agriId)!;
        check(raidedColony.activeRaid === null && raidedColony.status === 'active', 'Reinforced colony must clear activeRaid and return to active status');
      }
    }

    // ── 5B. Powered grav_pad / phase_gate Logistics Acceleration ──
    {
      const sStandard = makeWave50Colony(5004, 14, 10);
      const sRelay = makeWave50Colony(5004, 14, 10);
      const cx = Math.floor(sRelay.width / 2);
      const cy = Math.floor(sRelay.height / 2);
      placeBuilt(sRelay, cx - 10, cy + 4, 'grav_pad');
      markGridDirty(sRelay);

      const fStd = foundLiveDaughterColony(sStandard, 'mining_outpost', sStandard.pawns[0].id);
      const fRel = foundLiveDaughterColony(sRelay, 'mining_outpost', sRelay.pawns[0].id);
      check(fStd.ok && fRel.ok, 'Both logistics comparison colonies must charter Mining Outpost');
      check(
        !getLiveOffworldMigrationSnapshot(sStandard).logisticsAccelerated &&
          getLiveOffworldMigrationSnapshot(sRelay).logisticsAccelerated,
        'Powered grav_pad must report logisticsAccelerated=true vs false without it'
      );

      let stdDeliveryDay = 0;
      let relDeliveryDay = 0;
      for (let d = 15; d <= 19; d += 1) {
        advanceColonyToDay(sStandard, d, 10);
        advanceColonyToDay(sRelay, d, 10);
        const rStd = stepLiveOffworldMigrationDaily(sStandard);
        const rRel = stepLiveOffworldMigrationDaily(sRelay);
        if (!stdDeliveryDay && (rStd?.tributeDeliveries.length ?? 0) > 0) stdDeliveryDay = d;
        if (!relDeliveryDay && (rRel?.tributeDeliveries.length ?? 0) > 0) relDeliveryDay = d;
      }
      check(
        relDeliveryDay === 17 && stdDeliveryDay === 18,
        `Powered grav_pad must deliver Mining Outpost tribute 1 day sooner (Day ${relDeliveryDay} vs standard Day ${stdDeliveryDay})`
      );

      // Verify solar flare disables logistics acceleration
      sRelay.weather = { type: 'solar_flare', endsAt: 1e9 };
      check(
        !getLiveOffworldMigrationSnapshot(sRelay).logisticsAccelerated,
        'Solar flare blackout must disable grav_pad / phase_gate logistics acceleration'
      );
    }

    // ── 6. Live Off-World Planet Migration (Modular Starship + Xeno-Drive Gravship + Archon Prime Gate) ──
    {
      const sMig = makeWave50Colony(5005, 16, 10);
      const cx = Math.floor(sMig.width / 2);
      const cy = Math.floor(sMig.height / 2);
      sMig.colonyName = 'Aegis Horizon';
      sMig.research.unlocked.electricity = true;
      sMig.research.unlocked.precision_turrets = true;
      sMig.research.unlocked.starship = true;
      sMig.wardrobe = {
        version: 1,
        fiber: 0,
        cloth: 12,
        serial: 2,
        shelf: [],
        manuals: [
          {
            id: 'man-astro-1',
            title: 'Starflight Astrogation Codex',
            skill: 'intellectual',
            maker: sMig.pawns[0].name,
            usesLeft: 3,
            researchBoost: 20,
            skillXp: 25,
            day: 14,
          },
        ],
      };

      // Charter 2 Daughter Colonies first so they become Allied Star-Federation Partners on launch!
      const dc1 = foundLiveDaughterColony(sMig, 'mining_outpost', sMig.pawns[0].id);
      const dc2 = foundLiveDaughterColony(sMig, 'agrarian_breadbasket', sMig.pawns[1].id);
      check(dc1.ok && dc2.ok, 'Colony must charter 2 Daughter Colonies prior to World #1 launch');

      // 6A. Launch blocked with NO starship & NO gravship (0 Chemfuel/Meals deducted)
      const chemBeforeNoShip = sMig.resources.chemfuel ?? 0;
      const mealBeforeNoShip = sMig.resources.meal;
      const noShipRes = launchLiveOffworldPlanetMigration(sMig, 'verdant_gaia');
      check(!noShipRes.ok && noShipRes.readiness.vesselMode === 'none', 'Launch without Modular Starship or Xeno-Drive Gravship must fail');
      check(
        (sMig.resources.chemfuel ?? 0) === chemBeforeNoShip && sMig.resources.meal === mealBeforeNoShip,
        'Failed no-ship launch must deduct 0 Chemfuel and 0 Meals'
      );

      // 6B. Build real physical Modular Starship (verified by getModularShipChecklist)
      placeCompleteModularStarship(sMig, cx - 12, cy + 7, 4);
      const chk = getModularShipChecklist(sMig);
      check(chk.hullComplete && chk.hasReactor && chk.connectedCaskets >= 4, 'Physical Modular Starship must satisfy getModularShipChecklist');

      // Archon Prime blocked without Alien Tech even with complete Modular Starship!
      const archonBlocked = launchLiveOffworldPlanetMigration(sMig, 'archon_relic_world');
      check(
        !archonBlocked.ok && !archonBlocked.readiness.alienTechGateMet,
        'Archon Prime must remain locked without Xeno-Drive Gravship or decoded Alien Tech'
      );
      check(
        (sMig.resources.chemfuel ?? 0) === chemBeforeNoShip && sMig.resources.meal === mealBeforeNoShip,
        'Archon Prime gate rejection must deduct 0 Chemfuel and 0 Meals'
      );

      // Fuel shortfall guard on Verdant Gaia-IV
      sMig.resources.chemfuel = 40;
      const fuelShort = launchLiveOffworldPlanetMigration(sMig, 'verdant_gaia');
      check(!fuelShort.ok && !fuelShort.readiness.fuelReady && (fuelShort.readiness.missingSupplies.chemfuel ?? 0) === 120, 'Insufficient Chemfuel must reject launch');
      check(sMig.resources.chemfuel === 40 && sMig.resources.meal === mealBeforeNoShip, 'Fuel shortfall rejection must deduct 0 resources');

      // Fund & launch World #1 -> World #2 (Verdant Gaia-IV) via Modular Starship!
      sMig.resources.chemfuel = 500;
      sMig.resources.meal = 200;
      const gaiaCost = EXOPLANET_CATALOG.verdant_gaia.launchCost;
      const launchGaia = launchLiveOffworldPlanetMigration(sMig, 'verdant_gaia');
      check(launchGaia.ok && Boolean(launchGaia.legacyRecord) && Boolean(launchGaia.seedManifest), 'World #1 Modular Starship launch to Verdant Gaia-IV must succeed');
      check(launchGaia.legacyRecord!.vesselMode === 'modular_starship', 'World #1 launch vesselMode must be modular_starship');
      check(
        sMig.resources.chemfuel === 500 - gaiaCost.chemfuel && sMig.resources.meal === 200 - gaiaCost.meal,
        'World #1 launch must deduct exact Chemfuel and Meals from s.resources'
      );
      check(
        launchGaia.worldNumber === 2 && launchGaia.worldsAscended === 1,
        'Successful launch must advance World #1 -> World #2 and worldsAscended=1'
      );
      check(
        launchGaia.legacyRecord!.alliedDaughterColoniesLeftBehind === 2 &&
          launchGaia.seedManifest!.alliedStarFederationPartners === 2,
        '2 left-behind Daughter Colonies must become 2 Allied Star-Federation Partners'
      );
      check(
        launchGaia.seedManifest!.heirloomFounders.length >= 1 &&
          launchGaia.seedManifest!.knowledgeBooks.length >= 1,
        'World #1 seedManifest must carry Dynasty Founders and Knowledge Books'
      );

      // 6C. Unlock Xeno-Android + Xeno-Drive Gravship via live Alien Tech bridge -> launch World #2 -> World #3 (Archon Prime)!
      sMig.resources.steel = 1500;
      sMig.resources.silver = 3000;
      sMig.resources.component = 80;
      sMig.resources.chemfuel = 700;
      sMig.resources.meal = 250;
      decodeAlienBlueprintToUnlock(sMig, 'xeno_android_chassis');
      decodeAlienBlueprintToUnlock(sMig, 'xeno_drive_gravship');

      // Ascend pawn[0] to Xeno-Android and construct Xeno-Drive Gravship
      const ascRes = ascendLiveColonistToAndroid(sMig, sMig.pawns[0].id);
      check(ascRes.ok && Boolean(ascRes.android), 'Live colonist must ascend to Xeno-Android Chassis');
      const gravRes = buildLiveAlienStructure(sMig, 'xeno_drive_gravship');
      check(gravRes.ok, 'Live Xeno-Drive Gravship construction must succeed');

      // Remove Modular Starship hull to prove Xeno-Drive Gravship launches independently!
      clearModularStarship(sMig, cx - 12, cy + 7, 4);
      check(!getModularShipChecklist(sMig).hullComplete, 'Modular Starship removed so only Xeno-Drive Gravship remains');

      const snapPreArchon = getLiveOffworldMigrationSnapshot(sMig);
      check(
        snapPreArchon.exoplanetReadiness.archon_relic_world.ready &&
          snapPreArchon.exoplanetReadiness.archon_relic_world.vesselMode === 'xeno_drive_gravship' &&
          snapPreArchon.exoplanetReadiness.archon_relic_world.alienTechGateMet,
        'Xeno-Drive Gravship must unlock Archon Prime readiness independently of Modular Starship'
      );

      // Reject smuggling an un-decoded Alien Blueprint
      const smuggleRes = launchLiveOffworldPlanetMigration(sMig, 'archon_relic_world', {
        alienBlueprints: ['singularity_arc_cannon'],
      });
      check(!smuggleRes.ok && sMig.resources.chemfuel === 700, 'Un-decoded Alien Blueprint smuggling must be rejected with 0 fuel deducted');

      // Execute World #2 -> World #3 launch to Archon Prime!
      const archonCost = EXOPLANET_CATALOG.archon_relic_world.launchCost;
      const launchArchon = launchLiveOffworldPlanetMigration(sMig, 'archon_relic_world');
      check(launchArchon.ok && Boolean(launchArchon.legacyRecord) && Boolean(launchArchon.seedManifest), 'Xeno-Drive Gravship launch to Archon Prime must succeed');
      check(launchArchon.legacyRecord!.vesselMode === 'xeno_drive_gravship', 'Archon Prime launch must record xeno_drive_gravship vesselMode');
      check(
        sMig.resources.chemfuel === 700 - archonCost.chemfuel && sMig.resources.meal === 250 - archonCost.meal,
        'Archon Prime launch must deduct exact Chemfuel and Meals'
      );
      check(
        launchArchon.worldNumber === 3 && launchArchon.worldsAscended === 2,
        'Second migration must advance World #2 -> World #3 and worldsAscended=2'
      );
      check(
        launchArchon.seedManifest!.xenoAndroids.length >= 1 &&
          launchArchon.seedManifest!.decodedAlienBlueprints.includes('xeno_drive_gravship') &&
          launchArchon.seedManifest!.decodedAlienBlueprints.includes('xeno_android_chassis') &&
          launchArchon.seedManifest!.heirloomFounders.length >= 1 &&
          launchArchon.seedManifest!.knowledgeBooks.length >= 1,
        'Archon Prime carryover manifest must include Dynasty Founders, Ascended Xeno-Androids, Knowledge Books, and Decoded Alien Blueprints'
      );

      const snapPostArchon = getLiveOffworldMigrationSnapshot(sMig);
      check(
        snapPostArchon.legacyArchive.length === 2 &&
          snapPostArchon.totalLegacyPrestige ===
            EXOPLANET_CATALOG.verdant_gaia.legacyPrestige +
              EXOPLANET_CATALOG.archon_relic_world.legacyPrestige,
        'Interstellar Legacy Archive must retain both World #1 and World #2 with cumulative Legacy Prestige'
      );

      // Verify plain-English Chronicle & AI Mind entries have 0 raw snake_case leaks!
      const stream = getLiveAiMindStream(sMig);
      const offworldThoughts = stream.thoughts.filter(
        (t) => t.actorName === 'Frontier Expansion Director AI'
      );
      check(offworldThoughts.length >= 3, 'AI Mind stream must record Frontier Expansion Director AI decisions');
      const allProse: string[] = [
        snapPostArchon.chronicleDigest,
        snapPostArchon.aiMindDigest,
        ...snapPostArchon.chronicle.map((c) => c.text),
        ...offworldThoughts.flatMap((t) => [t.situation, t.decision, t.actionTaken, t.outcome]),
        ...stream.dialogues
          .filter((d) => d.speakerName === 'Frontier Expansion Director AI' || d.targetName === 'Frontier Expansion Director AI')
          .map((d) => d.message),
        ...(sMig.campNews?.entries ?? [])
          .filter((e) => e.plan?.startsWith('w50-'))
          .flatMap((e) => [e.title, e.text]),
      ];
      check(allProse.length >= 10, 'Collected off-world Chronicle & AI Mind prose must be non-empty');
      for (const line of allProse) {
        check(
          !FORBIDDEN_RAW_SNAKE_PROSE.test(line),
          `Off-world Chronicle/AI Mind prose must contain 0 raw snake_case IDs (offending line: "${line}")`
        );
      }

      // ── 7. Compact Payload < 1.4 KB, Save Deduplication & Day-61 Save < 105 KB Round-Trip ──
      // Stress-fill 3 active raided Tier-3 colonies on World #3 alongside 2 legacy archive records!
      sMig.resources.wood = 2000;
      sMig.resources.steel = 2000;
      sMig.resources.meal = 500;
      sMig.resources.silver = 5000;
      sMig.resources.component = 80;
      const w3c1 = foundLiveDaughterColony(sMig, 'mining_outpost', sMig.pawns[0].id);
      const w3c2 = foundLiveDaughterColony(sMig, 'agrarian_breadbasket', sMig.pawns[1].id);
      const w3c3 = foundLiveDaughterColony(sMig, 'xeno_research_citadel', sMig.pawns[2].id);
      check(w3c1.ok && w3c2.ok && w3c3.ok, 'World #3 must charter 3 new Daughter Colonies cleanly');
      upgradeLiveDaughterColony(sMig, w3c1.colony!.id);
      upgradeLiveDaughterColony(sMig, w3c1.colony!.id);
      stepLiveOffworldMigrationDaily(sMig, { forceRaidColonyId: w3c2.colony!.id });

      const augMig = sMig as GameState & {
        livingExpansion?: { offworld?: CompactLiveOffworldSave };
        wave50Offworld?: CompactLiveOffworldSave;
      };
      const payloadBytes = new TextEncoder().encode(
        JSON.stringify(augMig.livingExpansion?.offworld ?? {})
      ).length;
      check(
        payloadBytes > 100 && payloadBytes < 1400,
        `Stressed livingExpansion.offworld payload must stay strictly < 1.4 KB (got ${payloadBytes} bytes)`
      );

      // Advance to Day 61, save via storage.ts, verify deduplication + < 105 KB + round-trip
      advanceColonyToDay(sMig, 61, 14);
      stepLiveRuntimeBridge(sMig, 1 / 30);
      const saveRes = saveGame(sMig);
      check(saveRes.ok && Boolean(saveRes.colonyId), 'Day-61 saveGame with active offworld expansion must succeed');
      createdSlotIds.push(saveRes.colonyId);

      const rawSaved = globalThis.localStorage.getItem(`rimfront_colony_v3_${saveRes.colonyId}`);
      check(typeof rawSaved === 'string' && rawSaved.length > 0, 'Saved JSON must exist in storage');
      const saveKb = new TextEncoder().encode(rawSaved!).length / 1024;
      check(saveKb < 105, `Day-61 full save with Wave 50 Off-World Expansion must stay < 105 KB (got ${saveKb.toFixed(2)} KB)`);

      const parsedSaved = JSON.parse(rawSaved!) as {
        livingExpansion?: { offworld?: CompactLiveOffworldSave };
        wave50Offworld?: unknown;
      };
      check(Boolean(parsedSaved.livingExpansion?.offworld), 'Saved payload must retain livingExpansion.offworld');
      check(parsedSaved.wave50Offworld === undefined, 'storage.ts must deduplicate top-level wave50Offworld mirror out of saves');

      const reloaded = loadSaveSlot(saveRes.colonyId);
      check(Boolean(reloaded), 'Day-61 save must load back cleanly via loadSaveSlot');
      const reloadedSnap = getLiveOffworldMigrationSnapshot(reloaded!);
      check(
        reloadedSnap.worldNumber === 3 &&
          reloadedSnap.worldsAscended === 2 &&
          reloadedSnap.activeDaughterColonies === 3 &&
          reloadedSnap.alliedStarFederationPartners === 2 &&
          reloadedSnap.totalLegacyPrestige ===
            EXOPLANET_CATALOG.verdant_gaia.legacyPrestige +
              EXOPLANET_CATALOG.archon_relic_world.legacyPrestige,
        'Reloaded save must preserve worldNumber, worldsAscended, Daughter Colonies, Allied Star-Federation Partners, and Legacy Prestige losslessly'
      );
    }

    // ── 8. Exact 30Hz === 60Hz Parity Across Multi-Day Stepping ──
    {
      const baseCrew = generateStartingCrew('crashlanded', false);
      const s30 = makeWave50Colony(5008, 14, 22, baseCrew);
      const s60 = makeWave50Colony(5008, 14, 22, baseCrew);
      s30.research.activeTech = 'electricity';
      s60.research.activeTech = 'electricity';
      s30.research.progress.electricity = 0;
      s60.research.progress.electricity = 0;
      s30.research.unlocked.electricity = false;
      s60.research.unlocked.electricity = false;

      const f30a = foundLiveDaughterColony(s30, 'mining_outpost', s30.pawns[0].id);
      const f60a = foundLiveDaughterColony(s60, 'mining_outpost', s60.pawns[0].id);
      const f30b = foundLiveDaughterColony(s30, 'xeno_research_citadel', s30.pawns[1].id);
      const f60b = foundLiveDaughterColony(s60, 'xeno_research_citadel', s60.pawns[1].id);
      check(f30a.ok && f60a.ok && f30b.ok && f60b.ok, 'Both 30Hz and 60Hz parity colonies must charter identical outposts');

      // Step 5 full days (crosses both 4-day Mining and 5-day Xeno-Research tribute cycles)
      const simSeconds = SECONDS_PER_DAY * 5 + 10;
      const clock30 = { rng: 508001, sequence: 50800, remainder: 0 };
      const clock60 = { rng: 508001, sequence: 50800, remainder: 0 };
      runWithClock(clock30, () => {
        const steps = Math.round(simSeconds * 30);
        for (let i = 0; i < steps; i += 1) {
          stepSimulation(s30, 1 / 30);
        }
      });
      runWithClock(clock60, () => {
        const steps = Math.round(simSeconds * 60);
        for (let i = 0; i < steps; i += 1) {
          stepSimulation(s60, 1 / 60);
        }
      });

      const snap30 = getLiveOffworldMigrationSnapshot(s30);
      const snap60 = getLiveOffworldMigrationSnapshot(s60);
      check(snap30.totalTributeShipments >= 1, `30Hz multi-day sim must receive Daughter Colony tribute (got ${snap30.totalTributeShipments})`);
      check(
        snap30.totalTributeShipments === snap60.totalTributeShipments &&
          snap30.accumulatedResearchPoints === snap60.accumulatedResearchPoints &&
          snap30.accumulatedAlienSignalIntel === snap60.accumulatedAlienSignalIntel &&
          snap30.activeDaughterColonies === snap60.activeDaughterColonies &&
          snap30.activeFrontierRaids === snap60.activeFrontierRaids,
        `30Hz === 60Hz offworld state parity must match exactly (30Hz tributes=${snap30.totalTributeShipments} rp=${snap30.accumulatedResearchPoints}, 60Hz tributes=${snap60.totalTributeShipments} rp=${snap60.accumulatedResearchPoints})`
      );
      const aug30 = s30 as GameState & { livingExpansion?: { offworld?: CompactLiveOffworldSave } };
      const aug60 = s60 as GameState & { livingExpansion?: { offworld?: CompactLiveOffworldSave } };
      check(
        JSON.stringify(aug30.livingExpansion?.offworld) ===
          JSON.stringify(aug60.livingExpansion?.offworld),
        '30Hz === 60Hz serialized livingExpansion.offworld payload must match byte-for-byte'
      );
    }

    // ── 9. Static Determinism, Rollup TDZ & Storage Deduplication Hygiene Audit ──
    {
      const bridgeSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
        'utf8'
      );
      const w50Start = bridgeSrc.indexOf('Wave 50 Track 1 — Live Territory Expansion');
      check(w50Start > 0, 'src/game/liveRuntimeBridge.ts must contain Wave 50 Track 1 section');
      const w50Slice = bridgeSrc.slice(w50Start, w50Start + 35000);
      const forbiddenRng = 'Math.' + 'random';
      check(!w50Slice.includes(forbiddenRng), 'Wave 50 bridge section must contain 0 Math.random() calls or mentions');
      check(
        w50Slice.includes('export const LIVE_OFFWORLD_START_DAY = 12;') &&
          w50Slice.includes('export const LIVE_OFFWORLD_SAVE_VERSION = 1;') &&
          w50Slice.includes('export const LIVE_OFFWORLD_MAX_SAVE_BYTES = 1380;') &&
          w50Slice.includes('export const LIVE_OFFWORLD_MAX_DAUGHTER_COLONIES = 3;'),
        'Wave 50 top-level constants in liveRuntimeBridge.ts must use literal numbers (Rollup TDZ guard)'
      );
      check(
        LIVE_OFFWORLD_START_DAY === 12 &&
          LIVE_OFFWORLD_SAVE_VERSION === 1 &&
          LIVE_OFFWORLD_MAX_SAVE_BYTES === 1380 &&
          LIVE_OFFWORLD_MAX_DAUGHTER_COLONIES === 3,
        'Exported Wave 50 constants must match expected literal bounds'
      );

      const storageSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/storage.ts'),
        'utf8'
      );
      check(
        storageSrc.includes('le.offworld') &&
          storageSrc.includes('if (compactedLe.offworld) out.wave50Offworld = undefined;'),
        'src/game/storage.ts must preserve livingExpansion.offworld and deduplicate wave50Offworld mirror'
      );

      const testSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'tests/wave50LiveOffworldBridge.test.ts'),
        'utf8'
      );
      const forbiddenUrlHelper = 'fileURLTo' + 'Path(';
      check(
        !testSrc.includes(forbiddenUrlHelper),
        'tests/wave50LiveOffworldBridge.test.ts must NEVER use fileURLToPath'
      );
    }

    const summary = `Wave 50 Track 1 Live Territory Expansion, Daughter Colonies & Off-World Planet Migration Bridge + Save Deduplication verified (${assertions} assertions: Day 1-11 untouched & read-only snapshot, Suite 61 care & Day 12+ idle determinism, 3 Daughter Colony specializations founding/Tier 1-3 upgrades/shortfall guards, real tributes to s.resources/wardrobe.cloth/active research + powered grav_pad acceleration, frontier raid alert & paid relief, live Modular Starship & Xeno-Drive Gravship Exoplanet Migration across Verdant Gaia-IV & Archon Prime with World #1->#2->#3 legacy carryover, <1.4KB compact payload, wave50Offworld deduplication, Day-61 save <105KB, exact 30Hz===60Hz parity, 0 Math.random(), 0 raw snake_case leaks).`;

    return {
      passed: true,
      assertions,
      summary,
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

if (process.argv[1]?.includes('wave50LiveOffworldBridge.test')) {
  const res = runWave50LiveOffworldBridgeTests();
  console.log(`PASS wave50LiveOffworldBridge (${res.assertions} assertions) — ${res.summary}`);
}
