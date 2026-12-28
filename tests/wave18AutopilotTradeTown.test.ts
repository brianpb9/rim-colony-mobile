import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import {
  benchSeconds,
  startWeaponOrder,
  stepWeaponOrder,
  weaponQueue,
} from '../src/game/ai/weaponOrders';
import { workshop } from '../src/game/ai/workshop';
import { ensureAutoSupplyQuotas, setQuotaTarget } from '../src/game/autoIndustry';
import { markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES, WEAPONS } from '../src/game/constants';
import {
  getLiveColonyRuntimeSnapshot,
  stepAutopilotGuildContracts,
  stepLiveRuntimeBridge,
} from '../src/game/liveRuntimeBridge';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Structure } from '../src/game/types';
import {
  generateArtisanContract,
  getOpenArtisanContracts,
  stepLivingWorldDay,
  stepRegionalMarketCycle,
} from '../src/game/world/livingWorld';

function makeTradeTownFixture(seed = 183001): GameState {
  const s = runWithClock({ rng: seed, sequence: 18000, remainder: 0 }, () =>
    createInitialGameState(
      'Copperford',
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
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  Object.assign(s, {
    day: 4,
    hour: 10,
    season: 'spring',
    gameTime: 480,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e7,
    weather: { type: 'clear', endsAt: 1e7 },
    weaponStash: {},
    artisanContracts: [],
  });
  Object.assign(s.resources, {
    wood: 85,
    steel: 60,
    stone: 40,
    raw_food: 20,
    meal: 30,
    medicine: 8,
    silver: 100,
  });

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        naturalHp: 0,
        cropGrowth: 0,
        crop: undefined,
        cropPlan: undefined,
        zone: 'none',
        zonePolicy: undefined,
        designation: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
        filth: 0,
      });
    }
  }

  const { x, y } = s.landing!;
  const place = (dx: number, dy: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
  };

  place(0, 0, 'campfire');
  place(2, 0, 'table');
  place(3, 0, 'forge');
  const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
  for (const c of dorm.cells) {
    place(c.dx - 2, c.dy - 6, c.structure as Structure['type']);
  }
  s.tiles[y + 2][x - 1].zone = 'stockpile';
  s.tiles[y + 2][x].zone = 'stockpile';

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      x: x + i + 0.5,
      y: y + 1.5,
      hp: 100,
      maxHp: 100,
      dead: false,
      downed: false,
      drafted: false,
      bleeding: 0,
      food: 92,
      rest: 92,
      joy: 88,
      mood: 84,
      mentalBreakUntil: 0,
      carrying: null,
      path: [],
      job: { type: 'idle' as const, label: 'Idle' },
      weapon: 'rifle' as const,
      hasArmor: true,
      gearLocked: false,
      storedWeapon: undefined,
      schedule: 'standard' as const,
      age: 26,
      isYouth: false,
    });
    p.roles = {
      builder: true,
      miner: false,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    };
    p.priorities = {
      builder: i === 0 ? 1 : 2,
      miner: 0,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 2,
    };
    p.skills.construction = i === 0 ? 9 : 6;
    p.skills.shooting = 7;
  }

  s.research.activeTech = null;
  markGridDirty(s);
  return s;
}

