import {
  acceptLiveAdviceResult,
  adviserContext,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCouncilFeed,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import {
  hasIndoorSupplyDepot,
  inspectAutopilotShipHull,
  stepCivilizationArchitect,
} from '../src/game/ai/neighborhood';
import { setPolicy } from '../src/game/ai/projects';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import {
  applyToolAtTile,
  computePawnCombatArmor,
  craftHelmet,
  equipColonistHelmet,
  getModularShipChecklist,
  startShipLaunch,
} from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState, Structure, StructureType } from '../src/game/types';
import { registerAutonomousCity, type CityOfficial } from '../src/game/world/geopoliticsLegacy17';
import {
  awardFrontierRelic,
  generateArtisanContract,
  stepRegionalMarketCycle,
} from '../src/game/world/livingWorld';

function makeMayorOfficial(id: string, name: string): CityOfficial {
  return {
    id,
    name,
    title: 'mayor',
    trait: 'mercantile',
    approval: 78,
    tenureDays: 14,
  };
}

function buildBoxRoom(
  s: GameState,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor',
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

function finishBlueprints(s: GameState, builderId: string): StructureType[] {
  const built: StructureType[] = [];
  for (const row of s.tiles) {
    for (const t of row) {
      if (!t.blueprint) continue;
      const st = t.blueprint.structure;
      t.blueprint = null;
      if (st === 'wood_floor' || st === 'stone_floor') {
        t.terrain = st;
      } else {
        const hp = STRUCTURES[st].maxHp;
        t.structure = {
          type: st,
          hp,
          maxHp: hp,
          history: { id: `w23-h-${built.length}-${t.x}-${t.y}`, builtDay: s.day, builtById: builderId },
        };
      }
      built.push(st);
    }
  }
  markGridDirty(s);
  return built;
}

function makeMatureStarshipColony(
  seed = 230401,
  crewCount = 4,
  withCoreDistricts = true,
): GameState {
  const s = runWithClock({ rng: seed, sequence: 96000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 23 Starship ${seed}`,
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

  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead);
  while (crew.length < crewCount) {
    const used = new Set(crew.map(p => p.name));
    crew.push(createColonist(30 + (crew.length % 4), 24, crew.length, 'rifle', used));
  }
  s.pawns = crew.slice(0, crewCount);
  const { x, y } = s.landing!;

  Object.assign(s, {
    day: 16,
    hour: 11,
    season: 'spring',
    gameTime: 1920,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e6,
    weather: { type: 'clear', endsAt: 1e6 },
    raidsDefeated: 3,
    batteryCharge: 1200,
  });
  if (s.stats) s.stats.raidersDefeated = 3;
  s.relationships = {};
  Object.assign(s.resources, {
    wood: 500,
    steel: 600,
    stone: 260,
    meal: crewCount * 6,
    raw_food: crewCount * 4,
    medicine: 14,
    silver: 320,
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

  const place = (dx: number, dy: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
  };

  place(0, 0, 'campfire');
  place(2, 1, 'table');
  place(-2, 1, 'research_bench');
  place(-3, -2, 'solar_panel');
  place(-1, -2, 'solar_panel');
  place(1, -2, 'battery');
  place(3, -2, 'battery');
  s.tiles[y + 3][x - 1].zone = 'stockpile';
  for (let i = 0; i < 4; i++) {
    s.tiles[y + 3][x + 2 + i].zone = 'grow';
  }

  // Sheltered dorms for all colonists
  const dorm = ROOM_PREFABS.find(p => p.id === 'dorm_3bed')!;
  const dormsNeeded = Math.ceil(crewCount / 3);
  for (let d = 0; d < dormsNeeded; d++) {
    const ox = -14 + d * 6;
    const oy = -10;
    for (const c of dorm.cells) {
      const tx = x + ox + c.dx;
      const ty = y + oy + c.dy;
      const hp = STRUCTURES[c.structure].maxHp;
      s.tiles[ty][tx].structure = { type: c.structure as Structure['type'], hp, maxHp: hp };
    }
  }

  if (withCoreDistricts) {
    // Core Production Hall (6x5 with forge + mill)
    buildBoxRoom(s, x - 14, y - 3, 6, 5, 'wood_wall', 'wood_floor');
    place(-13, -2, 'forge');
    place(-11, -2, 'mill');
    place(-12, -1, 'stove');

    // Core Social Venue (Frontier Tavern 5x4)
    buildBoxRoom(s, x - 14, y + 3, 5, 4, 'wood_wall', 'wood_floor');
    place(-12, 4, 'tavern_bar');

    // Core Indoor Supply & Armory Depot (5x4 with 2 shelves + indoor stockpile)
    buildBoxRoom(s, x - 8, y + 3, 5, 4, 'wood_wall', 'wood_floor');
    place(-7, 4, 'shelf');
    place(-6, 4, 'shelf');
    s.tiles[y + 5][x - 7].zone = 'stockpile';
  }

  const names = [
    'CaptainRhea',
    'EngineerBram',
    'PilotNora',
    'MedicVoss',
    'SmithTaro',
    'ScoutLyra',
    'ChefGale',
    'GuardKip',
  ];
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      id: `w23-pawn-${i + 1}`,
      name: names[i % names.length],
      age: 26 + i * 2,
      isYouth: false,
      x: x + (i % 3) - 1 + 0.5,
      y: y + Math.floor(i / 3) + 1.5,
      food: 95,
      rest: 95,
      joy: 85,
      mood: 82,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      carrying: null,
      mentalBreakUntil: 0,
      weapon: 'rifle',
      hasArmor: true,
      worn: undefined,
      workGear: undefined,
      helmet: undefined,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      speechBubble: null,
    });
    p.roles = {
      doctor: i === 3,
      builder: true,
      hauler: true,
      researcher: i === 1,
      grower: true,
      cook: true,
      miner: true,
    };
    p.priorities = {
      doctor: i === 3 ? 1 : 0,
      builder: 1,
      hauler: 2,
      researcher: i === 1 ? 1 : 2,
      grower: 2,
      cook: 2,
      miner: 2,
    };
    p.skills.construction = 8;
    p.skills.cooking = 6;
    p.skills.growing = 6;
    p.skills.intellectual = 7;
    delete p.aim;
  }

  s.research.unlocked.electricity = true;
  s.research.unlocked.stonecutting = true;
  s.research.unlocked.armory = true;
  s.research.unlocked.precision_turrets = true;
  s.research.unlocked.starship = true;
  markGridDirty(s);
  return s;
}

export async function runWave23ShipAutopilotLlmTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave23ShipAutopilotLlm] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. Late-Game Autopilot Modular Starship Gates (Tech, Halls, Reserves, Raid, Policy)
  // =========================================================================
  {
    // 1A. Day 1-14 untouched: starship locked -> ZERO ship blueprints placed
    const day6 = makeMatureStarshipColony(230402, 4, true);
    day6.day = 6;
    day6.research.unlocked.starship = false;
    activateAutopilot(day6);
    stepCivilizationArchitect(day6);
    const day6ShipBps = getColonyIndex(day6).blueprints.filter(t =>
      ['ship_reactor', 'ship_beam', 'ship_engine', 'ship_ai_core', 'ship_casket'].includes(
        t.blueprint?.structure ?? '',
      ),
    );
    check(
      day6ShipBps.length === 0,
      'Day 1-14 colony with starship locked places ZERO modular starship blueprints',
    );
    stopAutopilot(day6);

    // 1B. Core districts missing -> yields cleanly (preserves civArchitectBiomes18 milestone yield!)
    const noDistricts = makeMatureStarshipColony(230403, 4, false);
    activateAutopilot(noDistricts);
    const noDistActed = stepCivilizationArchitect(noDistricts);
    check(
      !hasIndoorSupplyDepot(noDistricts) &&
        !noDistActed &&
        getColonyIndex(noDistricts).blueprints.length === 0,
      'Without core production/social/depot halls, Autopilot yields cleanly and places ZERO ship blueprints',
    );
    stopAutopilot(noDistricts);

    // 1C. Low reserves gate (steel < 80, wood < 60, stone < 40) blocks starship placement
    for (const [label, patch] of [
      ['steel < 80', { steel: 75, wood: 200, stone: 100 }],
      ['wood < 60', { steel: 200, wood: 55, stone: 100 }],
      ['stone < 40', { steel: 200, wood: 200, stone: 35 }],
    ] as const) {
      const low = makeMatureStarshipColony(230404, 4, true);
      Object.assign(low.resources, patch);
      const resBefore = JSON.stringify(low.resources);
      activateAutopilot(low);
      const acted = stepCivilizationArchitect(low);
      check(
        !acted &&
          getColonyIndex(low).blueprints.length === 0 &&
          JSON.stringify(low.resources) === resBefore,
        `Strong reserve gate blocks ship assembly when ${label} with zero debit`,
      );
      stopAutopilot(low);
    }

    // 1D. Active raid blocks ship assembly with zero debit
    const raidState = makeMatureStarshipColony(230405, 4, true);
    raidState.defense = {
      active: true,
      startedAt: raidState.gameTime,
      raidersTotal: 3,
      edge: 'north',
    } as GameState['defense'];
    const raidResBefore = JSON.stringify(raidState.resources);
    activateAutopilot(raidState);
    const raidActed = stepCivilizationArchitect(raidState);
    check(
      !raidActed &&
        getColonyIndex(raidState).blueprints.length === 0 &&
        JSON.stringify(raidState.resources) === raidResBefore,
      'Active raid blocks modular starship assembly with zero debit',
    );
    stopAutopilot(raidState);

    // 1E. Manual policy blocks autonomous modular starship assembly
    const manualState = makeMatureStarshipColony(230406, 4, true);
    activateAutopilot(manualState);
    setPolicy(manualState, { mode: 'manual' });
    const manualActed = stepCivilizationArchitect(manualState);
    check(
      !manualActed && getColonyIndex(manualState).blueprints.length === 0,
      'Manual autonomy policy blocks modular starship assembly',
    );
    stopAutopilot(manualState);
  }

  // =========================================================================
  // 2. Step-by-Step Connected Modular Starship Assembly (Real Costs, Launch Ready)
  // =========================================================================
  {
    const s = makeMatureStarshipColony(230410, 4, true);
    activateAutopilot(s);
    const builderId = s.pawns[0].id;
    const placedSequence: StructureType[] = [];

    for (let step = 0; step < 12 && !inspectAutopilotShipHull(s).ready; step++) {
      // Keep healthy late-game reserves while still measuring exact per-step resource debit!
      if (s.resources.steel < 140) s.resources.steel = 220;
      if (s.resources.wood < 100) s.resources.wood = 160;
      if (s.resources.stone < 80) s.resources.stone = 100;

      const beforeSteel = s.resources.steel;
      const beforeWood = s.resources.wood;
      const beforeStone = s.resources.stone;

      s.gameTime += 5;
      const acted = stepCivilizationArchitect(s);
      if (!acted) break;

      const bps = getColonyIndex(s).blueprints;
      check(bps.length === 1, `Step ${step + 1} places exactly 1 ship module blueprint (got ${bps.length})`);
      const bp = bps[0].blueprint!;
      const def = STRUCTURES[bp.structure];
      const expectedSteel = def.cost.steel ?? 0;
      const expectedWood = def.cost.wood ?? 0;
      const expectedStone = def.cost.stone ?? 0;

      check(
        beforeSteel - s.resources.steel === expectedSteel &&
          beforeWood - s.resources.wood === expectedWood &&
          beforeStone - s.resources.stone === expectedStone,
        `Step ${step + 1} (${bp.structure}) debits exact real cost (${expectedSteel}s/${expectedWood}w/${expectedStone}st, ZERO freebies)`,
      );

      placedSequence.push(bp.structure);
      finishBlueprints(s, builderId);
      // Let stepCivilizationArchitect mark ledger.active complete on next tick
      s.gameTime += 1;
      stepCivilizationArchitect(s);
    }

    check(
      placedSequence.length === 10 &&
        placedSequence[0] === 'ship_reactor' &&
        placedSequence[1] === 'ship_beam' &&
        placedSequence[2] === 'ship_beam' &&
        placedSequence[3] === 'ship_engine' &&
        placedSequence[4] === 'ship_engine' &&
        placedSequence[5] === 'ship_ai_core' &&
        placedSequence.slice(6).every(t => t === 'ship_casket'),
      `Autopilot assembles ship in strict order: reactor -> 2 beams -> 2 engines -> 1 AI core -> 4 caskets (got ${placedSequence.join(', ')})`,
    );

    const checklist = getModularShipChecklist(s);
    const hull = inspectAutopilotShipHull(s);
    check(
      checklist.hasReactor &&
        checklist.connectedBeams >= 2 &&
        checklist.connectedEngines >= 2 &&
        checklist.connectedAiCores >= 1 &&
        checklist.connectedCaskets === 4 &&
        checklist.detachedModules === 0 &&
        checklist.hullComplete &&
        hull.ready,
      `Connected Modular Starship passes getModularShipChecklist & inspectAutopilotShipHull (beams=${checklist.connectedBeams}, engines=${checklist.connectedEngines}, ai=${checklist.connectedAiCores}, caskets=${checklist.connectedCaskets}, detached=${checklist.detachedModules})`,
    );

    // Reactor hatch stays open & walkable so a colonist can physically board & start launch!
    const anchor = hull.anchor!;
    const openHatch = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]
      .map(([dx, dy]) => s.tiles[anchor.y + dy]?.[anchor.x + dx])
      .find(t => t && !t.structure && !t.blueprint && t.terrain !== 'water');
    check(Boolean(openHatch), 'At least one orthogonal boarding hatch beside ship_reactor remains open & walkable');
    s.pawns[0].x = openHatch!.x + 0.5;
    s.pawns[0].y = openHatch!.y + 0.5;
    check(
      startShipLaunch(s) === true && s.shipLaunch.active === true,
      'Autopilot-assembled Modular Starship is genuinely launch-ready via startShipLaunch(s)',
    );
    s.shipLaunch.active = false;

    // Extra call after completion places ZERO redundant ship modules!
    s.resources.steel = 400;
    s.resources.wood = 300;
    s.resources.stone = 200;
    s.gameTime += 10;
    stepCivilizationArchitect(s);
    const extraShipBps = getColonyIndex(s).blueprints.filter(t =>
      ['ship_reactor', 'ship_beam', 'ship_engine', 'ship_ai_core', 'ship_casket'].includes(
        t.blueprint?.structure ?? '',
      ),
    );
    check(extraShipBps.length === 0, 'Once ship hull is complete, Autopilot places ZERO redundant ship parts');
    stopAutopilot(s);
  }

  // =========================================================================
  // 3. Casket Cap (up to 6 for 8-colonist colony) & Player Cancellation Veto
  // =========================================================================
  {
    const big = makeMatureStarshipColony(230415, 8, true);
    const bigHull = inspectAutopilotShipHull(big);
    check(bigHull.requiredCaskets === 6, `8-colonist colony caps requiredCaskets at 6 (got ${bigHull.requiredCaskets})`);

    activateAutopilot(big);
    const placed = stepCivilizationArchitect(big);
    const bpTile = getColonyIndex(big).blueprints[0];
    check(placed && bpTile?.blueprint?.structure === 'ship_reactor', '8-colonist colony stages ship_reactor first');
    const steelAfterPlace = big.resources.steel;
    // Player cancels the Autopilot ship_reactor blueprint -> full refund + veto honored!
    check(
      applyToolAtTile(big, bpTile.x, bpTile.y, { category: 'orders', action: 'cancel' }, true),
      'Player cancels ship_reactor blueprint cleanly',
    );
    check(
      big.resources.steel === steelAfterPlace + (STRUCTURES.ship_reactor.cost.steel ?? 0),
      'Cancelling ship_reactor refunds exact steel cost',
    );
    big.gameTime += 5;
    stepCivilizationArchitect(big); // detects player cancellation -> vetoes ship_reactor
    big.gameTime += 5;
    const reordered = stepCivilizationArchitect(big);
    check(
      !reordered &&
        !getColonyIndex(big).blueprints.some(t => t.blueprint?.structure === 'ship_reactor'),
      'Autopilot honors player cancellation and does NOT re-order vetoed ship_reactor',
    );
    stopAutopilot(big);
  }

  // =========================================================================
  // 4. Leader LLM Armor, Helmets & Conditional ShipHull Telemetry + <=1650 Brief
  // =========================================================================
  {
    // 4A. Fresh early-game colony: zero mutation, shipHull omitted, <= 1600 chars, zero PII
    const early = makeMatureStarshipColony(230420, 4, true);
    early.day = 5;
    early.research.unlocked.starship = false;
    early.helmetStash = undefined;
    for (const p of early.pawns) {
      p.hasArmor = false;
      p.worn = undefined;
      p.workGear = undefined;
      p.helmet = undefined;
    }
    markGridDirty(early);
    startHandsFree(early);
    early.autonomy!.nextCheck = 1e6;

    const snapBefore = exportCurrentProgress(early);
    const earlyCtx = adviserContext(early);
    const earlyBrief = buildColonyBrief(early);
    const snapAfter = exportCurrentProgress(early);

    check(snapAfter === snapBefore, 'adviserContext & buildColonyBrief are strictly read-only (zero save mutation)');
    check(
      earlyCtx.shipHull === undefined && earlyBrief.civ.shipHull === undefined,
      'Early-game adviserContext & buildColonyBrief omit shipHull when starship is locked and no ship tiles exist',
    );
    check(
      earlyCtx.depot.armorAvgPct === 0 && earlyCtx.depot.helmetsCount === 0,
      `Unarmored colony reports armorAvgPct=0 and helmetsCount=0 (got ${JSON.stringify(earlyCtx.depot)})`,
    );
    const earlyJson = JSON.stringify(earlyBrief);
    check(
      earlyJson.length <= 1600,
      `Early-game buildColonyBrief stays ultra-compact <= 1600 chars (${earlyJson.length} chars)`,
    );
    for (const p of early.pawns) {
      check(!earlyJson.includes(p.name) && !earlyJson.includes(p.id), `Early brief leaks ZERO PII (${p.name})`);
    }

    // 4B. Craft real helmets into helmetStash & equip onto colonist -> verify armorAvgPct & helmetsCount
    early.resources.steel = 120;
    early.resources.wood = 80;
    early.research.unlocked.armory = true;
    const h1 = craftHelmet(early, 'steel_helmet', early.pawns[0].id);
    const h2 = craftHelmet(early, 'flak_helmet', early.pawns[0].id);
    check(Boolean(h1 && h2), 'Crafted 2 real helmets into state.helmetStash');
    const afterCraftCtx = adviserContext(early);
    check(
      afterCraftCtx.depot.helmetsCount === 2 && afterCraftCtx.depot.armorAvgPct === 0,
      `Before equipping, helmetsCount=2 and armorAvgPct=0 (got helmets=${afterCraftCtx.depot.helmetsCount}, armor=${afterCraftCtx.depot.armorAvgPct})`,
    );

    early.pawns[0].hasArmor = true;
    const eqRes = equipColonistHelmet(early, early.pawns[0].id, h2!.id);
    check(eqRes === true, 'Equipped flak_helmet onto colonist via single-custody equipColonistHelmet');
    const expectedAvg = Math.round(
      early.pawns.reduce((sum, p) => sum + computePawnCombatArmor(early, p).totalArmorPct, 0) /
        early.pawns.length,
    );
    const afterEquipCtx = adviserContext(early);
    check(
      afterEquipCtx.depot.helmetsCount === 1 &&
        afterEquipCtx.depot.armorAvgPct === expectedAvg &&
        afterEquipCtx.depot.armorAvgPct > 0,
      `After equipping flak helmet + flak vest: helmetsCount=1 and armorAvgPct=${afterEquipCtx.depot.armorAvgPct} matches computePawnCombatArmor avg (${expectedAvg})`,
    );

    // 4C. Late-game shipHull telemetry + MAXIMUM STRESS <= 1650 char compaction
    const late = makeMatureStarshipColony(230425, 4, true);
    activateAutopilot(late);
    const bId = late.pawns[0].id;
    // Assemble full connected ship via Autopilot!
    for (let i = 0; i < 12 && !inspectAutopilotShipHull(late).ready; i++) {
      late.resources.steel = Math.max(late.resources.steel, 240);
      late.resources.wood = Math.max(late.resources.wood, 180);
      late.resources.stone = Math.max(late.resources.stone, 120);
      late.gameTime += 5;
      if (!stepCivilizationArchitect(late)) break;
      finishBlueprints(late, bId);
      late.gameTime += 1;
      stepCivilizationArchitect(late);
    }
    craftHelmet(late, 'flak_helmet', bId);
    for (let i = 1; i <= 3; i++) {
      registerAutonomousCity(late, {
        cityId: `echo_w23_city_${i}`,
        cityName: `Starport Bastion ${i}`,
        factionId: 'traders',
        leader: makeMayorOfficial(`off_w23_${i}`, `Mayor Kestrel ${i}`),
        council: [],
        policy: 'open_trade',
        isEchoOrigin: true,
        population: 9 + i,
        reserves: { meals: 70, steel: 110, wood: 140, silver: 220 },
        officialRelations: { colony_home: 45 },
        treaties: ['mutual_trade_pact'],
      });
    }
    stepRegionalMarketCycle(late);
    generateArtisanContract(late, { force: true });
    awardFrontierRelic(late, 'archon_solar_lens');

    const lateSaveBefore = exportCurrentProgress(late);
    const lateCtx = adviserContext(late);
    const lateBrief = buildColonyBrief(late);
    check(exportCurrentProgress(late) === lateSaveBefore, 'Late-game adviserContext & buildColonyBrief cause ZERO mutation');
    check(
      Boolean(
        lateCtx.shipHull &&
          lateCtx.shipHull.reactor === 1 &&
          lateCtx.shipHull.beams >= 2 &&
          lateCtx.shipHull.engines >= 2 &&
          lateCtx.shipHull.aiCores >= 1 &&
          lateCtx.shipHull.caskets === 4 &&
          lateCtx.shipHull.ready === true,
      ),
      `Late-game adviserContext surfaces accurate shipHull telemetry (${JSON.stringify(lateCtx.shipHull)})`,
    );
    const lateJson = JSON.stringify(lateBrief);
    check(
      lateJson.length <= 1650,
      `MAX-STRESS buildColonyBrief (3 Echo cities + market + contract + relic + armor + helmets + shipHull) stays <= 1650 chars (${lateJson.length} chars)`,
    );
    check(
      Boolean(lateBrief.civ.shipHull && lateBrief.civ.shipHull.ready === true && lateBrief.civ.depot),
      'Compacted late-game buildColonyBrief preserves shipHull and depot telemetry',
    );
    for (const p of late.pawns) {
      check(!lateJson.includes(p.name) && !lateJson.includes(p.id), `Late brief leaks ZERO PII (${p.name})`);
    }

    // 4D. Council Security: Suite 108 (zero unexecuted mutation), Suite 149 Crew isolation, zero secret leaks
    late.tiles[late.landing!.y + 3][late.landing!.x + 2].natural = 'crop_rice';
    late.tiles[late.landing!.y + 3][late.landing!.x + 2].cropGrowth = 1;
    late.tiles[late.landing!.y + 3][late.landing!.x + 2].naturalHp = 30;
    late.tiles[late.landing!.y + 4][late.landing!.x + 4].blueprint = {
      structure: 'bed',
      progress: 0,
      workRequired: 2.5,
    };
    markGridDirty(late);

    const workBrief = briefFor(late);
    const crewProfiles = crewFor(late, workBrief);
    check(workBrief.options.length >= 2 && crewProfiles.length >= 2, 'Late-game council brief has >= 2 work options & crew profiles');

    const secret = 'sk-proj-w23StarshipSecret99887766';
    const unexecutedBefore = exportCurrentProgress(late);
    let leaderPrompt = '';
    let crewInstr = '';
    const poisonedCtx = adviserContext(late);
    poisonedCtx.tech.topBottleneck = `token ${secret}`;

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
          return JSON.stringify({
            choice: 0,
            reason: 'Modular starship is launch-ready and defenders are armored.',
            district_focus: 'fortify',
            strategic_note: 'Hold perimeter defenses while preparing launch.',
          });
        }
        crewInstr = req.instructions;
        // Malicious Crew attempts to emit a colony-wide directive -> MUST be rejected!
        return JSON.stringify({
          choice: 0,
          reason: 'Ready on shift.',
          district_focus: 'tavern',
        });
      },
    );

    check(
      leaderPrompt.includes('"shipHull"') &&
        leaderPrompt.includes('"armorAvgPct"') &&
        leaderPrompt.includes('"helmetsCount"'),
      'Leader prompt receives sanitized shipHull, armorAvgPct, and helmetsCount telemetry',
    );
    check(!leaderPrompt.includes(secret), 'Secret is scrubbed before reaching Leader prompt');
    check(
      crewInstr.includes('never emit colony-wide district or quota directives'),
      'Crew instructions preserve exact Suite 149 guardrail substring',
    );
    check(
      vote.directives?.district_focus === 'fortify' && vote.memberFailed === true,
      'Leader directive accepted while Crew attempt to emit colony-wide directive is strictly rejected',
    );
    check(
      exportCurrentProgress(late) === unexecutedBefore,
      'Suite 108 invariant: unexecuted council advice causes ZERO state mutation',
    );

    const applied = acceptLiveAdviceResult(late, workBrief, vote.choice, vote.reason, 0, {
      provider: 'openai',
      leaderModel: 'gpt-5.4-mini',
      crewModel: 'gpt-4o-mini',
      crewFallback: true,
      directives: vote.directives,
      secrets: [secret],
    });
    check(applied.ok, 'acceptLiveAdviceResult executes Leader advice cleanly');
    const feedJson = JSON.stringify(getCouncilFeed(late));
    const saveJson = exportCurrentProgress(late);
    check(
      !feedJson.includes(secret) && !saveJson.includes(secret),
      'Zero secret leaks in council feed or exported colony save',
    );

    clearAdvice(late);
    clearCouncilFeed(late);
    stopAutopilot(late);
  }

  return {
    assertions,
    detail:
      'Wave 23 Modular Starship Autopilot & Leader LLM Telemetry: Day 1-14 untouched, core-hall/reserve/raid/manual gates, strict connected reactor->2 beams->2 engines->1 AI core->caskets (<=6) assembly with exact real material debits & open boarding hatch, player veto honor, read-only armorAvgPct/helmetsCount/conditional shipHull telemetry, <=1650 stressed brief, Suite 149 Crew isolation, and zero secret leaks',
  };
}
