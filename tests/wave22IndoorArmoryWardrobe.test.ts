import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree } from '../src/game/ai/living';
import {
  hasIndoorSupplyDepot,
  stepCivilizationArchitect,
  targetIndoorShelfCount,
} from '../src/game/ai/neighborhood';
import { setPolicy } from '../src/game/ai/projects';
import { getIndoorDepotInventory, stockDeliveryChoice, stepStockDelivery } from '../src/game/ai/stockDelivery';
import { weaponQueue } from '../src/game/ai/weaponOrders';
import {
  ensureAutoSupplyQuotas,
  planSpareWardrobeOrder,
  stepAutoIndustry,
} from '../src/game/autoIndustry';
import {
  applyIndoorSculptureBeautyBonus,
  clothStock,
  craftCarvedSculpture,
  craftFrontierManual,
  getIndoorSculptureBeautyBonus,
  readFrontierManual,
  saveStraw,
  stepIndoorWardrobeAndArmoryPickup,
  stepTailoring,
  TATTERED_COAT_THRESHOLD,
} from '../src/game/character/wardrobe';
import { getColonyIndex, isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Structure } from '../src/game/types';

function makeColony(colonistCount = 4, seed = 220101): GameState {
  const s = createInitialGameState(
    `Wave22-Depot-${seed}`,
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
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  const template = s.pawns[0];
  while (s.pawns.length < colonistCount) {
    const i = s.pawns.length;
    s.pawns.push({
      ...structuredClone(template),
      id: `col-w22-${i}`,
      name: `Artisan ${i + 1}`,
    });
  }
  s.pawns.length = colonistCount;

  const { x, y } = s.landing!;
  Object.assign(s, {
    day: 2,
    hour: 10,
    season: 'spring',
    gameTime: 240,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e7,
    weather: { type: 'clear', endsAt: 1e7 },
    weaponStash: {},
  });
  Object.assign(s.resources, {
    wood: 180,
    steel: 140,
    stone: 40,
    raw_food: 20,
    meal: colonistCount * 5,
    medicine: 6,
    silver: 150,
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
  for (let i = 0; i < 4; i++) {
    s.tiles[y + 3][x + 4 + i].zone = 'grow';
  }

  const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
  const dormsNeeded = Math.ceil(colonistCount / 3);
  for (let d = 0; d < dormsNeeded; d++) {
    const ox = -10 + d * 6;
    const oy = -7;
    for (const c of dorm.cells) {
      const hp = STRUCTURES[c.structure].maxHp;
      s.tiles[y + oy + c.dy][x + ox + c.dx].structure = {
        type: c.structure as Structure['type'],
        hp,
        maxHp: hp,
      };
    }
  }

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      x: x + (i % 3) - 1 + 0.5,
      y: y + Math.floor(i / 3) + 1.5,
      food: 94,
      rest: 95,
      joy: 90,
      mood: 85,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      mentalBreakUntil: 0,
      weapon: 'rifle',
      hasArmor: true,
      worn: undefined,
      workGear: undefined,
      layerLocked: false,
      gearLocked: false,
      storedWeapon: undefined,
      sewingRequest: undefined,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      carrying: null,
    });
    p.skills.construction = 9;
    p.skills.intellectual = 7;
    p.roles = {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    };
    p.priorities = {
      builder: 1,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 1,
      researcher: 2,
    };
  }

  markGridDirty(s);
  return s;
}

function finishBlueprints(s: GameState, builderId: string): number {
  let count = 0;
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
          history: { id: `w22-${count}`, builtDay: s.day, builtById: builderId },
        };
      }
      count++;
    }
  }
  markGridDirty(s);
  return count;
}

function buildManualDepot(s: GameState, ox: number, oy: number): { shelfTile: { x: number; y: number }; stockTile: { x: number; y: number } } {
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 5; dx++) {
      const tx = ox + dx;
      const ty = oy + dy;
      const t = s.tiles[ty][tx];
      const frame = dx === 0 || dy === 0 || dx === 4 || dy === 3;
      if (dy === 3 && dx === 2) {
        t.structure = { type: 'door', hp: 110, maxHp: 110 };
      } else if (frame) {
        t.structure = { type: 'wood_wall', hp: 120, maxHp: 120 };
      } else {
        t.terrain = 'wood_floor';
        t.structure = null;
      }
    }
  }
  s.tiles[oy + 1][ox + 1].structure = { type: 'shelf', hp: 80, maxHp: 80 };
  s.tiles[oy + 1][ox + 2].structure = { type: 'shelf', hp: 80, maxHp: 80 };
  s.tiles[oy + 2][ox + 1].zone = 'stockpile';
  s.tiles[oy + 2][ox + 3].zone = 'stockpile';
  markGridDirty(s);
  return { shelfTile: { x: ox + 1, y: oy + 1 }, stockTile: { x: ox + 1, y: oy + 2 } };
}