export function runWave18AutopilotTradeTownTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave18AutopilotTradeTown · ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Daily rollover sync NEVER double-steps stepLivingWorldDay, and cleanly
  //    initializes regional market / artisan contracts if not yet stepped
  // =========================================================================
  {
    const s = makeTradeTownFixture(183001);
    s.day = 3;
    s.regionalMarket = undefined;
    s.artisanContracts = undefined;
    stepLivingWorldDay(s, () => {});
    const cycleAfterLivingWorld = s.regionalMarket?.cycleIndex;
    const contractsAfterLivingWorld = s.artisanContracts?.length ?? 0;
    const worldNewsAfterLivingWorld = s.worldNews?.length ?? 0;

    check(
      Boolean(s.regionalMarket && cycleAfterLivingWorld === 1),
      'stepLivingWorldDay initializes regionalMarket cycle 1'
    );
    check(
      contractsAfterLivingWorld === 1,
      `stepLivingWorldDay posts initial Day 3 artisan contract (got ${contractsAfterLivingWorld})`
    );

    stepLiveRuntimeBridge(s);
    check(
      s.regionalMarket?.cycleIndex === cycleAfterLivingWorld &&
        (s.artisanContracts?.length ?? 0) === contractsAfterLivingWorld &&
        (s.worldNews?.length ?? 0) === worldNewsAfterLivingWorld,
      'stepLiveRuntimeBridge must NEVER double-step regionalMarket or artisanContracts after stepLivingWorldDay'
    );

    // Direct bridge daily rollover without prior stepLivingWorldDay initializes both cleanly
    const direct = makeTradeTownFixture(183002);
    direct.day = 4;
    direct.regionalMarket = undefined;
    direct.artisanContracts = undefined;
    stepLiveRuntimeBridge(direct);
    check(
      Boolean(direct.regionalMarket?.eventId) &&
        Array.isArray(direct.artisanContracts) &&
        direct.artisanContracts.length === 1,
      'Direct stepLiveRuntimeBridge daily rollover initializes regionalMarket and Day 4 artisan contract cleanly'
    );
  }

  // =========================================================================
  // 2. Autopilot fulfills surplus Artisan Guild contracts on Day 4+ (max 1/day,
  //    real atomic deduction, Silver + Trust + campNews) and refuses before Day 4
  //    or outside hands-free Autopilot
  // =========================================================================
  {
    const s = makeTradeTownFixture(183003);
    s.day = 3;
    activateAutopilot(s);
    const mealContract = generateArtisanContract(s, {
      factionId: 'outlander_union',
      itemKey: 'meal',
      force: true,
    })!;
    const woodContract = generateArtisanContract(s, {
      factionId: 'starfarer_guild',
      itemKey: 'wood',
      force: true,
    })!;
    check(Boolean(mealContract && woodContract), 'Generated meal & wood guild contracts');

    // Day 3 must refuse
    const earlyRes = stepAutopilotGuildContracts(s);
    check(
      !earlyRes.fulfilled && earlyRes.reason === 'too_early' && s.resources.meal === 30,
      `Day 3 must refuse auto-fulfillment (got ${earlyRes.reason})`
    );

    // Day 4 without hands-free Autopilot must refuse
    s.day = 4;
    stopAutopilot(s);
    const manualRes = stepAutopilotGuildContracts(s);
    check(
      !manualRes.fulfilled && manualRes.reason === 'not_hands_free' && s.resources.meal === 30,
      `Manual mode must refuse auto-fulfillment (got ${manualRes.reason})`
    );

    // Enable hands-free Autopilot on Day 4 -> daily bridge rollover fulfills AT MOST 1 contract!
    activateAutopilot(s);
    const silverBefore = s.resources.silver;
    const outlanderBefore = s.factions!.find((f) => f.id === 'outlander_union')!.goodwill;
    const mealsBefore = s.resources.meal;
    const woodBefore = s.resources.wood;

    stepLiveRuntimeBridge(s);

    const openAfterDay4 = getOpenArtisanContracts(s);
    check(
      openAfterDay4.length === 1,
      `Max 1 contract auto-fulfilled on Day 4 (remaining open=${openAfterDay4.length})`
    );
    check(
      mealContract.status === 'completed' && woodContract.status === 'open',
      'Higher-payout open meal contract fulfilled atomically while second contract remains open'
    );
    check(
      s.resources.meal === mealsBefore - mealContract.quantityRequired &&
        s.resources.wood === woodBefore &&
        s.resources.silver === silverBefore + mealContract.silverPayout,
      `Exact atomic inventory deduction & Silver payout (meal=${s.resources.meal}, silver=${s.resources.silver})`
    );
    const outlanderAfter = s.factions!.find((f) => f.id === 'outlander_union')!.goodwill;
    check(
      outlanderAfter === outlanderBefore + mealContract.trustGain,
      `Exact faction trust gain (before=${outlanderBefore}, after=${outlanderAfter})`
    );
    check(
      Boolean(
        s.campNews?.entries.some(
          (e) => e.category === 'market' && e.title === 'Guild Contract Fulfilled'
        )
      ),
      'Fulfillment posts crisp English Guild Contract Fulfilled campNews entry'
    );

    // Second direct call on the same Day 4 must refuse (max 1/day)
    const dupDayRes = stepAutopilotGuildContracts(s);
    check(
      !dupDayRes.fulfilled &&
        dupDayRes.reason === 'already_fulfilled_today' &&
        woodContract.status === 'open',
      `Same-day second call must refuse (got ${dupDayRes.reason})`
    );

    // Rolling over to Day 5 cleanly fulfills the remaining wood contract!
    s.day = 5;
    s.gameTime += 120;
    const silverBeforeD5 = s.resources.silver;
    stepLiveRuntimeBridge(s);
    check(
      woodContract.status === 'completed' &&
        s.resources.wood === woodBefore - woodContract.quantityRequired &&
        s.resources.silver === silverBeforeD5 + woodContract.silverPayout,
      'Day 5 rollover fulfills second surplus contract atomically'
    );

    // Save payload remains strictly < 120 KB
    const saveRes = saveGame(s);
    check(
      saveRes.ok && (saveRes.bytes ?? 0) < 120 * 1024,
      `Save payload stays strictly < 120 KB (got ${((saveRes.bytes ?? 0) / 1024).toFixed(1)} KB)`
    );
    if (s.colonyId) deleteSaveSlot(s.colonyId);
  }

  // =========================================================================
  // 3. Emergency & Post-Delivery Survival Buffer Refusals
  // =========================================================================
  {
    const emergencies = ['raid', 'fire', 'downed', 'bleeding', 'starving'] as const;
    for (const kind of emergencies) {
      const s = makeTradeTownFixture(183010);
      activateAutopilot(s);
      const c = generateArtisanContract(s, {
        factionId: 'outlander_union',
        itemKey: 'wood',
        force: true,
      })!;
      if (kind === 'raid') {
        const raider = createColonist(s.landing!.x + 6, s.landing!.y + 6, 4, 'pistol', new Set());
        raider.id = 'raider_block';
        raider.faction = 'raider';
        raider.dead = false;
        raider.downed = false;
        raider.fleeing = false;
        s.pawns.push(raider);
      } else if (kind === 'fire') {
        s.tiles[s.landing!.y + 3][s.landing!.x + 3].fire = 2.0;
        markGridDirty(s);
      } else if (kind === 'downed') {
        s.pawns[0].downed = true;
      } else if (kind === 'bleeding') {
        s.pawns[1].bleeding = 0.25;
      } else if (kind === 'starving') {
        s.pawns[2].food = 12;
      }

      const woodBefore = s.resources.wood;
      const silverBefore = s.resources.silver;
      const res = stepAutopilotGuildContracts(s);
      check(
        !res.fulfilled &&
          res.reason === 'emergency' &&
          c.status === 'open' &&
          s.resources.wood === woodBefore &&
          s.resources.silver === silverBefore,
        `Emergency "${kind}" must block auto-fulfillment with zero inventory mutation (got ${res.reason})`
      );
    }

    // Exact post-delivery survival buffer thresholds (pop = 3 -> meal floor = 3*4 + 4 = 16)
    const bufferCases: Array<{
      itemKey: 'meal' | 'wood' | 'steel' | 'medicine';
      unsafeVal: number;
      safeVal: number;
    }> = [
      { itemKey: 'meal', unsafeVal: 21, safeVal: 22 }, // 21-6=15 < 16 vs 22-6=16 >= 16
      { itemKey: 'wood', unsafeVal: 56, safeVal: 57 }, // 56-12=44 < 45 vs 57-12=45 >= 45
      { itemKey: 'steel', unsafeVal: 32, safeVal: 33 }, // 32-8=24 < 25 vs 33-8=25 >= 25
      { itemKey: 'medicine', unsafeVal: 5, safeVal: 6 }, // 5-3=2 < 3 vs 6-3=3 >= 3
    ];

    for (const tc of bufferCases) {
      const s = makeTradeTownFixture(183020);
      activateAutopilot(s);
      const c = generateArtisanContract(s, {
        factionId: 'outlander_union',
        itemKey: tc.itemKey,
        force: true,
      })!;
      s.resources[tc.itemKey] = tc.unsafeVal;

      const failRes = stepAutopilotGuildContracts(s);
      check(
        !failRes.fulfilled &&
          failRes.reason === 'no_eligible_contract' &&
          c.status === 'open' &&
          s.resources[tc.itemKey] === tc.unsafeVal,
        `${tc.itemKey}=${tc.unsafeVal} must refuse to protect post-delivery survival buffer`
      );

      s.resources[tc.itemKey] = tc.safeVal;
      const okRes = stepAutopilotGuildContracts(s);
      check(
        okRes.fulfilled &&
          c.status === 'completed' &&
          s.resources[tc.itemKey] === tc.safeVal - c.quantityRequired,
        `${tc.itemKey}=${tc.safeVal} meets exact post-delivery survival buffer and fulfills cleanly`
      );
    }
  }

  // =========================================================================
  // 4. Read-only snapshot surfaces Regional Market & Guild Contract Ready
  //    inside recentCivicHighlights (<= 6, pure read-only, zero mutation)
  // =========================================================================
  {
    const s = makeTradeTownFixture(183030);
    stepRegionalMarketCycle(s, { eventId: 'iron_frontier_shortage' });
    const c = generateArtisanContract(s, {
      factionId: 'starfarer_guild',
      itemKey: 'wood',
      force: true,
    })!;
    check(Boolean(c), 'Created ready wood contract for snapshot check');

    const beforeJson = JSON.stringify({
      regionalMarket: s.regionalMarket,
      artisanContracts: s.artisanContracts,
      resources: s.resources,
    });
    const snap = getLiveColonyRuntimeSnapshot(s);
    const afterJson = JSON.stringify({
      regionalMarket: s.regionalMarket,
      artisanContracts: s.artisanContracts,
      resources: s.resources,
    });

    check(beforeJson === afterJson, 'getLiveColonyRuntimeSnapshot must remain 100% pure read-only');
    check(
      snap.recentCivicHighlights.length <= 6 &&
        snap.recentCivicHighlights.some((h) => h.startsWith('Guild Contract Ready:')) &&
        snap.recentCivicHighlights.some((h) => h.startsWith('Regional Market:')),
      `Snapshot surfaces Guild Contract Ready & Regional Market highlights <= 6 (got ${JSON.stringify(snap.recentCivicHighlights)})`
    );
  }

  // =========================================================================
  // 5. autoIndustry.ts queues real paid bench work for open bow/tools guild
  //    contracts ONLY when survival, armory, power shield & surplus are safe
  // =========================================================================
  {
    // 5a. Open BOW contract: refuses under unsafe baseline, queues 1 real paid bow when secure
    const s = makeTradeTownFixture(183040);
    activateAutopilot(s);
    s.autonomy!.nextCheck = 1e7;
    s.resources.wood = 70;
    s.resources.steel = 45;
    s.productionQueue = { serial: 1, flour: 10, picks: 0, tools: 20, orders: [] };
    generateArtisanContract(s, {
      factionId: 'outlander_union',
      itemKey: 'bow',
      force: true,
    });

    // Unarmed adult defender blocks guild bow crafting
    s.pawns[1].weapon = 'fists';
    const unarmedRes = ensureAutoSupplyQuotas(s);
    check(
      !unarmedRes.queued.includes('guild_contract:bow') &&
        !weaponQueue(s).some((o) => o.weapon === 'bow'),
      'Unarmed defender must block guild contract bow queueing'
    );
    s.pawns[1].weapon = 'rifle';
    s.weaponOrders = undefined;

    // Power shield active (electricity unlocked without solar/battery) with low steel blocks guild craft
    s.research.unlocked.electricity = true;
    s.resources.steel = 50; // < 30 + 55 = 85 power shield floor
    const shieldRes = ensureAutoSupplyQuotas(s);
    check(
      !shieldRes.queued.includes('guild_contract:bow') && weaponQueue(s).length === 0,
      'Unmet power shield steel floor must block guild contract crafting'
    );
    s.research.unlocked.electricity = false;

    // Low wood (< 55) or low steel (< 30) blocks guild craft
    s.resources.wood = 50;
    s.resources.steel = 45;
    check(
      !ensureAutoSupplyQuotas(s).queued.includes('guild_contract:bow') && weaponQueue(s).length === 0,
      'Wood < 55 must block guild contract bow queueing'
    );
    s.resources.wood = 70;
    s.resources.steel = 25;
    check(
      !ensureAutoSupplyQuotas(s).queued.includes('guild_contract:bow') && weaponQueue(s).length === 0,
      'Steel < 30 must block guild contract bow queueing'
    );

    // Secure baseline + wood >= 55 + steel >= 30 -> queues 1 real paid bow order (zero freebies!)
    s.resources.wood = 70;
    s.resources.steel = 45;
    const bowRes = ensureAutoSupplyQuotas(s);
    const wq = weaponQueue(s);
    check(
      bowRes.queued.includes('guild_contract:bow') &&
        wq.length === 1 &&
        wq[0].weapon === 'bow' &&
        wq[0].autoQuota === true &&
        (s.weaponStash?.bow ?? 0) === 0,
      `Secure colony queues 1 real paid bow bench order with zero free stash credit (queued=${bowRes.queued.join(',')})`
    );

    // Complete real bench work -> exact wood cost deducted, real bow produced!
    const bowOrder = wq[0];
    const woodBeforeCraft = s.resources.wood;
    const expectedWoodCost = WEAPONS.bow.craftCost?.wood ?? 22;
    const smith = s.pawns[0];
    smith.x = s.landing!.x + 2.5;
    smith.y = s.landing!.y + 0.5;
    check(startWeaponOrder(s, smith, bowOrder.id), 'Builder starts real guild bow bench craft');
    const maxSteps = benchSeconds('bow', bowOrder.fitted) * 45;
    for (let i = 0; i < maxSteps && weaponQueue(s).length > 0; i++) {
      stepWeaponOrder(s, smith, 1 / 30, 1.0);
    }
    check(
      weaponQueue(s).length === 0 && s.resources.wood === woodBeforeCraft - expectedWoodCost,
      `Real bench completion deducts exact bow wood cost (${expectedWoodCost}); remaining=${s.resources.wood}`
    );

    // End-to-end autopilot fulfillment of crafted bow contract once 2 bows are in stash
    s.weaponStash = { bow: 2 };
    s.resources.wood = 70;
    const bowFulfill = stepAutopilotGuildContracts(s);
    check(
      bowFulfill.fulfilled &&
        bowFulfill.itemKey === 'bow' &&
        (s.weaponStash.bow ?? 0) === 0 &&
        bowFulfill.silverPaid === 50 &&
        bowFulfill.trustGain === 9,
      'Autopilot atomically fulfills crafted bow guild contract once bows are stashed'
    );
  }

  {
    // 5b. Open TOOLS contract: queues 1 real paid forge tools batch only when baseline & surplus are safe
    const s = makeTradeTownFixture(183050);
    activateAutopilot(s);
    s.autonomy!.nextCheck = 1e7;
    s.resources.wood = 70;
    s.resources.steel = 45;
    s.productionQueue = { serial: 1, flour: 10, picks: 0, tools: 2, orders: [] };
    // Set standing tools quota resumeAt below current stock (2) so ONLY guild contract priority triggers it
    setQuotaTarget(s, 'tools', 10, 1);
    generateArtisanContract(s, {
      factionId: 'starfarer_guild',
      itemKey: 'tools',
      force: true,
    });

    // Low raw surplus refuses
    s.resources.wood = 52;
    const lowRes = ensureAutoSupplyQuotas(s);
    check(
      !lowRes.queued.includes('guild_contract:tools') && workshop(s).orders.length === 0,
      'Wood < 55 blocks guild contract tools batch'
    );

    // Comfortable surplus queues 1 real paid tools batch at the forge (zero free tools)
    s.resources.wood = 70;
    const okRes = ensureAutoSupplyQuotas(s);
    const ws = workshop(s);
    check(
      okRes.queued.includes('guild_contract:tools') &&
        ws.orders.length === 1 &&
        ws.orders[0].product === 'tools' &&
        ws.orders[0].autoQuota === true &&
        ws.tools === 2,
      `Secure colony queues 1 real paid tools forge batch for open guild contract (queued=${okRes.queued.join(',')})`
    );
  }

  return {
    assertions,
    detail:
      'Daily market/contract non-double-step sync, Autopilot Day 4+ surplus guild contract fulfillment + emergency/buffer guards, read-only highlights <= 6, and real paid autoIndustry tools/bow guild priority',
  };
}
