import { activateAutopilot, restoreAutopilot } from '../src/game/ai/autopilot';
import {
  availableWeaponOrder,
  benchSeconds,
  boostWeaponOrder,
  fitBonus,
  getCraftedHeirlooms,
  getPawnEquippedHeirloom,
  getWeaponCraftModifiers,
  queueWeapon,
  recordHeirloomCombatKill,
  salvageRaiderWeapon,
  startWeaponOrder,
  stepWeaponOrder,
  weaponQueue,
} from '../src/game/ai/weaponOrders';
import {
  boostWorkshopOrder,
  getWorkshopCraftModifiers,
  placeBatch,
  stepBatch,
  workshop,
  workshopChoice,
} from '../src/game/ai/workshop';
import {
  boostOrderPriority,
  ensureAutoSupplyQuotas,
  getAutoSupplyQuotas,
  setQuotaPaused,
  setQuotaTarget,
} from '../src/game/autoIndustry';
import { saveStraw } from '../src/game/character/wardrobe';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { equipColonistWeapon, stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  getKinMasterworkMoodBonus,
  getTrackedItem,
  listTrackedItems,
  RIM_QUALITY_TIERS,
  rollRimQualityTier,
} from '../src/game/production/itemLineage';
import {
  evaluateWorkshopEnvironment,
  getColonyToolQuality,
  getTotalStock,
  listPassiveBatches,
  registerToolInstance,
  startPassiveBatch,
  stepPassiveBatches,
} from '../src/game/production/materialChains15';
import {
  createFactionCommission,
  fulfillFactionCommission,
  listFactionCommissions,
  listModularBlueprints,
  listUnlockedSalvageParts,
  saveModularBlueprint,
} from '../src/game/production/modularCraft';
import {
  autoAuthorExpertManuals,
  getColonyManualCraftBonus,
  listExpertManuals,
  studyExpertManual,
} from '../src/game/production/supplyLogistics15';
import { gatherIngredient, kitchenCleanlinessRisk, recommendAutoKitchenDish } from '../src/game/recipes';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Structure } from '../src/game/types';

function roundTrip(s: GameState): GameState {
  const payload = JSON.parse(exportCurrentProgress(s));
  return migrateGameState({ ...payload, tiles: decodeTiles(payload.encodedTiles) });
}