function roundTrip(s: GameState): GameState {
  const raw = exportCurrentProgress(s);
  const parsed = JSON.parse(raw);
  parsed.tiles = decodeTiles(parsed.encodedTiles);
  return migrateGameState(parsed);
}

export function runWave22IndoorArmoryWardrobeTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error(`Wave22IndoorArmoryWardrobe · ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Day 2 Autopilot Builds Enclosed Indoor Supply & Armory Depot + Scales
  //    Indoor Shelves (`Math.max(2, Math.ceil(pop / 2))`) + Earlier Workshops
  // =========================================================================
  {
    check(
      targetIndoorShelfCount(2) === 2 &&
        targetIndoorShelfCount(3) === 2 &&
        targetIndoorShelfCount(5) === 3 &&
        targetIndoorShelfCount(6) === 3 &&
        targetIndoorShelfCount(8) === 4,
      'targetIndoorShelfCount scales as Math.max(2, Math.ceil(pop / 2))'
    );

    const s = makeColony(4, 220101);
    s.day = 2;
    s.resources.wood = 180;
    activateAutopilot(s);
    const woodBefore = s.resources.wood;

    const placedDepot = stepCivilizationArchitect(s);
    const depotBps = getColonyIndex(s).blueprints;
    check(
      placedDepot &&
        depotBps.length === 20 &&
        depotBps.some((t) => t.blueprint?.structure === 'door') &&
        depotBps.filter((t) => t.blueprint?.structure === 'shelf').length === 2 &&
        depotBps.some((t) => t.blueprint?.structure === 'wood_floor') &&
        s.resources.wood === woodBefore - 109,
      `Day 2 Autopilot places 5×4 Indoor Supply & Armory Depot with exact 109 wood cost (bps=${depotBps.length}, wood=${woodBefore}->${s.resources.wood})`
    );

    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s);

    const invAfterDepot = getIndoorDepotInventory(s);
    check(
      hasIndoorSupplyDepot(s) &&
        invAfterDepot.indoorShelfCount === 2 &&
        invAfterDepot.indoorStockpileCount >= 2,
      `Completed depot is enclosed with 2 indoor shelves & indoor stockpile tiles (shelves=${invAfterDepot.indoorShelfCount}, stock=${invAfterDepot.indoorStockpileCount})`
    );

    // Growing pop to 6 scales target shelves to 3 -> Autopilot places 3rd shelf strictly indoors!
    for (let k = 0; k < 2; k++) {
      s.pawns.push({ ...structuredClone(s.pawns[0]), id: `col-extra-${k}`, name: `Newcomer ${k}` });
    }
    const { x, y } = s.landing!;
    // Add 3rd dorm so shelteredBeds >= 6
    const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
    for (const c of dorm.cells) {
      const hp = STRUCTURES[c.structure].maxHp;
      s.tiles[y - 7 + c.dy][x + 2 + c.dx].structure = { type: c.structure as Structure['type'], hp, maxHp: hp };
    }
    s.resources.meal = 40;
    s.resources.wood = 160;
    markGridDirty(s);
    s.gameTime += 5;
    const placedThirdShelf = stepCivilizationArchitect(s);
    const shelfBp = getColonyIndex(s).blueprints.find((t) => t.blueprint?.structure === 'shelf');
    check(
      placedThirdShelf && Boolean(shelfBp) && isTileEnclosed(s, shelfBp!.x, shelfBp!.y),
      `Pop=6 scales indoor shelves to 3 strictly inside enclosed depot (bp=${shelfBp?.x},${shelfBp?.y})`
    );
    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s);

    // Earlier loom / sewing_table / forge inside Production Hall without weaving/metallurgy tech!
    s.day = 4;
    s.research.unlocked.weaving = false;
    s.research.unlocked.metallurgy = false;
    s.resources.raw_food = 10; // Keep mill from jumping ahead of sewing/loom when fiber is present
    saveStraw(s, 8);
    // Build an enclosed Production Hall with plenty of indoor floor space
    for (let dy = 0; dy < 5; dy++) {
      for (let dx = 0; dx < 6; dx++) {
        const edge = dx === 0 || dy === 0 || dx === 5 || dy === 4;
        const t = s.tiles[y + 4 + dy][x - 10 + dx];
        if (edge) {
          const st: Structure['type'] = dy === 4 && dx === 2 ? 'door' : 'wood_wall';
          t.structure = { type: st, hp: STRUCTURES[st].maxHp, maxHp: STRUCTURES[st].maxHp };
        } else {
          t.terrain = 'wood_floor';
          t.structure = null;
        }
      }
    }
    s.tiles[y + 5][x - 9].structure = { type: 'forge', hp: 120, maxHp: 120 };
    s.tiles[y + 1][x + 5].structure = { type: 'hearth_cafe', hp: 135, maxHp: 135 };
    s.tiles[y - 3][x + 6].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y - 3][x + 7].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.research.unlocked.electricity = true;
    markGridDirty(s);

    for (let cycle = 0; cycle < 4; cycle++) {
      s.resources.wood = Math.max(s.resources.wood, 180);
      s.resources.steel = Math.max(s.resources.steel, 120);
      s.gameTime += 5;
      stepCivilizationArchitect(s);
      if (getColonyIndex(s).blueprints.length > 0) {
        finishBlueprints(s, s.pawns[0].id);
        stepCivilizationArchitect(s);
      }
    }
    const counts = getColonyIndex(s).structureCounts;
    const sewingIndoor = (getColonyIndex(s).structureTiles.sewing_table ?? []).every((t) => isTileEnclosed(s, t.x, t.y));
    const loomIndoor = (getColonyIndex(s).structureTiles.loom ?? []).every((t) => isTileEnclosed(s, t.x, t.y));
    check(
      (counts.sewing_table ?? 0) >= 1 && (counts.loom ?? 0) >= 1 && sewingIndoor && loomIndoor,
      `Sewing table & loom built indoors inside Production Hall without weaving tech (sewing=${counts.sewing_table}, loom=${counts.loom})`
    );

    // Manual mode strictly blocks autonomous depot/shelf construction!
    setPolicy(s, { mode: 'manual' });
    const wManual = s.resources.wood;
    s.gameTime += 5;
    check(
      !stepCivilizationArchitect(s) && getColonyIndex(s).blueprints.length === 0 && s.resources.wood === wManual,
      'Manual mode blocks all autonomous depot/shelf construction'
    );
    stopAutopilot(s);
    endHandsFree(s);
  }

  // =========================================================================
  // 2. Proactive Spare Clothes / Work Gear / Armory Weapons + Honest Costs
  // =========================================================================
  {
    const s = makeColony(3, 220102);
    const { x, y } = s.landing!;
    buildManualDepot(s, x - 9, y + 3);
    s.tiles[y + 1][x + 4].structure = { type: 'sewing_table', hp: 120, maxHp: 120 };
    s.tiles[y + 1][x + 6].structure = { type: 'loom', hp: 120, maxHp: 120 };
    s.tiles[y + 1][x + 8].structure = { type: 'forge', hp: 120, maxHp: 120 };
    // Give everyone personal workGear so choose() yields to proactive spare wardrobe crafting!
    for (let i = 0; i < s.pawns.length; i++) {
      s.pawns[i].workGear = { id: `pre-gear-${i}`, kind: 'belt', maker: s.pawns[i].id, madeFor: s.pawns[i].id };
      s.pawns[i].worn = { id: `pre-coat-${i}`, maker: s.pawns[i].id, madeFor: s.pawns[i].id, tint: '#556677', condition: 95, pattern: 'coat' };
    }
    markGridDirty(s);
    activateAutopilot(s);

    // Zero fiber & zero cloth -> ZERO spare orders (no freebies!)
    check(planSpareWardrobeOrder(s) === null, 'Zero fiber & cloth cannot plan spare wardrobe crafting');

    // Supply real cloth (4) & fiber (4) -> plans spare Patch Coat for indoor shelf!
    s.wardrobe = { version: 1, fiber: 4, cloth: 4, serial: 0, shelf: [] };
    const plan = planSpareWardrobeOrder(s);
    check(plan !== null && plan.pattern === 'coat', `Proactive spare planner queues spare coat (got ${plan?.pattern})`);

    stepAutoIndustry(s);
    const tailor = s.pawns.find((p) => p.job.type === 'tailor' && p.job.tailoring?.spare);
    check(Boolean(tailor), 'stepAutoIndustry assigns an idle tailor to sew spare coat for indoor shelf');

    const clothBefore = clothStock(s).cloth;
    for (let i = 0; i < 600 && tailor!.job.type === 'tailor'; i++) {
      stepTailoring(s, tailor!, 1 / 30, 1);
    }
    check(
      clothStock(s).cloth === clothBefore - 2,
      `Spare Patch Coat deducted exact 2 cloth (${clothBefore} -> ${clothStock(s).cloth})`
    );
    check(
      (s.stockDelivery?.items?.length ?? 0) === 1 && s.stockDelivery!.items[0].coat?.madeFor === '',
      'Completed spare coat is a communal parcel awaiting hauler delivery to indoor shelf'
    );

    // Physically haul the spare coat parcel to the indoor depot shelf!
    const hauler = s.pawns.find((p) => p !== tailor)!;
    const haulChoice = stockDeliveryChoice(s, hauler);
    check(Boolean(haulChoice) && haulChoice!.apply(), 'Hauler claims spare coat parcel for indoor delivery');
    for (let i = 0; i < 600 && (s.stockDelivery?.items?.length ?? 0) > 0; i++) {
      stepStockDelivery(s, hauler, 1 / 30);
    }
    check(
      clothStock(s).shelf.length === 1 && clothStock(s).shelf[0].madeFor === '' && clothStock(s).shelf[0].condition === 100,
      'Hauler delivered communal spare Patch Coat onto indoor wardrobe shelf'
    );

    // Proactive indoor armory spare weapon queuing (real wood/steel reserves)
    check(
      weaponQueue(s).length >= 1,
      `stepAutoIndustry already queued a proactive spare armory weapon (${weaponQueue(s).map((o) => o.weapon).join(',')})`
    );
    s.weaponOrders = undefined;
    s.resources.wood = 180;
    s.resources.steel = 180;
    const quotaRes = ensureAutoSupplyQuotas(s);
    check(
      weaponQueue(s).length >= 1 && quotaRes.queued.some((q) => q.startsWith('weapon:')),
      `Indoor depot shelves trigger proactive spare armory weapon order (${quotaRes.queued.join(',')})`
    );
    stopAutopilot(s);
  }

  // =========================================================================
  // 3. Frontier Skill Manuals (2 wood + 1 cloth) & Carved Sculptures (8 wood/stone)
  // =========================================================================
  {
    const s = makeColony(3, 220103);
    const { x, y } = s.landing!;
    buildManualDepot(s, x - 9, y + 3);
    const [author, reader] = s.pawns;
    s.research.activeTech = 'weaving';
    s.research.progress.weaving = 10;
    s.research.unlocked.weaving = false;

    // ZERO freebies when lacking materials
    s.resources.wood = 1;
    s.wardrobe = { version: 1, fiber: 0, cloth: 1, serial: 0, shelf: [] };
    check(craftFrontierManual(s, author, 'construction') === null, 'Manual blocked with < 2 wood');
    s.resources.wood = 20;
    s.wardrobe.cloth = 0;
    check(craftFrontierManual(s, author, 'construction') === null, 'Manual blocked with < 1 cloth');

    // Craft manual with exact 2 wood + 1 cloth
    s.wardrobe.cloth = 2;
    const wood0 = s.resources.wood;
    const cloth0 = s.wardrobe.cloth;
    const manual = craftFrontierManual(s, author, 'construction');
    check(
      manual !== null &&
        s.resources.wood === wood0 - 2 &&
        s.wardrobe.cloth === cloth0 - 1 &&
        s.wardrobe.manuals?.length === 1,
      `Frontier Skill Manual crafted for exact 2 wood + 1 cloth (w=${wood0}->${s.resources.wood}, c=${cloth0}->${s.wardrobe.cloth})`
    );

    // Reading manual grants real Skill XP + real Research boost & consumes usesLeft!
    reader.skills.construction = 4;
    const resBefore = s.research.progress.weaving;
    const readRes = readFrontierManual(s, reader, manual!.id);
    check(
      readRes !== null &&
        readRes.skillGained === 1 &&
        reader.skills.construction === 5 &&
        readRes.researchGained >= 8 &&
        s.research.progress.weaving === resBefore + readRes.researchGained &&
        manual!.usesLeft === 2,
      `Reading Frontier Manual granted +1 skill (4->${reader.skills.construction}) & +${readRes?.researchGained} research`
    );

    // Exhausting usesLeft removes manual cleanly (no infinite free XP)
    readFrontierManual(s, reader, manual!.id);
    readFrontierManual(s, reader, manual!.id);
    check((s.wardrobe.manuals?.length ?? 0) === 0, 'Exhausted Frontier Manual is retired after 3 reads');

    // Carved Sculptures: 8 wood or 8 stone (ZERO freebies)
    s.resources.wood = 5;
    s.resources.stone = 5;
    check(craftCarvedSculpture(s, author, 'wood') === null, 'Wood sculpture blocked with < 8 wood');
    check(craftCarvedSculpture(s, author, 'stone') === null, 'Stone sculpture blocked with < 8 stone');

    s.resources.wood = 24;
    s.resources.stone = 20;
    const woodSculp = craftCarvedSculpture(s, author, 'wood');
    const stoneSculp = craftCarvedSculpture(s, author, 'stone');
    check(
      woodSculp !== null &&
        stoneSculp !== null &&
        s.resources.wood === 16 &&
        s.resources.stone === 12 &&
        (s.wardrobe.sculptures?.length ?? 0) === 2 &&
        stoneSculp.tradeValue > woodSculp.tradeValue &&
        stoneSculp.beauty > woodSculp.beauty,
      `Carved wood & stone sculptures deducted exact 8 wood & 8 stone with real beauty & trade value`
    );

    const beautyInfo = getIndoorSculptureBeautyBonus(s);
    const moodUpdated = applyIndoorSculptureBeautyBonus(s);
    check(
      beautyInfo.hasIndoorDisplay &&
        beautyInfo.count === 2 &&
        beautyInfo.totalBeauty >= 20 &&
        beautyInfo.moodBonus >= 4 &&
        moodUpdated === s.pawns.length &&
        s.pawns[0].thoughts.some((t) => t.id === 'indoor_sculptures' && t.moodDelta === beautyInfo.moodBonus),
      `Indoor sculptures grant real room beauty & mood boost (+${beautyInfo.moodBonus} mood, ${beautyInfo.totalTradeValue}s value)`
    );

    // Autonomous ensureAutoSupplyQuotas crafts both Frontier Manual & Sculpture when surplus exists
    s.day = 3;
    s.resources.wood = 140;
    s.resources.stone = 40;
    s.wardrobe.cloth = 3;
    s.wardrobe.manuals = [];
    s.wardrobe.sculptures = [];
    activateAutopilot(s);
    const autoCraft = ensureAutoSupplyQuotas(s);
    check(
      autoCraft.queued.some((q) => q.startsWith('frontier_manual:')) &&
        autoCraft.queued.some((q) => q.startsWith('sculpture:')) &&
        (s.wardrobe.manuals?.length ?? 0) === 1 &&
        (s.wardrobe.sculptures?.length ?? 0) === 1,
      `ensureAutoSupplyQuotas autonomously crafts Frontier Manual & Carved Sculpture (${autoCraft.queued.join(',')})`
    );
    stopAutopilot(s);
  }

  // =========================================================================
  // 4. Physical Indoor Shelf Pickup & Tattered-Clothes Swap (< 50% Condition)
  //    + Armory Weapon Upgrade + Clear Floating/Living Notes
  // =========================================================================
  {
    const s = makeColony(2, 220104);
    const { x, y } = s.landing!;
    const { shelfTile } = buildManualDepot(s, x - 6, y + 2);
    const [wearer, guard] = s.pawns;

    // Place pawns outside the depot so they must physically walk through the door to the indoor shelf!
    wearer.x = x + 1.5;
    wearer.y = y + 1.5;
    wearer.worn = {
      id: 'tattered-coat-1',
      maker: wearer.id,
      madeFor: wearer.id,
      tint: '#665544',
      condition: 38, // < 50% TATTERED!
      pattern: 'coat',
    };
    wearer.weapon = 'rifle';

    guard.x = x + 2.5;
    guard.y = y + 1.5;
    guard.worn = {
      id: 'healthy-coat-2',
      maker: guard.id,
      madeFor: guard.id,
      tint: '#445566',
      condition: 92,
      pattern: 'coat',
    };
    guard.weapon = 'knife'; // Should upgrade to Recurve Bow from indoor armory!

    s.wardrobe = {
      version: 1,
      fiber: 0,
      cloth: 0,
      serial: 5,
      shelf: [
        {
          id: 'fresh-coat-10',
          maker: guard.id,
          madeFor: '',
          tint: '#4b6a7d',
          condition: 100,
          pattern: 'coat',
        },
      ],
    };
    s.resources.wood = 20;
    s.resources.steel = 10;
    s.weaponStash = { bow: 1 };
    activateAutopilot(s);

    check(wearer.worn.condition < TATTERED_COAT_THRESHOLD, 'Setup worn coat is tattered (<50%)');

    // Step 1: Dispatch wearer to walk to the indoor shelf (must walk, not teleport!)
    const started = stepIndoorWardrobeAndArmoryPickup(s);
    check(
      started &&
        wearer.job.type === 'move' &&
        wearer.job.depotPickup?.kind === 'coat' &&
        wearer.job.depotPickup.id === 'fresh-coat-10' &&
        wearer.path.length > 0 &&
        wearer.worn.id === 'tattered-coat-1',
      'Colonist with tattered (<50%) coat routes physically to indoor shelf without premature swap'
    );

    // Walk real simulation ticks until wearer swaps tattered coat on the indoor shelf!
    for (let i = 0; i < 450 && wearer.worn?.id !== 'fresh-coat-10'; i++) {
      stepSimulation(s, 1 / 30);
    }
    const coatEvent = s.living?.events.find(
      (e) => e.actor === wearer.id && e.action === 'equip' && e.text.includes('Put on Patch Coat from indoor shelf')
    );
    check(
      wearer.worn?.id === 'fresh-coat-10' &&
        wearer.worn.condition >= 99 &&
        s.wardrobe.shelf.length === 1 &&
        s.wardrobe.shelf[0].id === 'tattered-coat-1' &&
        (isTileEnclosed(s, Math.floor(wearer.x), Math.floor(wearer.y)) ||
          Math.hypot(wearer.x - (shelfTile.x + 0.5), wearer.y - (shelfTile.y + 0.5)) <= 2.5) &&
        Boolean(coatEvent),
      `Wearer physically walked to indoor shelf, swapped tattered coat cleanly, and emitted living note (${coatEvent?.text})`
    );

    // Walk real simulation ticks until guard upgrades from knife -> Recurve Bow from indoor armory!
    for (let i = 0; i < 500 && guard.weapon !== 'bow'; i++) {
      stepSimulation(s, 1 / 30);
    }
    const bowEvent = s.living?.events.find(
      (e) => e.actor === guard.id && e.action === 'equip' && e.text.includes('Equipped Recurve Bow from armory')
    );
    check(
      guard.weapon === 'bow' && (s.weaponStash.bow ?? 0) === 0 && Boolean(bowEvent),
      `Guard physically walked to indoor armory, equipped Recurve Bow, and emitted living note (${bowEvent?.text})`
    );

    // Manual mode strictly blocks indoor pickup!
    setPolicy(s, { mode: 'manual' });
    s.weaponStash = { rifle: 1 };
    guard.weapon = 'fists';
    s.gameTime += 5;
    check(
      !stepIndoorWardrobeAndArmoryPickup(s) && guard.weapon === 'fists' && s.weaponStash.rifle === 1,
      'Manual mode strictly prevents automatic indoor depot weapon/coat pickup'
    );
    stopAutopilot(s);
    endHandsFree(s);
  }

  // =========================================================================
  // 5. Pure Read-Only `getIndoorDepotInventory(state)` & < 120 KB Save Roundtrip
  // =========================================================================
  {
    // Sparse / legacy state with missing optional fields -> ZERO mutation!
    const legacy = {
      width: 0,
      height: 0,
      tiles: [],
      pawns: [],
      groundItems: [],
      resources: { wood: 10, steel: 0, stone: 0, raw_food: 0, meal: 0, medicine: 0, silver: 0 },
    } as unknown as GameState;
    const beforeLegacy = JSON.stringify(legacy);
    const emptyInv = getIndoorDepotInventory(legacy);
    const afterLegacy = JSON.stringify(legacy);
    check(
      beforeLegacy === afterLegacy &&
        emptyInv.indoorShelfCount === 0 &&
        emptyInv.indoorStockpileCount === 0 &&
        emptyInv.coats.length === 0 &&
        emptyInv.workGear.length === 0 &&
        Object.keys(emptyInv.weapons).length === 0 &&
        emptyInv.manuals.length === 0 &&
        emptyInv.sculptures.length === 0 &&
        emptyInv.totalDistinctGoods === 0,
      'getIndoorDepotInventory is strictly pure with zero mutation on sparse/legacy saves'
    );

    // Populated indoor depot -> accurate read-only summary + < 120 KB save roundtrip!
    const s = makeColony(3, 220105);
    const { x, y } = s.landing!;
    buildManualDepot(s, x - 6, y + 2);
    s.wardrobe = {
      version: 1,
      fiber: 6,
      cloth: 5,
      serial: 3,
      shelf: [{ id: 'c1', maker: s.pawns[0].id, madeFor: '', tint: '#4b6a7d', condition: 100, pattern: 'parka' }],
      tools: [{ id: 'g1', kind: 'vest', maker: s.pawns[0].id, madeFor: '' }],
    };
    s.weaponStash = { bow: 2, rifle: 1, fists: 1 };
    s.productionQueue = { serial: 1, flour: 4, picks: 12, tools: 10, orders: [] };
    s.resources.medicine = 5;
    s.resources.meal = 14;
    craftFrontierManual(s, s.pawns[0], 'intellectual');
    craftCarvedSculpture(s, s.pawns[0], 'stone');

    const snapBefore = JSON.stringify(s.wardrobe);
    const inv = getIndoorDepotInventory(s);
    // Mutate returned arrays/maps to verify caller cannot corrupt live state
    inv.coats.push({ id: 'mut', maker: 'x', madeFor: '', tint: '#000', condition: 100 });
    inv.weapons.smg = 99;
    check(
      JSON.stringify(s.wardrobe) === snapBefore &&
        !(s.weaponStash as Record<string, number>).smg &&
        inv.indoorShelfCount === 2 &&
        inv.indoorStockpileCount === 2 &&
        inv.workGear.length === 1 &&
        inv.weapons.bow === 2 &&
        inv.weapons.rifle === 1 &&
        inv.weapons.fists === undefined &&
        inv.tools === 10 &&
        inv.picks === 12 &&
        inv.flour === 4 &&
        inv.cloth === 4 &&
        inv.fiber === 6 &&
        inv.medicine === 5 &&
        inv.meals === 14 &&
        inv.manuals.length === 1 &&
        inv.sculptures.length === 1 &&
        inv.totalDistinctGoods === 13,
      `getIndoorDepotInventory accurately summarizes every real stored good without mutation (distinct=${inv.totalDistinctGoods})`
    );

    const saveJson = exportCurrentProgress(s);
    const saveBytes = Buffer.byteLength(saveJson, 'utf8');
    const reloaded = roundTrip(s);
    const reloadedInv = getIndoorDepotInventory(reloaded);
    check(
      saveBytes < 120 * 1024 &&
        reloadedInv.manuals.length === 1 &&
        reloadedInv.sculptures.length === 1 &&
        reloadedInv.coats.length === 1 &&
        reloadedInv.indoorShelfCount === 2,
      `Save roundtrip preserves indoor depot manuals/sculptures/coats compactly (${(saveBytes / 1024).toFixed(1)}KB < 120KB)`
    );
  }

  return {
    assertions,
    detail:
      'Day 2-4 enclosed Indoor Supply & Armory Depot, pop-scaled indoor shelves, early indoor loom/sewing_table/forge, proactive spare coats/gear/weapons, Frontier Manuals (+Skill/+Research), Carved Sculptures (+Beauty/+Mood/+Value), <50% tattered indoor shelf swap, pure getIndoorDepotInventory, and <120KB save verified.',
  };
}

export const runAllTests = runWave22IndoorArmoryWardrobeTests;
