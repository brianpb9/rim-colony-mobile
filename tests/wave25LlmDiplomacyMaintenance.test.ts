import {
  acceptLiveAdviceResult,
  adviserContext,
  ALLOWED_LEADER_VOTE_KEYS,
  applyCivDirectives,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  getCouncilFeed,
  LEADER_GIFT_MAX_QTY,
  LEADER_GIFT_MIN_RESERVES,
  parseLeaderDirectives,
  requestCouncilAdvice,
  VALID_DIPLOMATIC_GIFT_RESOURCES,
} from '../src/game/ai/adviser';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { craftHelmet, equipColonistHelmet } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState, Pawn, StructureType } from '../src/game/types';
import { registerAutonomousCity, type CityOfficial } from '../src/game/world/geopoliticsLegacy17';
import {
  awardFrontierRelic,
  generateArtisanContract,
  stepRegionalMarketCycle,
} from '../src/game/world/livingWorld';
import {
  ALLIED_AID_COOLDOWN_DAYS,
  ALLIED_AID_GOODWILL_COST,
  ALLIED_AID_MIN_GOODWILL,
  ALLIED_RANGER_SQUAD_SIZE,
  DIPLOMATIC_GIFT_COOLDOWN_DAYS,
  isAlliedRanger,
  requestAlliedAid,
  stepAlliedRangers,
} from '../src/game/world/world';

const RAW_FACTION_SLUG_RE = /\b(?:outlander_union|starfarer_guild|bloodclaw_pirates|mechanoid_hive)\b/;

function makeMayorOfficial(id: string, name: string): CityOfficial {
  return {
    id,
    name,
    title: 'mayor',
    trait: 'mercantile',
    approval: 76,
    tenureDays: 14,
  };
}