function makeDay14SurplusFixture(): GameState {
  const s = runWithClock({ rng: 88142, remainder: 0, sequence: 300 }, () =>
    createInitialGameState(
      'Ironhearth',
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true
    )
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  Object.assign(s, {
    day: 14,
    hour: 9,
    season: 'spring',
    speed: 1,
    gameTime: 600,
    nextEventAt: 1e7,
    groundItems: [],
    crashPods: [],
    weather: { type: 'clear', endsAt: 1e7 },
    weaponStash: {},
  });
  // Exact Day 14 surplus profile from the user screenshot!
  Object.assign(s.resources, {
    wood: 979,
    steel: 543,
    stone: 120,
    raw_food: 36,
    meal: 6,
    medicine: 0,
    silver: 80,
  });
  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        zone: 'none',
        structure: null,
        blueprint: null,
        designation: 'none',
        fire: 0,
        filth: 0,
      });
    }
  }
  const cx = 18;
  const cy = 18;
  const place = (x: number, y: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y][x].structure = { type, hp, maxHp: hp };
  };
  // Build an enclosed lit workshop room (7x5) with stone floor, lamp, forge, mill, herb_bench, table, sewing_table
  for (let y = cy - 2; y <= cy + 2; y++) {
    for (let x = cx - 3; x <= cx + 3; x++) {
      s.tiles[y][x].terrain = 'stone_floor';
      const border = y === cy - 2 || y === cy + 2 || x === cx - 3 || x === cx + 3;
      if (border) {
        if (y === cy + 2 && x === cx) place(x, y, 'door');
        else place(x, y, 'stone_wall');
      }
    }
  }
  place(cx - 2, cy - 1, 'forge');
  place(cx, cy - 1, 'mill');
  place(cx + 2, cy - 1, 'herb_bench');
  place(cx - 2, cy + 1, 'table');
  place(cx + 2, cy + 1, 'sewing_table');
  place(cx, cy, 'lamp');
  place(cx + 5, cy, 'campfire');
  place(cx + 5, cy + 1, 'research_bench');
  s.tiles[cy + 4][cx].zone = 'stockpile';
  s.tiles[cy + 4][cx + 1].zone = 'stockpile';
  s.tiles[cy + 4][cx + 2].zone = 'stockpile';

  s.research.unlocked.metallurgy = true;
  s.research.unlocked.milling = true;
  s.research.unlocked.herbalism = true;
  s.research.unlocked.weaving = true;
  saveStraw(s, 20);

  for (const [idx, p] of s.pawns.entries()) {
    Object.assign(p, {
      x: cx + (idx - 1) + 0.5,
      y: cy + 3.5,
      food: 95,
      rest: 95,
      mood: 88,
      joy: 90,
      hp: p.maxHp,
      bleeding: 0,
      mentalBreakUntil: 0,
      weapon: 'fists',
      job: { type: 'idle', label: 'Idle' },
      path: [],
      carrying: null,
      schedule: 'standard',
    });
    p.skills.construction = idx === 0 ? 11 : 6;
    p.skills.cooking = idx === 1 ? 9 : 5;
    p.skills.medical = idx === 2 ? 9 : 4;
    p.roles = {
      builder: true,
      miner: true,
      doctor: true,
      hauler: true,
      researcher: true,
      cook: true,
      grower: true,
    };
    p.priorities = {
      builder: idx === 0 ? 1 : 2,
      miner: 3,
      doctor: idx === 2 ? 1 : 3,
      hauler: 2,
      researcher: 4,
      cook: idx === 1 ? 1 : 3,
      grower: 3,
    };
  }
  activateAutopilot(s);
  s.autonomy!.nextCheck = 1e7;
  markGridDirty(s);
  return s;
}

