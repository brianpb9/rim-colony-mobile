import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { handsFreeActive, startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import {
  canFactionDamage,
  isWithdrawingUnderTruce,
  stepSimulation,
} from '../src/game/engine';
import {
  stepAutopilotDiplomacy,
  stepLiveRuntimeBridge,
} from '../src/game/liveRuntimeBridge';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { findPath } from '../src/game/pathfinding';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import { extractRealStoryMoments } from '../src/game/story/chronicle';
import type { GameState, Pawn, ResourceType } from '../src/game/types';
import {
  ALLIED_AID_COOLDOWN_DAYS,
  ALLIED_AID_GOODWILL_COST,
  ALLIED_AID_MIN_GOODWILL,
  ALLIED_RANGER_DEPART_TIMEOUT_SEC,
  ALLIED_RANGER_SQUAD_SIZE,
  DIPLOMATIC_GIFT_COOLDOWN_DAYS,
  dispatchDiplomaticGift,
  isAlliedRanger,
  MAX_DIPLOMATIC_GIFT_GOODWILL_GAIN,
  requestAlliedAid,
  stepAlliedRangers,
  type DiplomaticGiftResource,
} from '../src/game/world/world';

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

function makeFixture(seed = 243001, day = 5): GameState {
  const s = runWithClock({ rng: seed, sequence: 24300, remainder: 0 }, () =>
    createInitialGameState(
      'Ironhold Crossing',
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
  s.hour = 11;
  s.gameTime = day * 120;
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
      drafted: false,
      food: 92,
      rest: 92,
      mood: 84,
      mentalBreakUntil: 0,
      awayOnExpeditionId: undefined,
      path: [],
      job: { type: 'idle', label: 'Idle' },
    });
  });

  Object.assign(s.resources, {
    wood: 120,
    stone: 80,
    steel: 90,
    raw_food: 30,
    meal: 55,
    medicine: 14,
    silver: 360,
  });

  markGridDirty(s);
  return s;
}

function addRaider(
  s: GameState,
  id: string,
  x: number,
  y: number,
  opts?: { withdrawingTribute?: boolean; downed?: boolean; weapon?: Pawn['weapon'] }
): Pawn {
  const r = createColonist(x, y, s.pawns.length + 1, opts?.weapon ?? 'pistol', new Set(s.pawns.map((p) => p.name)));
  r.id = id;
  r.name = `Raider ${id}`;
  r.faction = 'raider';
  r.factionId = 'bloodclaw_pirates';
  r.downed = Boolean(opts?.downed);
  r.dead = false;
  r.fleeing = Boolean(opts?.withdrawingTribute);
  r.job = opts?.withdrawingTribute
    ? { type: 'move', label: 'Leaving with tribute' }
    : { type: 'attack', label: 'Raiding colony' };
  r.path = [];
  s.pawns.push(r);
  return r;
}

export function runWave24DiplomacyCaravanAlliesTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave24DiplomacyCaravanAllies failed: ${msg}`);
    assertions += 1;
  };

  // =========================================================================
  // 1. Diplomatic Gift Caravans: exact debit, proportional bounded goodwill,
  //    pirate/insufficient/invalid/cooldown rejections, clean English Chronicle
  // =========================================================================
  {
    const s = makeFixture(243001, 5);
    const outlander = s.factions!.find((f) => f.id === 'outlander_union')!;
    const guild = s.factions!.find((f) => f.id === 'starfarer_guild')!;
    const pirate = s.factions!.find((f) => f.id === 'bloodclaw_pirates')!;
    const mech = s.factions!.find((f) => f.id === 'mechanoid_hive')!;

    outlander.goodwill = 20;
    guild.goodwill = 30;
    const silverStart = s.resources.silver;

    // 1a. Reject permanently hostile pirate & mechanoid factions with ZERO resource debit
    const pirateRes = dispatchDiplomaticGift(s, pirate.id, 'silver', 50);
    check(
      !pirateRes.ok &&
        pirateRes.reason === 'hostile_faction' &&
        s.resources.silver === silverStart &&
        pirate.goodwill === -65,
      'Pirate faction refuses diplomatic gifts with zero resource debit'
    );
    const mechRes = dispatchDiplomaticGift(s, mech.id, 'steel', 20);
    check(
      !mechRes.ok && mechRes.reason === 'hostile_faction' && s.resources.steel === 90,
      'Mechanoid faction refuses diplomatic gifts with zero resource debit'
    );

    // 1b. Reject invalid resource, qty < 1, non-integer qty, and insufficient stock
    const badRes = dispatchDiplomaticGift(
      s,
      outlander.id,
      'stone' as unknown as DiplomaticGiftResource,
      10
    );
    check(
      !badRes.ok && badRes.reason === 'invalid_resource' && s.resources.stone === 80,
      'Disallowed resource (stone) rejected cleanly'
    );
    const zeroQty = dispatchDiplomaticGift(s, outlander.id, 'silver', 0);
    check(
      !zeroQty.ok && zeroQty.reason === 'invalid_quantity' && s.resources.silver === silverStart,
      'qty = 0 rejected cleanly (ZERO free gifts)'
    );
    const negQty = dispatchDiplomaticGift(s, outlander.id, 'silver', -10);
    check(
      !negQty.ok && negQty.reason === 'invalid_quantity' && s.resources.silver === silverStart,
      'Negative qty rejected cleanly'
    );
    const fracQty = dispatchDiplomaticGift(s, outlander.id, 'silver', 2.5);
    check(
      !fracQty.ok && fracQty.reason === 'invalid_quantity' && s.resources.silver === silverStart,
      'Non-integer qty rejected cleanly'
    );
    const shortRes = dispatchDiplomaticGift(s, outlander.id, 'medicine', 999);
    check(
      !shortRes.ok &&
        shortRes.reason === 'insufficient_stock' &&
        s.resources.medicine === 14 &&
        outlander.goodwill === 20,
      'Insufficient stock rejected cleanly with zero mutation'
    );

    // 1c. Valid silver gift: exact debit, proportional goodwill gain, Chronicle + alert logged
    const gift1 = dispatchDiplomaticGift(s, outlander.id, 'silver', 25);
    check(
      gift1.ok &&
        gift1.reason === 'sent' &&
        gift1.quantitySent === 25 &&
        s.resources.silver === silverStart - 25 &&
        gift1.goodwillGain === 5 &&
        outlander.goodwill === 25,
      `25 Silver gift deducts exactly 25 Silver and raises goodwill +5 (got gain=${gift1.goodwillGain}, gw=${outlander.goodwill})`
    );
    check(
      s.alerts.some((a) => a.title === 'Diplomatic Gift Sent' && a.detail.includes('Outlander Union')),
      'Diplomatic gift records clean alert'
    );
    check(
      (s.eventHistory ?? []).some(
        (e) =>
          e.title === 'Diplomatic Gift Sent' &&
          e.detail.includes('25 Silver') &&
          isCleanEnglish(e.detail)
      ),
      'Diplomatic gift records clean English Chronicle entry in eventHistory'
    );
    const moments = extractRealStoryMoments(s);
    check(
      moments.some((m) => m.source === 'chronicle' && m.title === 'Diplomatic Gift Sent'),
      'Chronicle extractor surfaces the diplomatic gift moment'
    );

    // 1d. Per-faction cooldown (>= 1 day) prevents spam; other faction still allowed
    const spamRes = dispatchDiplomaticGift(s, outlander.id, 'wood', 10);
    check(
      !spamRes.ok &&
        spamRes.reason === 'cooldown' &&
        s.resources.wood === 120 &&
        outlander.goodwill === 25,
      'Same-day repeat gift to same faction blocked by >= 1 day cooldown'
    );

    // Different faction (Starfarer Guild) can receive a gift on the same day, testing meal/medicine/steel/wood
    const guildMealGift = dispatchDiplomaticGift(s, guild.id, 'meal', 5);
    check(
      guildMealGift.ok &&
        s.resources.meal === 50 &&
        guildMealGift.goodwillGain > 0 &&
        guildMealGift.goodwillGain <= MAX_DIPLOMATIC_GIFT_GOODWILL_GAIN,
      'Meal gift to another faction deducts exact meals and grants bounded goodwill'
    );

    // Advance >= 1 day -> cooldown expires; huge gift is strictly bounded per gift & capped <= 100
    s.day += DIPLOMATIC_GIFT_COOLDOWN_DAYS;
    s.gameTime += 120;
    s.resources.silver = 500;
    outlander.goodwill = 90;
    const cappedGift = dispatchDiplomaticGift(s, outlander.id, 'silver', 400);
    check(
      cappedGift.ok &&
        s.resources.silver === 100 &&
        outlander.goodwill === 100 &&
        cappedGift.goodwillGain === 10,
      'Goodwill strictly capped at <= 100 even on large gift'
    );

    // Already at 100 goodwill -> refuses to waste supplies
    s.day += 2;
    s.gameTime += 240;
    const wastedGift = dispatchDiplomaticGift(s, outlander.id, 'wood', 20);
    check(
      !wastedGift.ok && wastedGift.reason === 'already_max_goodwill' && s.resources.wood === 120,
      'Refuses diplomatic gift when faction is already at +100 goodwill'
    );

    // Test bounded gain per gift when starting low (e.g. 500 silver <= MAX_DIPLOMATIC_GIFT_GOODWILL_GAIN)
    guild.goodwill = 10;
    s.resources.silver = 500;
    const hugeGift = dispatchDiplomaticGift(s, guild.id, 'silver', 300);
    check(
      hugeGift.ok &&
        s.resources.silver === 200 &&
        hugeGift.goodwillGain === MAX_DIPLOMATIC_GIFT_GOODWILL_GAIN &&
        guild.goodwill === 10 + MAX_DIPLOMATIC_GIFT_GOODWILL_GAIN,
      `Per-gift goodwill gain is strictly bounded at <= ${MAX_DIPLOMATIC_GIFT_GOODWILL_GAIN}`
    );

    // Verify remaining allowed resources (medicine, steel, wood) deduct exact qty
    const resourceChecks: Array<[DiplomaticGiftResource, number]> = [
      ['medicine', 2],
      ['steel', 15],
      ['wood', 20],
    ];
    for (const [resKey, qty] of resourceChecks) {
      s.day += 2;
      s.gameTime += 240;
      guild.goodwill = 20;
      const beforeStock = s.resources[resKey];
      const r = dispatchDiplomaticGift(s, guild.id, resKey, qty);
      check(
        r.ok && s.resources[resKey] === beforeStock - qty && guild.goodwill > 20,
        `Gift of ${qty} ${resKey} deducts exact stock and raises goodwill`
      );
    }
  }

  // =========================================================================
  // 2. Allied Military Aid: goodwill >= 65, active raid, -18 goodwill debit,
  //    2 reachable ally-ranger-* visitors, double-summon & 4-day cooldown blocks
  // =========================================================================
  {
    const s = makeFixture(243002, 6);
    const outlander = s.factions!.find((f) => f.id === 'outlander_union')!;
    const guild = s.factions!.find((f) => f.id === 'starfarer_guild')!;

    // 2a. Fails when goodwill < 65 (even with active raid)
    outlander.goodwill = ALLIED_AID_MIN_GOODWILL - 1;
    addRaider(s, 'r1', 35.5, 18.5);
    const lowGw = requestAlliedAid(s, outlander.id);
    check(
      !lowGw.ok &&
        lowGw.reason === 'insufficient_goodwill' &&
        outlander.goodwill === ALLIED_AID_MIN_GOODWILL - 1 &&
        s.pawns.filter(isAlliedRanger).length === 0,
      'requestAlliedAid requires goodwill >= 65'
    );

    // 2b. Fails when NO active raid (or only withdrawing tribute raider!)
    outlander.goodwill = 80;
    s.pawns = s.pawns.filter((p) => p.faction !== 'raider');
    const noRaid = requestAlliedAid(s, outlander.id);
    check(
      !noRaid.ok && noRaid.reason === 'no_active_raid' && outlander.goodwill === 80,
      'requestAlliedAid rejects peaceful map with zero goodwill cost'
    );
    addRaider(s, 'r_truce', 34.5, 18.5, { withdrawingTribute: true });
    const truceOnly = requestAlliedAid(s, outlander.id);
    check(
      !truceOnly.ok && truceOnly.reason === 'no_active_raid' && outlander.goodwill === 80,
      'requestAlliedAid ignores withdrawing tribute raiders (Suite 13 invariant)'
    );

    // 2c. Happy path: active non-withdrawing raid + goodwill 80 -> spends 18 goodwill, spawns 2 reachable rangers
    s.pawns = s.pawns.filter((p) => p.faction !== 'raider');
    addRaider(s, 'r_active_1', 34.5, 18.5);
    addRaider(s, 'r_active_2', 35.5, 19.5);
    const aid = requestAlliedAid(s, outlander.id);
    check(
      aid.ok &&
        aid.reason === 'dispatched' &&
        aid.goodwillSpent === ALLIED_AID_GOODWILL_COST &&
        outlander.goodwill === 80 - ALLIED_AID_GOODWILL_COST &&
        aid.spawnedIds.length === ALLIED_RANGER_SQUAD_SIZE,
      `requestAlliedAid spends ${ALLIED_AID_GOODWILL_COST} goodwill and spawns ${ALLIED_RANGER_SQUAD_SIZE} rangers`
    );

    const rangers = s.pawns.filter(isAlliedRanger);
    check(rangers.length === 2, `Expected 2 physical allied rangers on map (got ${rangers.length})`);
    const anchor = s.pawns.find((p) => p.faction === 'colony')!;
    for (const r of rangers) {
      check(r.faction === 'visitor', `Ranger ${r.id} has faction='visitor'`);
      check(r.factionId === outlander.id, `Ranger ${r.id} carries allied factionId`);
      check(r.id.startsWith('ally-ranger-'), `Ranger ${r.id} uses ally-ranger-* prefix`);
      check(
        r.weapon === 'rifle' || r.weapon === 'smg',
        `Ranger ${r.id} armed with rifle or smg (got ${r.weapon})`
      );
      check(
        r.job.type === 'attack' && r.job.label === 'Allied Ranger',
        `Ranger ${r.id} has Allied Ranger attack job`
      );
      const pathToCamp = findPath(
        s,
        r.x,
        r.y,
        Math.floor(anchor.x),
        Math.floor(anchor.y),
        { faction: 'colony' }
      );
      check(pathToCamp.length > 0, `Ranger ${r.id} spawned at a reachable map edge`);
    }

    check(
      s.alerts.some((a) => a.title === 'Allied Rangers Arrived' && isCleanEnglish(a.detail)) &&
        (s.eventHistory ?? []).some(
          (e) => e.title === 'Allied Rangers Arrived' && isCleanEnglish(e.detail)
        ),
      'Allied Ranger arrival recorded cleanly in Chronicle & Alerts'
    );

    // 2d. Blocks double-summon during same raid (even from a second allied faction!)
    guild.goodwill = 90;
    const dupSameFaction = requestAlliedAid(s, outlander.id);
    const dupOtherFaction = requestAlliedAid(s, guild.id);
    check(
      !dupSameFaction.ok &&
        dupSameFaction.reason === 'squad_already_active' &&
        !dupOtherFaction.ok &&
        dupOtherFaction.reason === 'squad_already_active' &&
        guild.goodwill === 90,
      'Blocks double-summon while an allied ranger squad is active for the raid'
    );

    // 2e. Enforces >= 4 day per-faction cooldown on a NEW raid after rangers depart
    s.pawns = s.pawns.filter((p) => !isAlliedRanger(p) && p.faction !== 'raider');
    stepAlliedRangers(s, 0.1); // clears tracked raid IDs cleanly
    outlander.goodwill = 85;
    s.day += 2; // only 2 days elapsed (< 4)
    s.gameTime += 240;
    addRaider(s, 'r_second_wave', 36.5, 18.5);
    const earlyCd = requestAlliedAid(s, outlander.id);
    check(
      !earlyCd.ok && earlyCd.reason === 'cooldown' && outlander.goodwill === 85,
      `Blocks repeat aid call from same faction before ${ALLIED_AID_COOLDOWN_DAYS}d cooldown`
    );

    // Advance to >= 4 days elapsed -> allowed on fresh raid!
    s.day += ALLIED_AID_COOLDOWN_DAYS - 2;
    s.gameTime += (ALLIED_AID_COOLDOWN_DAYS - 2) * 120;
    const afterCd = requestAlliedAid(s, outlander.id);
    check(
      afterCd.ok && afterCd.spawnedIds.length === 2 && outlander.goodwill === 85 - ALLIED_AID_GOODWILL_COST,
      'Allows new allied aid dispatch once >= 4 day cooldown has elapsed'
    );
  }

  // =========================================================================
  // 3. stepAlliedRangers: movement toward raiders, real projectile engagement,
  //    tribute-withdrawing truce immunity (Suite 13), and clean off-map exit
  // =========================================================================
  {
    const s = makeFixture(243003, 7);
    const outlander = s.factions!.find((f) => f.id === 'outlander_union')!;
    outlander.goodwill = 85;

    const raider = addRaider(s, 'r_target', 28.5, 18.5);
    const aid = requestAlliedAid(s, outlander.id);
    check(aid.ok, 'Spawned Allied Rangers for combat steering test');

    const rangers = s.pawns.filter(isAlliedRanger);
    // Place rangers clearly interior out of weapon range to verify active steering
    rangers[0].x = 12.5;
    rangers[0].y = 18.5;
    rangers[0].path = [];
    rangers[0].repathCooldown = 0;
    rangers[1].x = 22.5;
    rangers[1].y = 18.5;
    rangers[1].path = [];
    rangers[1].attackCooldown = 0;

    const startDist0 = Math.hypot(raider.x - rangers[0].x, raider.y - rangers[0].y);
    check(
      canFactionDamage(rangers[1].faction, raider.faction) === true,
      'Visitor faction can legally damage raiders via canFactionDamage'
    );

    // Step rangers several ticks -> ranger 0 moves closer, ranger 1 (within rifle/smg range) fires real projectile!
    for (let i = 0; i < 20; i++) {
      s.gameTime += 0.1;
      stepAlliedRangers(s, 0.1);
    }
    const endDist0 = Math.hypot(raider.x - rangers[0].x, raider.y - rangers[0].y);
    check(
      endDist0 < startDist0 - 1.0,
      `Allied Ranger steers toward distant active raider (dist ${startDist0.toFixed(1)} -> ${endDist0.toFixed(1)})`
    );
    check(
      s.projectiles.some((p) => p.sourceFaction === 'visitor' && p.sourceId?.startsWith('ally-ranger-')),
      'Allied Ranger in range fires real visitor projectile without raider nerfs'
    );

    // 3b. Suite 13 Truce Invariant: tribute-withdrawing raiders are NEVER targeted or harmed!
    s.projectiles = [];
    raider.fleeing = true;
    raider.job = { type: 'move', label: 'Leaving with tribute' };
    check(isWithdrawingUnderTruce(raider), 'Raider marked as withdrawing under tribute truce');
    const raiderHpBefore = raider.hp;
    rangers[1].x = raider.x - 2.0;
    rangers[1].y = raider.y;
    rangers[1].attackCooldown = 0;

    s.gameTime += 0.2;
    const truceStep = stepAlliedRangers(s, 0.2);
    check(
      truceStep.engaged === 0 &&
        truceStep.departing > 0 &&
        s.projectiles.length === 0 &&
        raider.hp === raiderHpBefore,
      'Allied Rangers strictly honor tribute-withdrawing truce (0 shots, immediate departure)'
    );

    // 3c. Post-raid clean off-map march & removal from state.pawns
    s.pawns = s.pawns.filter((p) => p.faction !== 'raider');
    rangers[0].x = 18.5;
    rangers[0].y = 18.5;
    rangers[1].x = 20.5;
    rangers[1].y = 18.5;
    let totalExited = 0;
    for (let i = 0; i < 400; i++) {
      s.gameTime += 0.25;
      const res = stepAlliedRangers(s, 0.25);
      totalExited += res.exited;
      if (s.pawns.filter(isAlliedRanger).length === 0) break;
    }
    check(
      s.pawns.filter(isAlliedRanger).length === 0 && totalExited === 2,
      `Allied Rangers march cleanly to map edge and are removed post-raid (remaining=${s.pawns.filter(isAlliedRanger).length})`
    );

    // 3d. Timeout cleanup fallback if a ranger is walled off / stuck
    const stuckState = makeFixture(243004, 8);
    stuckState.factions!.find((f) => f.id === 'outlander_union')!.goodwill = 85;
    const rStuck = addRaider(stuckState, 'r_stuck', 28.5, 18.5);
    check(requestAlliedAid(stuckState, 'outlander_union').ok, 'Spawned rangers for timeout test');
    rStuck.downed = true; // raid neutralized
    for (const r of stuckState.pawns.filter(isAlliedRanger)) {
      r.x = 24.5;
      r.y = 18.5;
      r.leavesAt = stuckState.gameTime;
    }
    stuckState.gameTime += ALLIED_RANGER_DEPART_TIMEOUT_SEC + 1;
    stepAlliedRangers(stuckState, 0.1);
    check(
      stuckState.pawns.filter(isAlliedRanger).length === 0,
      'Stuck/timed-out departing rangers are cleaned up cleanly so saves stay lean'
    );

    // 3e. Full stepSimulation integration: rangers fight & depart cleanly via liveRuntimeBridge
    const liveSim = makeFixture(243005, 8);
    liveSim.factions!.find((f) => f.id === 'outlander_union')!.goodwill = 85;
    const liveRaider = addRaider(liveSim, 'r_live', 27.5, 18.5);
    check(requestAlliedAid(liveSim, 'outlander_union').ok, 'Spawned live simulation rangers');
    for (const r of liveSim.pawns.filter(isAlliedRanger)) {
      r.x = 20.5;
      r.y = 18.5;
      r.path = [];
    }
    for (let i = 0; i < 90; i++) {
      stepSimulation(liveSim, 1 / 30);
    }
    // Now mark raider downed and advance simulation until rangers march off map
    liveRaider.downed = true;
    liveRaider.hp = 5;
    for (let i = 0; i < 600; i++) {
      stepSimulation(liveSim, 1 / 30);
      if (liveSim.pawns.filter(isAlliedRanger).length === 0) break;
    }
    check(
      liveSim.pawns.filter(isAlliedRanger).length === 0,
      'stepSimulation + stepLiveRuntimeBridge cleanly departs Allied Rangers after victory'
    );
  }

  // =========================================================================
  // 4. Safe Autopilot Diplomacy: Manual silence, Care/Trader guard (Suite 61),
  //    Severe raid aid, Peaceful surplus gift & Save < 120 KB
  // =========================================================================
  {
    // 4a. Completely silent in Manual mode (Suite 64 invariant)
    const manual = makeFixture(243006, 7);
    stopAutopilot(manual);
    manual.factions!.find((f) => f.id === 'outlander_union')!.goodwill = 70;
    manual.resources.silver = 500;
    manual.resources.meal = 80;

    const mGift = stepAutopilotDiplomacy(manual);
    check(
      !handsFreeActive(manual) &&
        mGift.action === 'none' &&
        mGift.reason === 'not_autopilot' &&
        manual.resources.silver === 500,
      'Manual mode never sends autonomous diplomatic gifts'
    );

    // Even under severe 3-raider attack in manual mode, never spends goodwill
    addRaider(manual, 'mr1', 34.5, 18.5);
    addRaider(manual, 'mr2', 35.5, 18.5);
    addRaider(manual, 'mr3', 36.5, 18.5);
    const mAid = stepAutopilotDiplomacy(manual);
    manual.gameTime += 25;
    stepLiveRuntimeBridge(manual);
    check(
      mAid.action === 'none' &&
        mAid.reason === 'not_autopilot' &&
        manual.factions!.find((f) => f.id === 'outlander_union')!.goodwill === 70 &&
        manual.pawns.filter(isAlliedRanger).length === 0,
      'Manual mode stays 100% silent even during severe raids'
    );

    // 4b. Suite 61 Care/Trader guard: startHandsFree without autopilot.enabled OR care.active.kind === 'trader' stays silent
    const careState = makeFixture(243007, 7);
    startHandsFree(careState); // Suite 61 pattern: handsFree without autopilot.enabled
    careState.resources.silver = 400;
    careState.resources.meal = 60;
    careState.factions!.find((f) => f.id === 'outlander_union')!.goodwill = 40;
    const careNoAuto = stepAutopilotDiplomacy(careState);
    check(
      careNoAuto.action === 'none' && careNoAuto.reason === 'not_autopilot' && careState.resources.silver === 400,
      'Hands-free without autopilot.enabled does not trigger Autopilot diplomacy (Suite 61 safe)'
    );

    activateAutopilot(careState);
    careState.care = {
      version: 1,
      active: {
        kind: 'trader',
        actor: careState.pawns[0].id,
        other: careState.pawns[1].id,
        started: careState.gameTime,
        until: careState.gameTime + 15,
        plan: 'care_trader_test',
      },
    } as GameState['care'];
    const careTraderRes = stepAutopilotDiplomacy(careState);
    check(
      careTraderRes.action === 'none' &&
        careTraderRes.reason === 'care_trader_active' &&
        careState.resources.silver === 400,
      'Active care trader interview strictly blocks Autopilot diplomacy (Suite 61 safe)'
    );

    // 4c. Autopilot peaceful surplus cultivation (silver >= 280, meal >= 40, day >= 5, goodwill 20..74)
    const peace = makeFixture(243008, 4); // Day 4 -> too early!
    activateAutopilot(peace);
    const peaceGuild = peace.factions!.find((f) => f.id === 'starfarer_guild')!;
    const peaceOutlander = peace.factions!.find((f) => f.id === 'outlander_union')!;
    peaceGuild.goodwill = 50;
    peaceOutlander.goodwill = 30;
    peace.resources.silver = 320;
    peace.resources.meal = 50;

    const tooEarly = stepAutopilotDiplomacy(peace);
    check(
      tooEarly.action === 'none' && peace.resources.silver === 320,
      'Autopilot diplomacy waits until day >= 5 for peaceful surplus gifts'
    );

    peace.day = 5;
    peace.gameTime = 600;
    const autoGift = stepAutopilotDiplomacy(peace);
    check(
      autoGift.action === 'diplomatic_gift' &&
        autoGift.reason === 'diplomatic_gift_sent' &&
        autoGift.factionId === 'starfarer_guild' &&
        autoGift.silverSpent === 25 &&
        peace.resources.silver === 295 &&
        peaceGuild.goodwill === 55,
      `Autopilot sends 25 Silver peaceful gift to cultivate neighbor alliance (gw=${peaceGuild.goodwill})`
    );

    // Cadence cap prevents spam on Day 5/6
    peace.day = 6;
    peace.gameTime = 720;
    const autoGiftCd = stepAutopilotDiplomacy(peace);
    check(
      autoGiftCd.action === 'none' && autoGiftCd.reason === 'cooldown' && peace.resources.silver === 295,
      'Autopilot peaceful gift respects cadence cooldown to prevent spam'
    );

    // 4d. Autopilot severe raid aid (>= 3 raiders OR downed colonist); minor raid (< 3, healthy) holds off
    const raidAuto = makeFixture(243009, 7);
    activateAutopilot(raidAuto);
    const ally = raidAuto.factions!.find((f) => f.id === 'outlander_union')!;
    ally.goodwill = 72;

    addRaider(raidAuto, 'ar1', 35.5, 18.5);
    addRaider(raidAuto, 'ar2', 36.5, 18.5);
    const minorRaid = stepAutopilotDiplomacy(raidAuto);
    check(
      minorRaid.action === 'none' && ally.goodwill === 72 && raidAuto.pawns.filter(isAlliedRanger).length === 0,
      'Autopilot holds allied goodwill during minor 2-raider skirmish with healthy crew'
    );

    // Adding a 3rd raider makes it a severe raid -> Autopilot calls Allied Rangers!
    addRaider(raidAuto, 'ar3', 37.5, 18.5);
    const severeRaid = stepAutopilotDiplomacy(raidAuto);
    check(
      severeRaid.action === 'allied_aid' &&
        severeRaid.reason === 'allied_aid_dispatched' &&
        severeRaid.factionId === 'outlander_union' &&
        severeRaid.spawnedRangerIds.length === 2 &&
        ally.goodwill === 72 - ALLIED_AID_GOODWILL_COST,
      'Autopilot invokes requestAlliedAid during severe >= 3 raider attack'
    );

    // Downed colonist during smaller active raid also triggers Allied Aid
    const downedAuto = makeFixture(243010, 7);
    activateAutopilot(downedAuto);
    const downedAlly = downedAuto.factions!.find((f) => f.id === 'starfarer_guild')!;
    downedAlly.goodwill = 70;
    addRaider(downedAuto, 'dr1', 35.5, 18.5);
    downedAuto.pawns[0].downed = true;
    const downedRes = stepAutopilotDiplomacy(downedAuto);
    check(
      downedRes.action === 'allied_aid' &&
        downedRes.spawnedRangerIds.length === 2 &&
        downedAlly.goodwill === 70 - ALLIED_AID_GOODWILL_COST,
      'Autopilot invokes requestAlliedAid when a colonist is downed during an active raid'
    );

    // 4e. Save/Reload round-trip < 120 KB & diplomacy cooldown persistence
    const saveRes = saveGame(peace);
    check(saveRes.ok, `saveGame succeeds after diplomacy actions (err=${saveRes.error ?? 'none'})`);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      (saveRes.bytes ?? 0) < 120 * 1024,
      `Autopilot save with diplomacy state stays strictly < 120 KB (got ${saveKb.toFixed(1)} KB)`
    );
    const reloaded = loadSaveSlot(peace.colonyId!);
    check(Boolean(reloaded), 'Reloaded save cleanly');
    if (reloaded) {
      // On Day 5/6 reload, per-faction gift cooldown persisted on state still blocks same-day spam!
      reloaded.day = 5;
      reloaded.gameTime = 605;
      const reloadCd = dispatchDiplomaticGift(reloaded, 'starfarer_guild', 'silver', 25);
      check(
        !reloadCd.ok && reloadCd.reason === 'cooldown',
        'Diplomacy gift cooldown persists across save/reload'
      );
    }
    if (peace.colonyId) deleteSaveSlot(peace.colonyId);
    stopAutopilot(peace);
    stopAutopilot(raidAuto);
    stopAutopilot(downedAuto);
    stopAutopilot(careState);
  }

  return {
    assertions,
    detail: `Wave 24 Diplomacy Caravans, Allied Frontier Rangers & Safe Autopilot Diplomacy verified (${assertions} assertions).`,
  };
}

export const runAllTests = runWave24DiplomacyCaravanAlliesTests;