function makeDiplomacyColony(seed = 250301): GameState {
  const s = runWithClock({ rng: seed, sequence: 98000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 25 Diplomacy ${seed}`,
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed,
    ),
  );

  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead).slice(0, 4);
  while (crew.length < 4) {
    const used = new Set(crew.map(p => p.name));
    crew.push(createColonist(30 + crew.length, 21, crew.length, 'pistol', used));
  }
  s.pawns = crew;
  s.groundItems = [];
  s.crashPods = [];
  s.projectiles = [];
  s.nextEventAt = 1e6;
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.postRaidProposal = null;
  s.defense = undefined;
  s.gameTime = 960;
  s.day = 8;
  s.hour = 11;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  s.relationships = {};
  s.alerts = [];
  s.eventHistory = [];
  s.campNews = undefined;

  Object.assign(s.resources, {
    wood: 180,
    stone: 120,
    steel: 140,
    raw_food: 24,
    meal: 42,
    medicine: 12,
    silver: 220,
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

  const place = (x: number, y: number, type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>) => {
    const maxHp = STRUCTURES[type].maxHp;
    s.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  };

  for (let y = 18; y <= 23; y++) {
    for (let x = 27; x <= 34; x++) {
      const border = y === 18 || y === 23 || x === 27 || x === 34;
      if (border) {
        if (x === 30 && y === 23) place(x, y, 'door');
        else place(x, y, 'wood_wall');
      } else {
        s.tiles[y][x].terrain = 'wood_floor';
      }
    }
  }
  place(29, 20, 'campfire');
  place(28, 19, 'bed');
  place(30, 19, 'bed');
  place(32, 19, 'bed');
  place(33, 19, 'bed');
  place(28, 22, 'forge');
  place(31, 22, 'tavern_bar');
  place(32, 22, 'research_bench');
  s.tiles[25][30].zone = 'grow';
  s.tiles[25][30].natural = 'crop_rice';
  s.tiles[25][30].cropGrowth = 1;
  s.tiles[25][30].naturalHp = 30;
  s.tiles[25][28].blueprint = {
    structure: 'bed',
    progress: 0,
    workRequired: 2.5,
  };

  const names = ['MayorRhea', 'EnvoyBram', 'QuarterNora', 'GuardTaro'];
  const ids = ['w25-mayor-rhea', 'w25-envoy-bram', 'w25-quarter-nora', 'w25-guard-taro'];
  for (let i = 0; i < 4; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      id: ids[i],
      name: names[i],
      age: 25 + i * 3,
      isYouth: false,
      x: 29.5 + i * 0.5,
      y: 20.5,
      mood: 80,
      joy: 78,
      social: 76,
      food: 92,
      rest: 92,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      carrying: null,
      awayOnExpeditionId: undefined,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      mentalBreakUntil: 0,
      speechBubble: null,
      isMayor: i === 0,
      weapon: 'rifle',
      hasArmor: false,
      worn: undefined,
      workGear: undefined,
      helmet: undefined,
      memories: [],
    });
    p.roles = {
      doctor: false,
      builder: true,
      hauler: true,
      researcher: true,
      grower: true,
      cook: true,
      miner: true,
    };
    p.priorities = {
      doctor: 0,
      builder: 2,
      hauler: 2,
      researcher: 2,
      grower: 2,
      cook: 2,
      miner: 2,
    };
    p.skills.construction = 7;
    p.skills.cooking = 6;
    p.skills.growing = 6;
    p.skills.intellectual = 6;
    delete p.aim;
  }
  s.mayorId = ids[0];
  s.landing = { x: 30, y: 20, landform: 'clearing' };

  markGridDirty(s);
  startHandsFree(s);
  s.autonomy!.nextCheck = 1e6;
  return s;
}

function addRaider(
  s: GameState,
  id: string,
  x: number,
  y: number,
  opts?: { withdrawingTribute?: boolean; downed?: boolean },
): Pawn {
  const r = createColonist(x, y, s.pawns.length + 1, 'pistol', new Set(s.pawns.map(p => p.name)));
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

export async function runWave25LlmDiplomacyMaintenanceTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave25LlmDiplomacyMaintenance] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. Compact Read-Only Telemetry (tatteredGear, alliedAidFactions, <=1600/<=1650, zero PII/mutation)
  // =========================================================================
  {
    const fresh = makeDiplomacyColony(250301);
    const outlander = fresh.factions!.find(f => f.id === 'outlander_union')!;
    const guild = fresh.factions!.find(f => f.id === 'starfarer_guild')!;
    const pirate = fresh.factions!.find(f => f.id === 'bloodclaw_pirates')!;
    outlander.goodwill = 30;
    guild.goodwill = 40;
    pirate.goodwill = -65;

    const snapBefore = exportCurrentProgress(fresh);
    const freshCtx = adviserContext(fresh);
    const freshBrief = buildColonyBrief(fresh);
    check(
      exportCurrentProgress(fresh) === snapBefore,
      'adviserContext & buildColonyBrief are strictly read-only (zero save mutation)',
    );
    check(
      freshCtx.tatteredGear === undefined && freshBrief.civ.tatteredGear === undefined,
      'Fresh colony omits tatteredGear when 0 colonists have tattered coat/helmet',
    );
    check(
      freshCtx.alliedAidFactions === undefined && freshBrief.civ.alliedAidFactions === undefined,
      'Fresh colony omits alliedAidFactions when no non-pirate ally has goodwill >= 65',
    );
    const freshJson = JSON.stringify(freshBrief);
    check(
      freshJson.length <= 1600,
      `Early-game buildColonyBrief stays <= 1600 chars (${freshJson.length} chars)`,
    );
    for (const p of fresh.pawns) {
      check(!freshJson.includes(p.name) && !freshJson.includes(p.id), `Early brief leaks ZERO PII (${p.name})`);
    }

    // Equip coats & helmets at exact threshold boundaries:
    // pawn 0: coat condition 49 (< 50 -> tattered) + helmet 40 (< 55 -> tattered) => counts as 1 colonist!
    // pawn 1: coat condition 50 (>= 50 -> OK) + helmet 54 (< 55 -> tattered) => counts as 1 colonist!
    // pawn 2: coat condition 50 (>= 50 -> OK) + helmet 55 (>= 55 -> OK) => NOT tattered!
    // pawn 3: coat condition 30 (< 50), BUT away on expedition => NOT at camp, must NOT count!
    fresh.research.unlocked.armory = true;
    const h0 = craftHelmet(fresh, 'steel_helmet', fresh.pawns[0].id)!;
    const h1 = craftHelmet(fresh, 'steel_helmet', fresh.pawns[0].id)!;
    const h2 = craftHelmet(fresh, 'steel_helmet', fresh.pawns[0].id)!;
    equipColonistHelmet(fresh, fresh.pawns[0].id, h0.id);
    equipColonistHelmet(fresh, fresh.pawns[1].id, h1.id);
    equipColonistHelmet(fresh, fresh.pawns[2].id, h2.id);

    fresh.pawns[0].worn = { id: 'c0', maker: 'x', madeFor: 'x', tint: '#555', condition: 49, pattern: 'coat' };
    fresh.pawns[0].helmet!.condition = 40;
    fresh.pawns[1].worn = { id: 'c1', maker: 'x', madeFor: 'x', tint: '#555', condition: 50, pattern: 'coat' };
    fresh.pawns[1].helmet!.condition = 54;
    fresh.pawns[2].worn = { id: 'c2', maker: 'x', madeFor: 'x', tint: '#555', condition: 50, pattern: 'coat' };
    fresh.pawns[2].helmet!.condition = 55;
    fresh.pawns[3].worn = { id: 'c3', maker: 'x', madeFor: 'x', tint: '#555', condition: 30, pattern: 'coat' };
    fresh.pawns[3].awayOnExpeditionId = 'exp-away-1';

    // Set allied goodwill: outlander=80, guild=65, pirate=95 (artificially tampered -> MUST still be excluded!)
    outlander.goodwill = 80;
    guild.goodwill = ALLIED_AID_MIN_GOODWILL;
    pirate.goodwill = 95;

    const midBefore = exportCurrentProgress(fresh);
    const midCtx = adviserContext(fresh);
    check(exportCurrentProgress(fresh) === midBefore, 'adviserContext with tattered gear + allies causes zero mutation');
    check(
      midCtx.tatteredGear === 2,
      `tatteredGear counts alive camp colonists with coat<50% or helmet<55% once per colonist (expected 2, got ${midCtx.tatteredGear})`,
    );
    check(
      Array.isArray(midCtx.alliedAidFactions) &&
        midCtx.alliedAidFactions.length === 2 &&
        midCtx.alliedAidFactions[0] === 'outlander_union' &&
        midCtx.alliedAidFactions[1] === 'starfarer_guild' &&
        !midCtx.alliedAidFactions.includes('bloodclaw_pirates'),
      `alliedAidFactions lists non-pirate allies at goodwill>=65 sorted by goodwill and excludes pirates (got ${JSON.stringify(midCtx.alliedAidFactions)})`,
    );

    // Put outlander on allied aid cooldown -> outlander excluded from alliedAidFactions, guild remains!
    fresh.pawns[3].awayOnExpeditionId = undefined;
    addRaider(fresh, 'w25-cd-raider', 36.5, 20.5);
    const cdCall = requestAlliedAid(fresh, 'outlander_union');
    check(cdCall.ok, 'Triggered real allied aid call to place outlander_union on 4-day cooldown');
    outlander.goodwill = 82; // Restore goodwill >= 65 while STILL on cooldown!
    const duringCdCtx = adviserContext(fresh);
    check(
      Array.isArray(duringCdCtx.alliedAidFactions) &&
        !duringCdCtx.alliedAidFactions.includes('outlander_union') &&
        duringCdCtx.alliedAidFactions.includes('starfarer_guild'),
      `alliedAidFactions excludes factions currently on 4d cooldown (got ${JSON.stringify(duringCdCtx.alliedAidFactions)})`,
    );

    // Advance >= 4 days -> outlander returns to alliedAidFactions!
    fresh.pawns = fresh.pawns.filter(p => !isAlliedRanger(p) && p.faction !== 'raider');
    stepAlliedRangers(fresh, 0.1);
    fresh.day += ALLIED_AID_COOLDOWN_DAYS;
    fresh.gameTime += ALLIED_AID_COOLDOWN_DAYS * 120;
    const postCdCtx = adviserContext(fresh);
    check(
      Array.isArray(postCdCtx.alliedAidFactions) &&
        postCdCtx.alliedAidFactions.includes('outlander_union') &&
        postCdCtx.alliedAidFactions.includes('starfarer_guild'),
      'After 4d cooldown expires, outlander_union reappears in alliedAidFactions',
    );

    // Max-stress brief (3 Echo cities + market + ready contract + relic + starship + tatteredGear + alliedAidFactions) <= 1650 chars
    fresh.research.unlocked.starship = true;
    for (let i = 1; i <= 3; i++) {
      registerAutonomousCity(fresh, {
        cityId: `echo_w25_city_${i}`,
        cityName: `Bastion Hold ${i}`,
        factionId: 'traders',
        leader: makeMayorOfficial(`off_w25_${i}`, `Mayor Vale ${i}`),
        council: [],
        policy: 'open_trade',
        isEchoOrigin: true,
        population: 10 + i,
        reserves: { meals: 75, steel: 115, wood: 150, silver: 240 },
        officialRelations: { colony_home: 45 },
        treaties: ['mutual_trade_pact'],
      });
    }
    stepRegionalMarketCycle(fresh);
    generateArtisanContract(fresh, { force: true });
    awardFrontierRelic(fresh, 'archon_solar_lens');

    const stressBefore = exportCurrentProgress(fresh);
    const stressBrief = buildColonyBrief(fresh);
    check(exportCurrentProgress(fresh) === stressBefore, 'Max-stress buildColonyBrief is strictly read-only');
    const stressJson = JSON.stringify(stressBrief);
    check(
      stressJson.length <= 1650,
      `MAX-STRESS buildColonyBrief (3 Echo cities + market + contract + relic + shipHull + tatteredGear + alliedAidFactions) stays <= 1650 chars (${stressJson.length} chars)`,
    );
    check(
      typeof stressBrief.civ.tatteredGear === 'number' &&
        stressBrief.civ.tatteredGear > 0 &&
        Array.isArray(stressBrief.civ.alliedAidFactions) &&
        stressBrief.civ.alliedAidFactions.length >= 1,
      'Compacted max-stress brief preserves tatteredGear and alliedAidFactions telemetry',
    );
    for (const p of fresh.pawns) {
      check(!stressJson.includes(p.name) && !stressJson.includes(p.id), `Max-stress brief leaks ZERO PII (${p.name})`);
    }
  }

  // =========================================================================
  // 2. Strict Parser Validation (`ALLOWED_LEADER_VOTE_KEYS` & `parseLeaderDirectives`)
  // =========================================================================
  {
    check(
      ALLOWED_LEADER_VOTE_KEYS.has('send_gift') && ALLOWED_LEADER_VOTE_KEYS.has('call_allies'),
      'ALLOWED_LEADER_VOTE_KEYS allowlists send_gift and call_allies for Leader LLM',
    );
    check(
      VALID_DIPLOMATIC_GIFT_RESOURCES.length === 5 &&
        LEADER_GIFT_MAX_QTY.silver === 40 &&
        LEADER_GIFT_MAX_QTY.meal === 12 &&
        LEADER_GIFT_MAX_QTY.medicine === 4 &&
        LEADER_GIFT_MAX_QTY.steel === 20 &&
        LEADER_GIFT_MAX_QTY.wood === 25 &&
        LEADER_GIFT_MIN_RESERVES.silver === 80 &&
        LEADER_GIFT_MIN_RESERVES.meal === 15 &&
        LEADER_GIFT_MIN_RESERVES.medicine === 3 &&
        LEADER_GIFT_MIN_RESERVES.steel === 35 &&
        LEADER_GIFT_MIN_RESERVES.wood === 40,
      'Exported gift caps and safe post-gift reserve floors match spec',
    );

    // Valid send_gift & call_allies payloads parse cleanly and normalize kind
    const validGift = parseLeaderDirectives({
      send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'silver', qty: 30 },
    });
    check(
      validGift?.send_gift?.kind === 'send_gift' &&
        validGift.send_gift.factionId === 'outlander_union' &&
        validGift.send_gift.resource === 'silver' &&
        validGift.send_gift.qty === 30,
      'parseLeaderDirectives accepts valid send_gift payload',
    );

    const validAllies = parseLeaderDirectives({
      call_allies: { kind: 'call_allies', factionId: 'starfarer_guild' },
    });
    check(
      validAllies?.call_allies?.kind === 'call_allies' &&
        validAllies.call_allies.factionId === 'starfarer_guild',
      'parseLeaderDirectives accepts valid call_allies payload',
    );

    // Reject malicious / pirate / over-cap / non-positive / fractional / secret / extra-key payloads
    const secret = 'sk-proj-w25DiplomacySecret123456';
    const badPayloads: Array<[string, Record<string, unknown>]> = [
      ['pirate send_gift', { send_gift: { kind: 'send_gift', factionId: 'bloodclaw_pirates', resource: 'silver', qty: 10 } }],
      ['mech send_gift', { send_gift: { kind: 'send_gift', factionId: 'mechanoid_hive', resource: 'steel', qty: 10 } }],
      ['over-cap silver', { send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'silver', qty: 41 } }],
      ['over-cap meal', { send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'meal', qty: 13 } }],
      ['over-cap medicine', { send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'medicine', qty: 5 } }],
      ['over-cap steel', { send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'steel', qty: 21 } }],
      ['over-cap wood', { send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'wood', qty: 26 } }],
      ['zero qty freebie', { send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'silver', qty: 0 } }],
      ['negative qty', { send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'silver', qty: -5 } }],
      ['fractional qty', { send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'silver', qty: 4.5 } }],
      ['disallowed resource stone', { send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'stone', qty: 5 } }],
      ['wrong kind', { send_gift: { kind: 'cheat', factionId: 'outlander_union', resource: 'silver', qty: 10 } }],
      ['extra field', { send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'silver', qty: 10, free: true } }],
      ['secret in send_gift factionId', { send_gift: { kind: 'send_gift', factionId: secret, resource: 'silver', qty: 10 } }],
      ['pirate call_allies', { call_allies: { kind: 'call_allies', factionId: 'bloodclaw_pirates' } }],
      ['mech call_allies', { call_allies: { kind: 'call_allies', factionId: 'mechanoid_hive' } }],
      ['wrong kind call_allies', { call_allies: { kind: 'raid', factionId: 'outlander_union' } }],
      ['extra field call_allies', { call_allies: { kind: 'call_allies', factionId: 'outlander_union', count: 99 } }],
      ['secret in call_allies factionId', { call_allies: { kind: 'call_allies', factionId: secret } }],
      ['traversal call_allies', { call_allies: { kind: 'call_allies', factionId: '../admin' } }],
    ];
    for (const [label, payload] of badPayloads) {
      const parsed = parseLeaderDirectives(payload, secret);
      check(
        parsed?.send_gift === undefined && parsed?.call_allies === undefined,
        `parseLeaderDirectives strictly rejects invalid payload: ${label}`,
      );
    }
  }

  // =========================================================================
  // 3. Safe Execution & Rejection of `send_gift` (Safe Reserves, Pirate Block, Zero Freebies)
  // =========================================================================
  {
    const s = makeDiplomacyColony(250305);
    const outlander = s.factions!.find(f => f.id === 'outlander_union')!;
    const guild = s.factions!.find(f => f.id === 'starfarer_guild')!;
    const pirate = s.factions!.find(f => f.id === 'bloodclaw_pirates')!;
    outlander.goodwill = 25;
    guild.goodwill = 30;
    pirate.goodwill = -65;

    // 3a. Unsafe post-gift reserves rejected for ALL 5 resources with ZERO deduction!
    const reserveTests: Array<{
      resource: 'silver' | 'meal' | 'medicine' | 'steel' | 'wood';
      stock: number;
      qty: number;
    }> = [
      { resource: 'silver', stock: 95, qty: 20 }, // 95 - 20 = 75 < 80
      { resource: 'meal', stock: 24, qty: 10 }, // 24 - 10 = 14 < 15
      { resource: 'medicine', stock: 5, qty: 3 }, // 5 - 3 = 2 < 3
      { resource: 'steel', stock: 50, qty: 16 }, // 50 - 16 = 34 < 35
      { resource: 'wood', stock: 55, qty: 16 }, // 55 - 16 = 39 < 40
    ];
    for (const rt of reserveTests) {
      s.resources[rt.resource] = rt.stock;
      const gwBefore = outlander.goodwill;
      const out = applyCivDirectives(s, {
        send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: rt.resource, qty: rt.qty },
      });
      check(
        !out.ok &&
          out.applied.length === 0 &&
          out.rejected.length > 0 &&
          s.resources[rt.resource] === rt.stock &&
          outlander.goodwill === gwBefore,
        `Unsafe post-gift ${rt.resource} reserve (${rt.stock} - ${rt.qty}) rejected with ZERO debit`,
      );
    }

    // 3b. Direct applyCivDirectives pirate & dynamic pirate rejection with ZERO debit
    s.resources.silver = 220;
    const pirateOut = applyCivDirectives(s, {
      send_gift: { kind: 'send_gift', factionId: 'bloodclaw_pirates', resource: 'silver', qty: 20 },
    });
    check(
      !pirateOut.ok && s.resources.silver === 220 && pirate.goodwill === -65,
      'applyCivDirectives refuses pirate send_gift with ZERO resource debit',
    );

    // 3c. Over-cap direct call rejected even if resources are huge
    s.resources.silver = 500;
    const overCapOut = applyCivDirectives(s, {
      send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'silver', qty: 50 },
    });
    check(
      !overCapOut.ok && s.resources.silver === 500 && outlander.goodwill === 25,
      'applyCivDirectives refuses over-cap send_gift (> 40 silver) with ZERO debit',
    );

    // 3d. Safe valid send_gift executes dispatchDiplomaticGift honestly!
    s.resources.silver = 120; // 120 - 40 = 80 (exact safe reserve floor!)
    const okGift = applyCivDirectives(s, {
      send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'silver', qty: 40 },
    });
    check(
      okGift.ok &&
        okGift.giftSent === 'outlander_union:silver:40' &&
        okGift.applied.includes('send_gift:outlander_union:silver:40') &&
        s.resources.silver === 80 &&
        outlander.goodwill === 33,
      `Valid send_gift deducts exact 40 silver (120->80) and raises goodwill 25->33 (got gw=${outlander.goodwill})`,
    );
    check(
      Boolean(getCivDirectives(s)?.lastGiftOutcome?.includes('Outlander Union')),
      'getCivDirectives records clean human lastGiftOutcome',
    );
    const leaderBubble = s.pawns[0].speechBubble?.text ?? '';
    check(
      leaderBubble.length > 0 && !RAW_FACTION_SLUG_RE.test(leaderBubble),
      `Leader gift speech bubble is clean English with zero raw faction slugs ("${leaderBubble}")`,
    );

    // 3e. Same-day cooldown to same faction rejected with zero debit, while another faction works
    s.resources.silver = 200;
    const dupDay = applyCivDirectives(s, {
      send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'silver', qty: 20 },
    });
    check(
      !dupDay.ok && s.resources.silver === 200 && outlander.goodwill === 33,
      'Same-day repeat send_gift to same faction blocked by cooldown with zero debit',
    );

    s.resources.meal = 27; // 27 - 12 = 15 (exact safe meal reserve floor!)
    const mealGift = applyCivDirectives(s, {
      send_gift: { kind: 'send_gift', factionId: 'starfarer_guild', resource: 'meal', qty: 12 },
    });
    check(
      mealGift.ok && s.resources.meal === 15 && guild.goodwill > 30,
      `Valid meal gift to Starfarer Guild deducts exact 12 meals (27->15) and raises goodwill (${guild.goodwill})`,
    );

    // Advance >= 1 day cooldown and confirm send_gift unlocks again
    s.day += DIPLOMATIC_GIFT_COOLDOWN_DAYS;
    s.gameTime += DIPLOMATIC_GIFT_COOLDOWN_DAYS * 120;
    s.resources.medicine = 7; // 7 - 4 = 3 (exact safe medicine floor!)
    const medGift = applyCivDirectives(s, {
      send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'medicine', qty: 4 },
    });
    check(
      medGift.ok && s.resources.medicine === 3 && outlander.goodwill > 33,
      'Valid medicine gift after cooldown deducts exact 4 medicine (7->3) and raises goodwill',
    );
  }

  // =========================================================================
  // 4. Safe Execution & Rejection of `call_allies` (Active Raid Only, Goodwill >= 65, Pirate/Truce Blocked)
  // =========================================================================
  {
    const s = makeDiplomacyColony(250310);
    const outlander = s.factions!.find(f => f.id === 'outlander_union')!;
    const guild = s.factions!.find(f => f.id === 'starfarer_guild')!;
    outlander.goodwill = 80;
    guild.goodwill = 64; // below 65!

    // 4a. Peaceful map (no raid) -> strictly rejected with ZERO goodwill spent & ZERO rangers
    const peaceCall = applyCivDirectives(s, {
      call_allies: { kind: 'call_allies', factionId: 'outlander_union' },
    });
    check(
      !peaceCall.ok &&
        outlander.goodwill === 80 &&
        s.pawns.filter(isAlliedRanger).length === 0,
      'call_allies strictly rejected when no raid is active (zero goodwill spent)',
    );

    // 4b. Withdrawing tribute raider ONLY -> strictly rejected (Suite 13 invariant!)
    addRaider(s, 'w25-truce-raider', 36.5, 20.5, { withdrawingTribute: true });
    const truceCall = applyCivDirectives(s, {
      call_allies: { kind: 'call_allies', factionId: 'outlander_union' },
    });
    check(
      !truceCall.ok &&
        outlander.goodwill === 80 &&
        s.pawns.filter(isAlliedRanger).length === 0,
      'call_allies ignores withdrawing tribute raiders (zero goodwill spent)',
    );

    // 4c. Active non-withdrawing raid: reject pirate & goodwill < 65, then execute valid ally >= 65!
    s.pawns = s.pawns.filter(p => p.faction !== 'raider');
    addRaider(s, 'w25-active-raider-1', 36.5, 20.5);
    addRaider(s, 'w25-active-raider-2', 37.5, 21.5);

    const pirateCall = applyCivDirectives(s, {
      call_allies: { kind: 'call_allies', factionId: 'bloodclaw_pirates' },
    });
    check(
      !pirateCall.ok && s.pawns.filter(isAlliedRanger).length === 0,
      'call_allies rejects pirate faction even during active raid',
    );

    const lowGwCall = applyCivDirectives(s, {
      call_allies: { kind: 'call_allies', factionId: 'starfarer_guild' },
    });
    check(
      !lowGwCall.ok && guild.goodwill === 64 && s.pawns.filter(isAlliedRanger).length === 0,
      'call_allies rejects ally with goodwill < 65 even during active raid',
    );

    // Also verify non-emergency directives (like send_gift) remain blocked during an active raid!
    const silverBeforeRaid = s.resources.silver;
    const validCall = applyCivDirectives(s, {
      send_gift: { kind: 'send_gift', factionId: 'starfarer_guild', resource: 'silver', qty: 20 },
      call_allies: { kind: 'call_allies', factionId: 'outlander_union' },
    });
    check(
      validCall.ok &&
        validCall.alliesCalled === 'outlander_union' &&
        validCall.applied.includes('call_allies:outlander_union') &&
        !validCall.applied.some(a => a.startsWith('send_gift:')) &&
        validCall.rejected.length >= 1 &&
        s.resources.silver === silverBeforeRaid &&
        outlander.goodwill === 80 - ALLIED_AID_GOODWILL_COST &&
        s.pawns.filter(isAlliedRanger).length === ALLIED_RANGER_SQUAD_SIZE,
      `During active raid, call_allies spawns ${ALLIED_RANGER_SQUAD_SIZE} Allied Rangers (-${ALLIED_AID_GOODWILL_COST} goodwill) while blocking peaceful send_gift`,
    );
    check(
      Boolean(getCivDirectives(s)?.lastAlliesOutcome?.includes('Outlander Union')),
      'getCivDirectives records clean human lastAlliesOutcome',
    );
    const aidBubble = s.pawns[0].speechBubble?.text ?? '';
    check(
      aidBubble.length > 0 && !RAW_FACTION_SLUG_RE.test(aidBubble),
      `Leader call_allies speech bubble is clean English with zero raw faction slugs ("${aidBubble}")`,
    );

    // 4d. Double-summon during same raid strictly blocked!
    guild.goodwill = 90;
    const dupRaidCall = applyCivDirectives(s, {
      call_allies: { kind: 'call_allies', factionId: 'starfarer_guild' },
    });
    check(
      !dupRaidCall.ok &&
        guild.goodwill === 90 &&
        s.pawns.filter(isAlliedRanger).length === ALLIED_RANGER_SQUAD_SIZE,
      'Double call_allies during the same raid is strictly blocked',
    );

    // 4e. Manual mode blocks BOTH send_gift and call_allies
    s.living = undefined;
    s.pawns = s.pawns.filter(p => !isAlliedRanger(p));
    const manualCall = applyCivDirectives(s, {
      call_allies: { kind: 'call_allies', factionId: 'starfarer_guild' },
    });
    check(
      !manualCall.ok && guild.goodwill === 90 && s.pawns.filter(isAlliedRanger).length === 0,
      'Manual mode (Autopilot off) strictly blocks call_allies',
    );
  }

  // =========================================================================
  // 5. Full Council Flow: Crew Isolation, Suite 149 Substring, Suite 108 Zero Mutation & Zero Secret Leaks
  // =========================================================================
  {
    const s = makeDiplomacyColony(250320);
    const outlander = s.factions!.find(f => f.id === 'outlander_union')!;
    outlander.goodwill = 75;
    s.pawns[0].worn = { id: 'c-w25', maker: 'x', madeFor: 'x', tint: '#555', condition: 35, pattern: 'coat' };

    const workBrief = briefFor(s);
    const crewProfiles = crewFor(s, workBrief);
    check(workBrief.options.length >= 2 && crewProfiles.length >= 2, 'Council brief has >= 2 work options and crew profiles');

    const secret = 'sk-proj-w25UltraSecretKey987654321';
    const poisonedCtx = adviserContext(s);
    poisonedCtx.alliedAidFactions = ['outlander_union', `bad_${secret}`, 'bloodclaw_pirates'];

    // Test BOTH Crew attempts to emit `send_gift` and `call_allies` -> MUST be strictly rejected!
    for (const [directiveName, badCrewPayload] of [
      ['send_gift', { choice: 0, reason: 'Ready for shift.', send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'silver', qty: 20 } }],
      ['call_allies', { choice: 0, reason: 'Ready for shift.', call_allies: { kind: 'call_allies', factionId: 'outlander_union' } }],
    ] as const) {
      const saveBefore = exportCurrentProgress(s);
      let leaderPrompt = '';
      let leaderInstr = '';
      let crewInstr = '';

      const vote = await requestCouncilAdvice(
        {
          provider: 'openai',
          leaderModel: 'gpt-5.4-mini',
          crewModel: 'gpt-4o-mini',
          civContext: poisonedCtx,
          secretToBlock: secret,
        },
        workBrief,
        crewProfiles,
        async req => {
          if (req.role === 'leader') {
            leaderPrompt = req.prompt;
            leaderInstr = req.instructions;
            return JSON.stringify({
              choice: 0,
              reason: 'Build goodwill with Outlander Union while keeping safe reserves.',
              send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'silver', qty: 25 },
              strategic_note: 'Cultivate frontier alliance and repair tattered coats.',
            });
          }
          crewInstr = req.instructions;
          return JSON.stringify(badCrewPayload);
        },
      );

      check(
        leaderPrompt.includes('"tatteredGear":1') &&
          leaderPrompt.includes('"alliedAidFactions":["outlander_union"]') &&
          !leaderPrompt.includes('bloodclaw_pirates') &&
          !leaderPrompt.includes(secret),
        `Leader prompt surfaces sanitized tatteredGear & alliedAidFactions and scrubs secrets/pirates (${directiveName})`,
      );
      check(
        leaderInstr.includes('"send_gift"') && leaderInstr.includes('"call_allies"'),
        `Leader instructions advertise send_gift and call_allies (${directiveName})`,
      );
      check(
        crewInstr.includes('never emit colony-wide district or quota directives'),
        `Crew instructions preserve exact Suite 149 isolation substring (${directiveName})`,
      );
      check(
        vote.directives?.send_gift?.factionId === 'outlander_union' &&
          vote.directives.send_gift.qty === 25 &&
          vote.memberFailed === true,
        `Leader send_gift parsed cleanly while Crew attempt to emit ${directiveName} is strictly blocked`,
      );
      check(
        exportCurrentProgress(s) === saveBefore,
        `Suite 108 invariant: unexecuted council advice (${directiveName}) causes ZERO state mutation`,
      );
    }

    // Execute Leader advice via acceptLiveAdviceResult and verify honest debit + zero secret leaks!
    const silverBefore = s.resources.silver;
    const gwBefore = outlander.goodwill;
    const res = acceptLiveAdviceResult(s, workBrief, 0, 'Send goodwill gift with safe reserves.', 0, {
      provider: 'openai',
      leaderModel: 'gpt-5.4-mini',
      crewModel: 'gpt-4o-mini',
      crewFallback: true,
      directives: {
        send_gift: { kind: 'send_gift', factionId: 'outlander_union', resource: 'silver', qty: 25 },
      },
      secrets: [secret],
    });
    check(
      res.ok && s.resources.silver === silverBefore - 25 && outlander.goodwill === gwBefore + 5,
      `acceptLiveAdviceResult executes send_gift honestly (silver ${silverBefore}->${s.resources.silver}, gw ${gwBefore}->${outlander.goodwill})`,
    );

    const feedJson = JSON.stringify(getCouncilFeed(s));
    const saveJson = exportCurrentProgress(s);
    check(
      !feedJson.includes(secret) && !saveJson.includes(secret),
      'Zero API key/secret leaks in council feed or exported colony save',
    );

    clearAdvice(s);
    clearCouncilFeed(s);
  }

  return {
    assertions,
    detail:
      'Wave 25 Leader LLM Diplomacy Directives (send_gift, call_allies) & Gear Maintenance Telemetry: read-only tatteredGear/alliedAidFactions telemetry (<=1600 early / <=1650 stressed, zero PII/mutation), strict allowlisted parser & safe-reserve/active-raid execution, pirate/unsafe-reserve/no-raid/truce/manual rejection, Crew isolation (Suite 149 substring preserved), and Suite 108 zero unexecuted mutation & zero secret leaks',
  };
}