export function runDepthCraftingHeirlooms18Tests() {
  let assertions = 0;
  const check = (ok: unknown, label: string) => {
    if (!ok) throw new Error('W8-B Crafting & Heirlooms · ' + label);
    assertions++;
  };

  // =========================================================================
  // 1. DF/Clanfolk Autonomous "Do Until X" Standing Work Orders (Day 14 Surplus)
  // =========================================================================
  {
    const s = makeDay14SurplusFixture();
    const startWood = s.resources.wood;
    const startSteel = s.resources.steel;

    // Zero manual clicks: Autopilot standing quotas queue real batches & author a manual!
    const firstPass = ensureAutoSupplyQuotas(s);
    check(firstPass.queued.includes('workshop:tools'), 'auto-queued forge carpenter tools');
    check(firstPass.queued.includes('workshop:picks'), 'auto-queued forge tempered picks');
    check(firstPass.queued.includes('workshop:flour'), 'auto-queued mill flour');
    check(
      firstPass.queued.includes('workshop:tincture') || firstPass.queued.includes('workshop:dressing'),
      'auto-queued herbalist medicine'
    );
    check(
      firstPass.queued.some((q) => q.startsWith('weapon:')),
      'auto-queued fitted heirloom weapon for unarmed colonists'
    );
    check(firstPass.manualsAuthored >= 1, 'auto-authored physical expert manual from surplus wood');

    // Run real simulation ticks so colonists physically walk to stations and complete orders!
    for (let i = 0; i < 60 * 30; i++) {
      stepSimulation(s, 1 / 30);
    }

    const totalArmedOrStashed =
      s.pawns.filter((p) => p.weapon !== 'fists').length +
      Object.values(s.weaponStash ?? {}).reduce((a, b) => a + (b ?? 0), 0);

    check(workshop(s).tools > 0 || workshop(s).picks > 0, 'real forged tools/picks produced autonomously');
    check(s.resources.medicine > 0, 'real herbal medicine produced autonomously');
    check(workshop(s).flour > 0 || s.resources.meal > 6, 'real flour/bread/biscuits produced autonomously');
    check(totalArmedOrStashed >= 1, 'real fitted weapon crafted autonomously for unarmed colonists');
    check(s.resources.steel < startSteel, 'surplus steel genuinely consumed by real crafting');
    check(s.resources.wood < startWood, 'surplus wood genuinely consumed by real crafting');
    check(getCraftedHeirlooms(s).length >= 1, 'autonomous forge weapon registered real heirloom provenance');

    // Reserve floor protection: drain surplus to floor and verify auto-supply stops cleanly!
    const qState = makeDay14SurplusFixture();
    qState.resources.wood = 20;
    qState.resources.steel = 15;
    qState.resources.raw_food = 2;
    qState.wardrobe!.fiber = 0;
    const heldPass = ensureAutoSupplyQuotas(qState);
    check(heldPass.queued.length === 0, 'reserve floor prevents overdraft auto-queuing');

    // Per-quota pause/resume & custom "Do Until X" target persist across save/reload!
    check(setQuotaPaused(qState, 'tools', true), 'pause tools quota');
    check(setQuotaTarget(qState, 'flour', 12, 6), 'set custom flour Do Until X target');
    const reloadedQuotaState = roundTrip(qState);
    restoreAutopilot(reloadedQuotaState);
    const quotasAfterReload = getAutoSupplyQuotas(reloadedQuotaState);
    const toolsQ = quotasAfterReload.find((q) => q.id === 'tools')!;
    const flourQ = quotasAfterReload.find((q) => q.id === 'flour')!;
    check(toolsQ.paused === true, 'quota pause survives save/reload');
    check(flourQ.target === 12 && flourQ.resumeAt === 6, 'custom Do Until X target & hysteresis survive reload');
    reloadedQuotaState.resources.wood = 300;
    reloadedQuotaState.resources.steel = 200;
    const afterPaused = ensureAutoSupplyQuotas(reloadedQuotaState);
    check(!afterPaused.queued.includes('workshop:tools'), 'paused tools quota is not queued');
    check(setQuotaPaused(reloadedQuotaState, 'tools', false), 'resume tools quota');
    const afterResume = ensureAutoSupplyQuotas(reloadedQuotaState);
    check(afterResume.queued.includes('workshop:tools'), 'resumed tools quota queues immediately');
  }

  // =========================================================================
  // 2. 1-Tap `!` Priority Boost (Workshop Orders, Weapon Orders & Quotas)
  // =========================================================================
  {
    const s = makeDay14SurplusFixture();
    s.pawns[0].x = 18.5;
    s.pawns[0].y = 18.5;
    // Queue 2 workshop batches: #1 tools, #2 dressing -> boost #2!
    check(placeBatch(s, 'tools') && placeBatch(s, 'dressing'), 'queued two workshop batches');
    const normalChoice = workshopChoice(s, s.pawns[0]);
    check(normalChoice?.label === 'Carpenter tools', 'FIFO chooses first batch before boost');
    check(boostOrderPriority(s, { kind: 'workshop', id: 2 }, true), '1-tap ! boost workshop batch #2');
    const boostedChoice = workshopChoice(s, s.pawns[0]);
    check(
      boostedChoice?.label === '! Boiled dressings' && (boostedChoice?.score ?? 0) > (normalChoice?.score ?? 0),
      'boosted workshop batch jumps ahead with higher utility score'
    );
    check(boostWorkshopOrder(s, 2, false), 'unboost restores normal order');

    // Queue 2 weapon orders: #1 knife, #2 rifle -> boost #2!
    check(queueWeapon(s, 'knife') && queueWeapon(s, 'rifle', true), 'queued knife then rifle');
    check(availableWeaponOrder(s, s.pawns[0])?.id === 1, 'FIFO picks knife #1 before boost');
    check(boostOrderPriority(s, { kind: 'weapon', id: 2 }, true), '1-tap ! boost weapon order #2');
    check(availableWeaponOrder(s, s.pawns[0])?.id === 2, 'boosted rifle #2 jumps ahead of knife #1');

    // Complete boosted rifle #2 and verify exact atomic payment (zero double-billing) & #1 intact!
    const steelBefore = s.resources.steel;
    const woodBefore = s.resources.wood;
    check(startWeaponOrder(s, s.pawns[0], 2), 'builder starts boosted rifle #2');
    for (let i = 0; i < 600 && weaponQueue(s).some((o) => o.id === 2); i++) {
      stepWeaponOrder(s, s.pawns[0], 1 / 30, 1);
    }
    check(!weaponQueue(s).some((o) => o.id === 2), 'boosted rifle #2 completed');
    check(weaponQueue(s).length === 1 && weaponQueue(s)[0].id === 1, 'unboosted manual order #1 preserved intact');
    // Rifle costs 32 steel, 12 wood — verify exact single debit!
    check(s.resources.steel === steelBefore - 32 && s.resources.wood === woodBefore - 12, 'exact atomic debit, zero double-billing');
    check(boostWeaponOrder(s, 1, true) && weaponQueue(s)[0].boosted === true, 'boostWeaponOrder toggles cleanly');

    // 1-tap quota boost unpauses and flags quota
    setQuotaPaused(s, 'picks', true);
    check(boostOrderPriority(s, { kind: 'quota', id: 'picks' }, true), '1-tap ! boost on paused quota');
    const picksQ = getAutoSupplyQuotas(s).find((q) => q.id === 'picks')!;
    check(picksQ.boosted && !picksQ.paused, 'boosted quota unpaused and flagged');
  }

  // =========================================================================
  // 3. CDDA Tool Qualities (HAMMER/CUT/SEW/FORGE 1-3) & Workshop Lighting/Heat/Injury
  // =========================================================================
  {
    const s = makeDay14SurplusFixture();
    const smith = s.pawns[0];
    const forgeTile = s.tiles[17][16]; // forge inside lit stone room
    const tableTile = s.tiles[19][16]; // table inside lit stone room

    // Tier 1 baseline without forged tools
    const baseHammer = getColonyToolQuality(s, 'HAMMER', smith);
    check(baseHammer.tier === 1 && baseHammer.speedMult === 1.0 && baseHammer.qualityBonus === 0, 'baseline tier 1 tool quality');

    // Tier 2 with forged tools (no metallurgy)
    s.research.unlocked.metallurgy = false;
    s.productionQueue = { serial: 1, flour: 0, picks: 0, tools: 10, orders: [] };
    const tier2Forge = getColonyToolQuality(s, 'FORGE', smith);
    check(tier2Forge.tier === 2 && tier2Forge.speedMult === 1.15 && tier2Forge.qualityBonus === 6, 'tier 2 forged tools +15% speed');

    // Tier 3 with metallurgy + forged tools or steel_carpenter_kit
    s.research.unlocked.metallurgy = true;
    const tier3Forge = getColonyToolQuality(s, 'FORGE', smith);
    check(tier3Forge.tier === 3 && tier3Forge.speedMult === 1.3 && tier3Forge.qualityBonus === 12, 'tier 3 tempered tools +30% speed');

    const kitRes = registerToolInstance(s, 'steel_carpenter_kit', smith, { materialGrade: 'high_grade' });
    check(kitRes.ok && kitRes.tool.toolSpecId === 'steel_carpenter_kit', 'registered tier-3 steel carpenter kit');
    s.productionQueue.tools = 0;
    const kitHammer = getColonyToolQuality(s, 'HAMMER', smith);
    check(kitHammer.tier === 3 && kitHammer.speedMult === 1.3, 'physical ToolInstance provides HAMMER tier 3');

    // Lit clean enclosed workshop vs unlit night/enclosed workshop vs injured crafter
    const litEnv = evaluateWorkshopEnvironment(s, tableTile, smith, 'table');
    check(litEnv.lit && litEnv.enclosed && litEnv.clean && litEnv.speedMult > 1.0 && litEnv.roomQualityBonus > 0, 'lit clean enclosed room bonus');

    // Remove lamp + forge light sources at night -> dim unlit workshop penalty
    s.hour = 23;
    s.tiles[18][18].structure = null; // remove lamp
    s.tiles[17][16].structure = null; // remove forge
    markGridDirty(s);
    const darkEnv = evaluateWorkshopEnvironment(s, tableTile, smith, 'table');
    check(!darkEnv.lit && darkEnv.speedMult === 0.75 && darkEnv.darknessPenalty === 1, 'unlit workshop imposes -25% speed and -1 quality');

    // Restore forge & check desert summer heat strain vs winter warmth
    s.tiles[17][16].structure = { type: 'forge', hp: 140, maxHp: 140 };
    s.biome = 'desert';
    s.season = 'summer';
    s.hour = 14;
    const hotForgeEnv = evaluateWorkshopEnvironment(s, forgeTile, smith, 'forge');
    check(hotForgeEnv.forgeHeatC === 8 && hotForgeEnv.heatStrain && hotForgeEnv.speedMult < 1.12, 'unvented summer desert forge causes heat strain');

    // Arm injury reduces craft precision
    const injuredSmith = structuredClone(smith);
    if (injuredSmith.bodyParts) injuredSmith.bodyParts.right_arm.status = 'wounded';
    const injuredEnv = evaluateWorkshopEnvironment(s, forgeTile, injuredSmith, 'forge');
    check(injuredEnv.injuryPenalty > 0, 'injured arm reduces craft precision');

    // Verify workshop craft speed is genuinely faster with tier-3 tools + lit room than dark room
    const sLit = makeDay14SurplusFixture();
    sLit.productionQueue = { serial: 0, flour: 0, picks: 0, tools: 10, orders: [] };
    const litMods = getWorkshopCraftModifiers(sLit, 'tools', sLit.tiles[17][16], sLit.pawns[0]);
    const wpnMods = getWeaponCraftModifiers(sLit, sLit.tiles[17][16], sLit.pawns[0]);
    check(litMods.speedMult > 1.3 && wpnMods.speedMult > 1.3, 'combined CDDA tier 3 + lit workshop speed multiplier applied live');

    // Real stepBatch completes faster in lit workshop with tools
    placeBatch(sLit, 'flour');
    const cook = sLit.pawns[1];
    cook.x = 18.5;
    cook.y = 17.5;
    check(workshopChoice(sLit, cook)?.apply(), 'cook starts flour batch');
    stepBatch(sLit, cook, 1.0, 1.0);
    const litWorkAfter1s = workshop(sLit).orders[0]?.work ?? 3;
    check(litWorkAfter1s > 1.2, 'real stepBatch applies tool+workshop speed bonus');

    // Passive time-based curing station (charcoal kiln) runs without micro-clicking
    const woodBeforeKiln = sLit.resources.wood;
    const started = startPassiveBatch(sLit, 'charcoal_kiln');
    check(started.ok && listPassiveBatches(sLit).length === 1 && sLit.resources.wood === woodBeforeKiln - 4, 'passive kiln batch started & debited wood once');
    const done = stepPassiveBatches(sLit, 25);
    check(done.length === 1 && getTotalStock(sLit, 'charcoal_fuel') >= 4 && listPassiveBatches(sLit).length === 0, 'passive kiln produced charcoal fuel automatically');
  }

  // =========================================================================
  // 4. Living Heirloom Forge: 7-Tier Quality, Inspiration, Provenance, Save/Reload,
  //    Modular Sliders, Salvage Reverse-Engineering & Faction Commissions
  // =========================================================================
  {
    const s = makeDay14SurplusFixture();
    const smith = s.pawns[0];
    const ally = s.pawns[1];
    smith.skills.construction = 14;
    smith.mood = 95;
    smith.rest = 95;
    smith.x = 16.5;
    smith.y = 18.5;

    // 7-tier RimWorld quality distribution checks
    const awfulRoll = rollRimQualityTier({ skill: 0, mood: 20, rest: 20, darknessPenalty: 1, injuryPenalty: 1, roll: 0 });
    const normalRoll = rollRimQualityTier({ skill: 5, roll: 0.5 });
    const inspiredRoll = rollRimQualityTier({ skill: 12, roomBonus: 0.6, toolBonus: 12, inspired: true, roll: 0.8 });
    check(
      RIM_QUALITY_TIERS.length === 7 &&
        awfulRoll.qualityTier === 'awful' &&
        normalRoll.qualityTier === 'normal' &&
        (inspiredRoll.qualityTier === 'masterwork' || inspiredRoll.qualityTier === 'legendary') &&
        inspiredRoll.inspired,
      '7-tier RimWorld quality curve + Inspired Creativity (+2 tiers)'
    );

    // Save a custom 4-part Clan Blueprint with Reach vs Handling tuning sliders
    const bpRes = saveModularBlueprint(s, {
      name: 'Vanguard Longblade',
      category: 'weapon',
      partIds: ['steel_receiver', 'forged_steel_blade', 'precision_iron_sight'],
      dye: 'crimson',
      tuning: { reachSlider: 0.8, handlingSlider: -0.2 },
      authorId: smith.id,
      authorName: smith.name,
    });
    check(bpRes.ok && bpRes.blueprint && bpRes.blueprint.resolved.tuning?.reachSlider === 0.8, 'Clan Blueprint saved with tuning sliders');

    // Forge an Inspired custom heirloom rifle using the Clan Blueprint (single atomic resource payment!)
    const steelBefore = s.resources.steel;
    const woodBefore = s.resources.wood;
    check(
      queueWeapon(s, 'rifle', true, {
        blueprintId: bpRes.blueprint!.id,
        customName: 'Dawnbreaker Carbine',
        inspired: true,
      }),
      'queued inspired blueprint heirloom rifle'
    );
    check(startWeaponOrder(s, smith, 1), 'smith started heirloom rifle');
    const maxSteps = benchSeconds('rifle', true) * 40;
    for (let i = 0; i < maxSteps && weaponQueue(s).length > 0; i++) {
      stepWeaponOrder(s, smith, 1 / 30, 1);
    }
    check(weaponQueue(s).length === 0, 'heirloom rifle finished');
    check(s.resources.steel === steelBefore - 32 && s.resources.wood === woodBefore - 12, 'zero double-billing on heirloom blueprint weapon');

    // Deliver parcel from forge to stockpile so weapon enters Armory stash cleanly
    for (let i = 0; i < 300 && (s.stockDelivery?.items?.length ?? 0) > 0; i++) {
      stepSimulation(s, 1 / 30);
    }

    const heirlooms = getCraftedHeirlooms(s);
    check(heirlooms.length >= 1, 'heirloom registered in itemLineage');
    const blade = heirlooms.find((h) => h.name === 'Dawnbreaker Carbine')!;
    check(Boolean(blade), 'custom heirloom name preserved');
    check(blade.makerId === smith.id && blade.makerName === smith.name, 'maker provenance recorded');
    check(blade.qualityTier === 'masterwork' || blade.qualityTier === 'legendary', '7-tier Inspired Masterwork/Legendary quality rolled');
    check(blade.inspired === true, 'inspired flag recorded');
    check(Boolean(blade.makersMark && blade.makersMark.includes(smith.name)), 'Maker Mark inscribed');
    check((blade.components?.length ?? 0) === 4, '4-slot modular components recorded on heirloom');

    // Equip onto bonded ally -> verify single custody sync + Kin's Masterwork +4 mood + kill chronicle!
    s.relationships = {
      [ally.id]: {
        [smith.id]: { opinion: 55, status: 'friend', lastInteractAt: s.gameTime, sharedEvents: 3 },
      },
    };
    check(equipColonistWeapon(s, ally.id, 'rifle', true), 'ally equipped heirloom rifle');
    check(fitBonus(s, ally) > 0, 'fitted accuracy bonus active on ally');
    const equippedHeirloom = getPawnEquippedHeirloom(s, ally);
    check(equippedHeirloom?.id === blade.id, 'onWeaponSwap synced single-custody TrackedItem to ally');
    const kinMood = getKinMasterworkMoodBonus(s, ally);
    check(kinMood !== null && kinMood.bonus === 4, 'Kin Masterwork mood bonus (+4) active on bonded wielder');

    const killRes = recordHeirloomCombatKill(s, ally, 'Raider Chief Vex');
    check(killRes.ok && killRes.item?.killCount === 1 && killRes.item.notableUses.length === 1, 'kill deed recorded on heirloom chronicle');

    // Save & Reload persistence proof!
    const saveJson = exportCurrentProgress(s);
    check(Buffer.byteLength(saveJson, 'utf8') < 120 * 1024, 'save payload remains compact (<120KB)');
    const reloaded = roundTrip(s);
    const reloadedItem = getTrackedItem(reloaded, blade.id);
    check(Boolean(reloadedItem), 'TrackedItem survives full export/migrate save/reload');
    check(reloadedItem?.qualityTier === blade.qualityTier, '7-tier quality survives save/reload');
    check(reloadedItem?.makersMark === blade.makersMark, 'Maker Mark survives save/reload');
    check(reloadedItem?.killCount === 1 && reloadedItem?.notableUses.length === 1, 'kill chronicle survives save/reload');
    check(reloadedItem?.custody.location === 'equipped' && reloadedItem.custody.holderId === ally.id, 'single custody survives save/reload');
    check(listModularBlueprints(reloaded, 'weapon').some((b) => b.name === 'Vanguard Longblade'), 'Clan Blueprint survives save/reload');

    // Salvage reverse-engineering of captured raider gear
    const steelPreSalvage = reloaded.resources.steel;
    const salvRes = salvageRaiderWeapon(reloaded, reloaded.pawns[0], 'smg', 'Bloodclaw');
    check(
      salvRes.ok &&
        salvRes.scrapRecovered.steel >= 2 &&
        reloaded.resources.steel === steelPreSalvage + salvRes.scrapRecovered.steel &&
        listUnlockedSalvageParts(reloaded).length >= 2 &&
        Boolean(salvRes.blueprint),
      'salvage reverse-engineering recovers real scrap, unlocks exotic parts, and saves Clan Blueprint'
    );

    // Faction Commission fulfillment (silver + goodwill + anti-double-delivery!)
    const com = createFactionCommission(reloaded, {
      factionId: reloaded.factions[0]?.id ?? 'outlander_union',
      factionName: reloaded.factions[0]?.name ?? 'Outlander Union',
      title: 'Masterwork Carbine Order',
      category: 'weapon',
      weaponType: 'rifle',
      minQualityTier: 'good',
      rewardSilver: 110,
      rewardGoodwill: 10,
    });
    check(listFactionCommissions(reloaded, true).length === 1, 'faction commission registered');
    const silverBefore = reloaded.resources.silver;
    const gwBefore = reloaded.factions[0]?.goodwill ?? 0;
    const ful = fulfillFactionCommission(reloaded, com.id, blade.id);
    check(
      ful.ok &&
        ful.silverEarned >= 110 &&
        reloaded.resources.silver === silverBefore + ful.silverEarned &&
        (reloaded.factions[0]?.goodwill ?? gwBefore + ful.goodwillEarned) >= gwBefore + ful.goodwillEarned,
      'faction commission paid real silver + goodwill with quality bonus'
    );
    const dupFul = fulfillFactionCommission(reloaded, com.id, blade.id);
    check(!dupFul.ok, 'commission cannot be double-fulfilled');
  }

  // =========================================================================
  // 5. Physical Expert Manuals Survive Specialist Death & Save/Reload + Kitchen Cleanliness
  // =========================================================================
  {
    const s = makeDay14SurplusFixture();
    const master = s.pawns[0];
    const apprentice = s.pawns[1];
    master.skills.construction = 12;
    apprentice.skills.construction = 3;
    const woodBefore = s.resources.wood;

    const written = autoAuthorExpertManuals(s, { minWoodReserve: 40, maxPerCall: 1 });
    check(written.length === 1 && written[0].quality === 'masterwork', 'master crafter authored Masterwork manual');
    check(s.resources.wood === woodBefore - 2, 'manual debited exact 2 wood once');

    // Save/reload & kill original master -> craft mastery survives via physical manual!
    const loaded = roundTrip(s);
    const loadedMaster = loaded.pawns.find((p) => p.id === master.id)!;
    const loadedApprentice = loaded.pawns.find((p) => p.id === apprentice.id)!;
    loadedMaster.dead = true;

    const manuals = listExpertManuals(loaded, { skill: 'construction', onlyUsable: true });
    check(manuals.length === 1 && manuals[0].preservedAfterAuthorLoss, 'physical manual survived save/reload and master death');

    const bonus = getColonyManualCraftBonus(loaded, 'construction');
    check(bonus.hasManual && bonus.qualityFloorBonus === 1 && bonus.learningMult === 1.35 && bonus.lostMasteryPenalty === 0, 'preserved manual prevents Lost Craft Mastery penalty');

    const studyRes = studyExpertManual(loaded, loadedApprentice, manuals[0].id);
    check(studyRes.ok && studyRes.levelAfter > studyRes.levelBefore && studyRes.authorWasLost, 'apprentice recovered skill from deceased master manual');

    // Contrast: an undocumented specialist dies -> Lost Craft Mastery penalty applies!
    const sNoManual = makeDay14SurplusFixture();
    sNoManual.pawns[0].skills.construction = 11;
    sNoManual.pawns[0].dead = true;
    sNoManual.pawns[1].skills.construction = 4;
    sNoManual.pawns[2].skills.construction = 4;
    const lostBonus = getColonyManualCraftBonus(sNoManual, 'construction');
    check(!lostBonus.hasManual && lostBonus.lostMasteryPenalty === 0.2, 'undocumented specialist death imposes -20% Lost Craft Mastery penalty');

    // Kitchen cleanliness threshold + PZ stale-ingredient rescue via recipes.ts
    const sCook = makeDay14SurplusFixture();
    const fireTile = sCook.tiles[18][23]; // campfire
    const cleanEval = kitchenCleanlinessRisk(sCook, fireTile);
    check(cleanEval.foodPoisonRisk === 0, 'clean kitchen has 0 food-poisoning risk');
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        sCook.tiles[fireTile.y + dy][fireTile.x + dx].filth = 5;
      }
    }
    const dirtyEval = kitchenCleanlinessRisk(sCook, fireTile);
    check(dirtyEval.cleanliness < 0.45 && dirtyEval.foodPoisonRisk > 0, 'dirty kitchen (<0.45 cleanliness) triggers food-poisoning risk');

    gatherIngredient(sCook, 'meat', 4);
    gatherIngredient(sCook, 'rice', 4);
    const rescueRec = recommendAutoKitchenDish(sCook);
    check(rescueRec.staleRescue.needed && rescueRec.dish === 'stew', 'stale-ingredient rescue recommends Hunter stew for perishable meat');
    check(listTrackedItems(sCook).length === 0, 'fresh kitchen fixture creates zero phantom tracked items');
  }

  return {
    assertions,
    detail:
      'DF/Clanfolk Do-Until-X auto-supply quotas, 1-tap ! priority boost, CDDA tool qualities 1-3, workshop lighting/heat/injury modifiers, 7-tier Living Heirloom Forge + save/reload provenance, salvage reverse-engineering, faction commissions, physical Expert Manuals, and kitchen cleanliness/rescue',
  };
}
