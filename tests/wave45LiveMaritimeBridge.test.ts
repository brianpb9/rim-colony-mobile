import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  LIVE_MARITIME_POLITICS_START_DAY,
  executeLiveMaritimeGalleonTrade,
  getLiveAiMindStream,
  getLiveMaritimePoliticsSnapshot,
  resolveLiveVikingSeaRaid,
  stepLiveRuntimeBridge,
  stepMaritimeTradePoliticsDaily,
  type CompactLiveMaritimePoliticsSave,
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

function makeWave45Colony(
  seed = 450101,
  day = 10,
  hour = 10,
  crewOverride?: ReturnType<typeof generateStartingCrew>
): GameState {
  const s = runWithClock({ rng: seed, sequence: 45000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave45Maritime-${seed}`,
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
      id: `w45-pawn-${idx}`,
      name: `Mariner ${idx}`,
      thoughts: [],
      memories: [],
      skills: { ...base.skills, shooting: 8, melee: 7, construction: 8 },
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
  }

  buildBoxRoom(s, cx - 7, cy - 5, 5, 4, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy - 4, 'bed');
  placeBuilt(s, cx - 5, cy - 4, 'bed');
  placeBuilt(s, cx - 4, cy - 4, 'bed');
  placeBuilt(s, cx - 6, cy - 3, 'bed');
  placeBuilt(s, cx - 4, cy - 3, 'bed');

  placeBuilt(s, cx + 4, cy - 2, 'turret');
  placeBuilt(s, cx + 5, cy - 2, 'turret');
  placeBuilt(s, cx - 10, cy - 1, 'solar_panel');
  placeBuilt(s, cx - 10, cy, 'geothermal_generator');
  placeBuilt(s, cx - 11, cy - 1, 'battery');
  s.batteryCharge = 240;

  s.resources.wood = 950;
  s.resources.stone = 500;
  s.resources.steel = 450;
  s.resources.component = 40;
  s.resources.meal = 80;
  s.resources.raw_food = 80;
  s.resources.medicine = 25;
  s.resources.silver = 1800;
  s.resources.chemfuel = 100;

  startHandsFree(s);
  setPolicy(s, { mode: 'delegate', radius: 24, reserve: 30, woodTarget: 120 });
  activateAutopilot(s);
  if (s.autonomy) s.autonomy.nextCheck = 1e9;
  markGridDirty(s);
  return s;
}

export function runWave45LiveMaritimeBridgeTests(): {
  assertions: number;
  detail: string;
} {
  let assertions = 0;
  const check = (cond: boolean, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 45 Live Maritime Bridge FAIL: ${msg}`);
    }
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  try {
    // ------------------------------------------------------------------------
    // 1. Strict Day 1-9 untouched & pure read-only getLiveMaritimePoliticsSnapshot
    // ------------------------------------------------------------------------
    check(
      LIVE_MARITIME_POLITICS_START_DAY === 10,
      `Unlock day must be 10 (got ${LIVE_MARITIME_POLITICS_START_DAY})`
    );

    for (const earlyDay of [1, 5, 9]) {
      const early = makeWave45Colony(450000 + earlyDay, earlyDay, 10);
      const keysBefore = Object.keys(early).sort().join(',');

      const snapBefore = getLiveMaritimePoliticsSnapshot(early);
      check(
        !snapBefore.initialized &&
          !snapBefore.unlocked &&
          snapBefore.saveBytes === 0 &&
          snapBefore.activeGalleon === null &&
          snapBefore.activeVikingRaid === null &&
          snapBefore.quotes.length === 0,
        `Day ${earlyDay} pure snapshot must report uninitialized/locked with 0 bytes`
      );
      check(
        Object.keys(early).sort().join(',') === keysBefore &&
          !(early as unknown as { livingExpansion?: { maritimePolitics?: unknown } })
            .livingExpansion?.maritimePolitics &&
          !(early as unknown as { wave45MaritimePolitics?: unknown }).wave45MaritimePolitics,
        `Day ${earlyDay} getLiveMaritimePoliticsSnapshot must not mutate GameState`
      );

      stepLiveRuntimeBridge(early, 1 / 30);
      const dailyEarly = stepMaritimeTradePoliticsDaily(early);
      const earlyTrade = executeLiveMaritimeGalleonTrade(early, {
        side: 'buy',
        commodity: 'timber',
        quantity: 5,
      });
      const earlyParley = resolveLiveVikingSeaRaid(early, { choice: 'pay_tribute' });
      const snapAfterEarly = getLiveMaritimePoliticsSnapshot(early);

      check(
        dailyEarly === null &&
          !earlyTrade.ok &&
          earlyTrade.reason === 'too_early' &&
          !earlyParley.ok &&
          earlyParley.reason === 'too_early' &&
          !(early as unknown as { livingExpansion?: { maritimePolitics?: unknown } })
            .livingExpansion?.maritimePolitics &&
          !(early as unknown as { wave45MaritimePolitics?: unknown }).wave45MaritimePolitics &&
          !snapAfterEarly.initialized &&
          snapAfterEarly.saveBytes === 0,
        `Day ${earlyDay} bridge & action helpers must leave maritimePolitics 100% untouched`
      );
      stopAutopilot(early);
    }

    // ------------------------------------------------------------------------
    // 2. Day 10+ lazy-init, rotating Merchant Galleon & zero-arbitrage buy/sell
    // ------------------------------------------------------------------------
    const col = makeWave45Colony(450010, 10, 10);
    stepLiveRuntimeBridge(col, 1 / 30);

    const le10 = (
      col as unknown as { livingExpansion?: { maritimePolitics?: CompactLiveMaritimePoliticsSave } }
    ).livingExpansion?.maritimePolitics;
    const mirror10 = (
      col as unknown as { wave45MaritimePolitics?: CompactLiveMaritimePoliticsSave }
    ).wave45MaritimePolitics;
    const snap10 = getLiveMaritimePoliticsSnapshot(col);

    check(
      Boolean(le10 && mirror10 && le10.v === 1 && le10.d === 10) &&
        snap10.initialized &&
        snap10.unlocked &&
        snap10.activeGalleon !== null &&
        snap10.quotes.length === 4 &&
        snap10.saveBytes > 0 &&
        snap10.saveBytes < 1228,
      `Day 10 must lazy-init with docked galleon, 4 quotes, and payload < 1.2 KB (bytes=${snap10.saveBytes})`
    );

    // Zero-arbitrage invariant across all 4 commodities
    check(
      snap10.quotes.every((q) => q.buyPrice > q.sellPrice && q.sellPrice >= 1),
      `All 4 commodity quotes must enforce strict zero-arbitrage buyPrice > sellPrice`
    );

    // Zero freebies on broke colony
    const broke = makeWave45Colony(450011, 10, 10);
    stepLiveRuntimeBridge(broke, 1 / 30);
    broke.resources.silver = 1;
    const brokeBuy = executeLiveMaritimeGalleonTrade(broke, {
      side: 'buy',
      commodity: 'steel',
      quantity: 5,
    });
    check(
      !brokeBuy.ok &&
        brokeBuy.reason === 'insufficient_colony_silver' &&
        broke.resources.silver === 1,
      `Broke colony must fail galleon purchase with 0 silver deduction (reason=${brokeBuy.reason}, silver=${broke.resources.silver})`
    );
    stopAutopilot(broke);

    // Buy Scholarly Books (updates colonyBooks & deducts real silver)
    const silverBeforeBuy = col.resources.silver;
    const buyBooks = executeLiveMaritimeGalleonTrade(col, {
      side: 'buy',
      commodity: 'books',
      quantity: 4,
    });
    const snapAfterBuy = getLiveMaritimePoliticsSnapshot(col);
    check(
      buyBooks.ok &&
        buyBooks.totalSilver > 0 &&
        col.resources.silver === silverBeforeBuy - buyBooks.totalSilver &&
        snapAfterBuy.colonyBooks === 4,
      `Buying 4 Scholarly Books must deduct real silver and track colonyBooks=4 (got ${snapAfterBuy.colonyBooks})`
    );

    // ------------------------------------------------------------------------
    // 3. Norland Domestic Market Saturation & Speculation Alerts
    // ------------------------------------------------------------------------
    // Sell bulk timber to push market-cap multiplier down and raise speculation alert
    const woodBeforeSell = col.resources.wood;
    const silverBeforeSell = col.resources.silver;
    const sell1 = executeLiveMaritimeGalleonTrade(col, {
      side: 'sell',
      commodity: 'timber',
      quantity: 120,
    });
    const snapAfterSell = getLiveMaritimePoliticsSnapshot(col);
    const timberQuoteAfter = snapAfterSell.quotes.find((q) => q.commodity === 'timber')!;
    check(
      sell1.ok &&
        col.resources.wood === woodBeforeSell - 120 &&
        col.resources.silver === silverBeforeSell + sell1.totalSilver &&
        sell1.multiplierAfter < sell1.multiplierBefore &&
        sell1.speculationAlertRaised &&
        timberQuoteAfter.marketCapMultiplier <= 0.85 &&
        snapAfterSell.speculationAlerts.length >= 1,
      `Heavy timber dumping must lower Norland market-cap multiplier and raise speculation alert (mult=${sell1.multiplierAfter})`
    );

    // ------------------------------------------------------------------------
    // 4. Regional Climate Shocks & Merchant Galleon Rotation
    // ------------------------------------------------------------------------
    const firstGalleonId = snap10.activeGalleon!.id;
    const steelBuyBeforeShock = snapAfterSell.quotes.find((q) => q.commodity === 'steel')!.buyPrice;
    col.day = 11;
    col.gameTime += SECONDS_PER_DAY;
    const shockRes = stepMaritimeTradePoliticsDaily(col, { forceShockId: 'iron_shortage' });
    const snapShock = getLiveMaritimePoliticsSnapshot(col);
    const steelBuyDuringShock = snapShock.quotes.find((q) => q.commodity === 'steel')!.buyPrice;
    const timberAfterRecovery = snapShock.quotes.find((q) => q.commodity === 'timber')!
      .marketCapMultiplier;
    check(
      Boolean(shockRes && shockRes.shockChanged) &&
        snapShock.activeShock.id === 'iron_shortage' &&
        steelBuyDuringShock > steelBuyBeforeShock &&
        timberAfterRecovery > timberQuoteAfter.marketCapMultiplier,
      `Iron Shortage shock must raise steel price (${steelBuyBeforeShock}->${steelBuyDuringShock}) while daily recovery lifts timber saturation`
    );

    // Advance days 12 -> 18 to observe Merchant Galleon rotation & Viking Longship arrival
    let sawDifferentGalleon = false;
    let sawVikingRaid = false;
    for (let d = 12; d <= 18; d++) {
      col.day = d;
      col.gameTime += SECONDS_PER_DAY;
      stepLiveRuntimeBridge(col, 1 / 30);
      const sn = getLiveMaritimePoliticsSnapshot(col);
      if (sn.activeGalleon && sn.activeGalleon.id !== firstGalleonId) {
        sawDifferentGalleon = true;
      }
      if (sn.activeVikingRaid && !sawVikingRaid) {
        sawVikingRaid = true;
        // Resolve first Viking raid via paid Tribute Parley!
        const raid = sn.activeVikingRaid;
        // Ensure colony has enough tribute commodity (if books, top up via realistic silver purchase or check)
        if (raid.tributeCommodity === 'books' && sn.colonyBooks < raid.tributeCommodityQty) {
          // If galleon is docked, buy needed books; otherwise test defend_clash here and parley next
          const need = raid.tributeCommodityQty - sn.colonyBooks;
          if (sn.activeGalleon && sn.activeGalleon.stock.books >= need) {
            executeLiveMaritimeGalleonTrade(col, {
              side: 'buy',
              commodity: 'books',
              quantity: need,
            });
          }
        }
        const silverBeforeParley = col.resources.silver;
        const parley = resolveLiveVikingSeaRaid(col, { choice: 'pay_tribute' });
        if (parley.ok) {
          const snAfterParley = getLiveMaritimePoliticsSnapshot(col);
          check(
            parley.outcome === 'tribute_paid' &&
              col.resources.silver === silverBeforeParley - raid.tributeSilver &&
              snAfterParley.activeVikingRaid === null &&
              snAfterParley.raidsParleyed === 1,
            `Paid Viking Tribute Parley must deduct exact silver (${raid.tributeSilver}) and clear active raid`
          );
        } else {
          // Fallback if raid demanded more books than colony held while no galleon docked: resolve via clash
          const clash = resolveLiveVikingSeaRaid(col, {
            choice: 'defend_clash',
            colonyDefensePower: 320,
            coastalTurretBonus: 80,
          });
          check(
            clash.ok && clash.outcome === 'raiders_repelled',
            'Fallback clash must repel raiders when tribute commodity is unavailable'
          );
        }
      }
    }
    check(
      sawDifferentGalleon && sawVikingRaid,
      `Days 12-18 must rotate to a new Merchant Galleon (${sawDifferentGalleon}) and spawn a Viking Longship raid (${sawVikingRaid})`
    );

    // ------------------------------------------------------------------------
    // 5. Dedicated Viking Paid Tribute Parley & Zero-Nerf Defense Clash Tests
    // ------------------------------------------------------------------------
    // 5a. Strong defense clash -> raiders repelled (zero enemy nerfs)
    const clashWinCol = makeWave45Colony(450201, 10, 10);
    stepLiveRuntimeBridge(clashWinCol, 1 / 30);
    clashWinCol.day = 15;
    clashWinCol.gameTime += 5 * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(clashWinCol, 1 / 30);
    const winRaidSnap = getLiveMaritimePoliticsSnapshot(clashWinCol);
    check(
      winRaidSnap.activeVikingRaid !== null,
      'Day 15 colony must have an active Viking Longship sea-raider threat'
    );
    const baseForceWin = winRaidSnap.activeVikingRaid!.raiderForce;
    const silverBeforeWin = clashWinCol.resources.silver;
    const steelBeforeWin = clashWinCol.resources.steel;
    const clashWin = resolveLiveVikingSeaRaid(clashWinCol, {
      choice: 'defend_clash',
      colonyDefensePower: 340,
      coastalTurretBonus: 80,
    });
    const afterWinSnap = getLiveMaritimePoliticsSnapshot(clashWinCol);
    check(
      clashWin.ok &&
        clashWin.outcome === 'raiders_repelled' &&
        clashWin.effectiveRaiderForce >= baseForceWin &&
        clashWinCol.resources.silver > silverBeforeWin &&
        clashWinCol.resources.steel > steelBeforeWin &&
        afterWinSnap.raidsRepelled === 1 &&
        afterWinSnap.activeVikingRaid === null,
      `Full-strength defense clash victory must preserve un-nerfed raider force (${clashWin.effectiveRaiderForce}>=${baseForceWin}) and award salvage`
    );
    stopAutopilot(clashWinCol);

    // 5b. Weak defense clash -> coast breached (proving zero enemy nerfs)
    const clashLoseCol = makeWave45Colony(450202, 10, 10);
    stepLiveRuntimeBridge(clashLoseCol, 1 / 30);
    clashLoseCol.day = 15;
    clashLoseCol.gameTime += 5 * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(clashLoseCol, 1 / 30);
    const loseRaidSnap = getLiveMaritimePoliticsSnapshot(clashLoseCol);
    check(loseRaidSnap.activeVikingRaid !== null, 'Day 15 weak colony must have active Viking raid');
    const baseForceLose = loseRaidSnap.activeVikingRaid!.raiderForce;
    const silverBeforeLose = clashLoseCol.resources.silver;
    const clashLose = resolveLiveVikingSeaRaid(clashLoseCol, {
      choice: 'defend_clash',
      colonyDefensePower: 12,
      coastalTurretBonus: 0,
    });
    const afterLoseSnap = getLiveMaritimePoliticsSnapshot(clashLoseCol);
    check(
      clashLose.ok &&
        clashLose.outcome === 'coast_breached' &&
        clashLose.effectiveRaiderForce >= baseForceLose &&
        clashLoseCol.resources.silver < silverBeforeLose &&
        afterLoseSnap.raidsLost === 1,
      `Undefended coast must suffer real Viking breach & plunder (zero enemy nerfs)`
    );
    stopAutopilot(clashLoseCol);

    // 5c. Paid Tribute Parley (guaranteed deterministic check)
    const parleyCol = makeWave45Colony(450203, 10, 10);
    parleyCol.resources.silver = 3000;
    parleyCol.resources.wood = 1000;
    parleyCol.resources.steel = 600;
    parleyCol.resources.component = 80;
    stepLiveRuntimeBridge(parleyCol, 1 / 30);
    // Buy 15 books while initial galleon is docked so any tributeCommodity can be paid
    executeLiveMaritimeGalleonTrade(parleyCol, {
      side: 'buy',
      commodity: 'books',
      quantity: 15,
    });
    parleyCol.day = 15;
    parleyCol.gameTime += 5 * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(parleyCol, 1 / 30);
    const parleyRaid = getLiveMaritimePoliticsSnapshot(parleyCol).activeVikingRaid;
    check(parleyRaid !== null, 'Day 15 parley colony must have an active Viking raid');
    const silverPreParley = parleyCol.resources.silver;
    const parleyRes = resolveLiveVikingSeaRaid(parleyCol, { choice: 'pay_tribute' });
    check(
      parleyRes.ok &&
        parleyRes.outcome === 'tribute_paid' &&
        parleyCol.resources.silver === silverPreParley - parleyRaid!.tributeSilver &&
        getLiveMaritimePoliticsSnapshot(parleyCol).raidsParleyed === 1,
      `Viking Tribute Parley must succeed with exact real cost deduction`
    );
    stopAutopilot(parleyCol);

    // ------------------------------------------------------------------------
    // 6. Plain-English Chronicle & AI Mind Stream Audit (0 raw snake_case IDs)
    // ------------------------------------------------------------------------
    const mindStream = getLiveAiMindStream(col);
    const maritimeThoughts = mindStream.thoughts.filter(
      (t) => t.actorId === 'maritime_harbor_master'
    );
    const maritimeNews = (col.campNews?.entries ?? []).filter(
      (e) =>
        e.title.includes('Merchant Galleon') ||
        e.title.includes('Norland Market') ||
        e.title.includes('Maritime') ||
        e.title.includes('Viking') ||
        e.title.includes('Coastal') ||
        e.title.includes('Federation Diplomacy')
    );
    const finalColSnap = getLiveMaritimePoliticsSnapshot(col);

    check(
      maritimeThoughts.length >= 3 &&
        maritimeNews.length >= 3 &&
        maritimeNews.every((e) => !e.title.includes('_') && !e.text.includes('_')) &&
        maritimeThoughts.every(
          (t) =>
            !t.situation.includes('_') &&
            !t.decision.includes('_') &&
            !t.actionTaken.includes('_') &&
            !t.outcome.includes('_')
        ) &&
        !finalColSnap.chronicleDigest.includes('_') &&
        !finalColSnap.aiMindDigest.includes('_'),
      `All Maritime Chronicle & AI Mind entries must be 100% plain English with 0 raw snake_case IDs (thoughts=${maritimeThoughts.length}, news=${maritimeNews.length})`
    );
    stopAutopilot(col);

    // ------------------------------------------------------------------------
    // 7. Compact payload < 1.2 KB, Day-61 save < 116 KB, dedup & lossless reload
    // ------------------------------------------------------------------------
    const day61 = makeWave45Colony(450061, 61, 10);
    stepLiveRuntimeBridge(day61, 1 / 30);
    // Dump timber to populate speculation alerts, trigger climate shock & Viking raid
    executeLiveMaritimeGalleonTrade(day61, { side: 'sell', commodity: 'timber', quantity: 120 });
    day61.day = 66;
    day61.gameTime += 5 * SECONDS_PER_DAY;
    stepMaritimeTradePoliticsDaily(day61, { forceShockId: 'sea_fog_blockade' });

    const d61SnapBefore = getLiveMaritimePoliticsSnapshot(day61);
    check(
      d61SnapBefore.initialized &&
        d61SnapBefore.saveBytes > 0 &&
        d61SnapBefore.saveBytes < 1228,
      `Day-61 maritimePolitics compact payload must stay strictly < 1.2 KB (got ${d61SnapBefore.saveBytes}B)`
    );

    const saveRes = saveGame(day61);
    check(saveRes.ok, `Day-61 saveGame must succeed (${saveRes.error ?? ''})`);
    createdSlotIds.push(day61.colonyId);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      saveKb > 1 && saveKb < 116,
      `Full Day-61 Autopilot save with Live Maritime Politics must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    // Verify top-level wave45MaritimePolitics mirror is deduplicated in saved storage
    const rawSavedJson = globalThis.localStorage.getItem(`rimfront_colony_v3_${day61.colonyId}`) ?? '';
    check(
      rawSavedJson.includes('"maritimePolitics"') && !rawSavedJson.includes('"wave45MaritimePolitics"'),
      'storage.ts must preserve livingExpansion.maritimePolitics and deduplicate top-level wave45MaritimePolitics'
    );

    const loaded = loadSaveSlot(day61.colonyId);
    check(loaded !== null, 'Day-61 save with Live Maritime Politics must load cleanly');
    const reloadedSnap = getLiveMaritimePoliticsSnapshot(loaded!);
    check(
      reloadedSnap.initialized &&
        reloadedSnap.lastEvaluatedDay === d61SnapBefore.lastEvaluatedDay &&
        reloadedSnap.activeShock.id === d61SnapBefore.activeShock.id &&
        reloadedSnap.raidsRepelled === d61SnapBefore.raidsRepelled &&
        reloadedSnap.raidsParleyed === d61SnapBefore.raidsParleyed &&
        reloadedSnap.raidsLost === d61SnapBefore.raidsLost &&
        reloadedSnap.speculationAlerts.length === d61SnapBefore.speculationAlerts.length &&
        (reloadedSnap.activeVikingRaid?.raidId ?? null) ===
          (d61SnapBefore.activeVikingRaid?.raidId ?? null),
      'Save/load round-trip must losslessly preserve Live Maritime Politics state'
    );
    stopAutopilot(day61);

    // ------------------------------------------------------------------------
    // 8. 30Hz === 60Hz deterministic parity
    // ------------------------------------------------------------------------
    const crewTemplate = generateStartingCrew('crashlanded', false);
    const runParity = (hz: 30 | 60) => {
      const simCol = makeWave45Colony(450777, 10, 10, crewTemplate);
      const dt = 1 / hz;
      const totalTicks = 20 * hz; // 20 full seconds on Day 10
      for (let i = 0; i < totalTicks; i++) {
        stepSimulation(simCol, dt);
      }
      // Advance cleanly into Day 11 and step another 5 seconds
      simCol.day = 11;
      simCol.gameTime += SECONDS_PER_DAY;
      for (let i = 0; i < 5 * hz; i++) {
        stepSimulation(simCol, dt);
      }
      const snap = getLiveMaritimePoliticsSnapshot(simCol);
      const raw = (
        simCol as unknown as {
          livingExpansion?: { maritimePolitics?: CompactLiveMaritimePoliticsSave };
        }
      ).livingExpansion?.maritimePolitics;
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
        r30.snap.lastEvaluatedDay >= 11 &&
        r30.snap.lastEvaluatedDay === r60.snap.lastEvaluatedDay &&
        r30.wire === r60.wire &&
        JSON.stringify(r30.snap) === JSON.stringify(r60.snap),
      `30Hz === 60Hz Live Maritime Politics parity must match bit-for-bit (wireEq=${r30.wire === r60.wire}, day30=${r30.snap.lastEvaluatedDay}, day60=${r60.snap.lastEvaluatedDay})`
    );

    // ------------------------------------------------------------------------
    // 9. Static 0 Math.random() audit on Wave 45 bridge
    // ------------------------------------------------------------------------
    const bridgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
      'utf8'
    );
    const w45Idx = bridgeSrc.indexOf(
      'Wave 45 Track 2 — Live Maritime Galleons, Viking Sea-Raiders & Norland'
    );
    const pubIdx = bridgeSrc.indexOf('// Public Entry Points', w45Idx);
    const w45Slice = w45Idx >= 0 && pubIdx > w45Idx ? bridgeSrc.slice(w45Idx, pubIdx) : '';

    check(
      w45Slice.length > 500 && !w45Slice.includes('Math.random('),
      'Wave 45 live maritime bridge must contain 0 Math.random() calls'
    );

    return {
      assertions,
      detail: `Wave 45 Live Maritime Galleons, Viking Sea-Raiders & Norland Market Shocks bridge verified (Day 1-9 untouched, Day 10+ rotating galleons & zero-arbitrage trade, Norland saturation & speculation alerts, climate shocks, Viking parley & zero-nerf clash, payload=${d61SnapBefore.saveBytes}B < 1.2KB, Day-61 save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random()).`,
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

if (process.argv[1]?.includes('wave45LiveMaritimeBridge.test')) {
  const res = runWave45LiveMaritimeBridgeTests();
  console.log(`PASS wave45LiveMaritimeBridge (${res.assertions} assertions) — ${res.detail}`);
}
