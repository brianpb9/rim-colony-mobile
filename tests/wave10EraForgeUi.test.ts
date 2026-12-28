import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCivilizationEraViewModel,
  evaluateProstheticForgeRow,
  triggerAuthorExpertManual,
  triggerForgeProsthetic,
} from '../src/components/EraForgeRoadmapModal';
import { buildCivilizationEraViewModel as buildEraFromProduction } from '../src/components/Production';
import {
  buildLivingHeirloomList,
  getSalvageableWeapons,
  getTrackedWeaponTuning,
  HEIRLOOM_NAME_MAX,
  renameTrackedHeirloom,
  rimQualityBadgeFor,
  salvageStoredWeaponForBlueprint,
  sanitizeHeirloomName,
  tuneTrackedWeapon,
} from '../src/components/WeaponOrders';
import { markGridDirty } from '../src/game/colonyIndex';
import {
  FORGEABLE_PROSTHETICS,
  getAvailableProstheticStock,
  PROSTHETIC_CATALOG,
} from '../src/game/combat/tacticalMedicine17';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  equipTrackedItem,
  recordWeaponKillDeed,
  registerCraftedItem,
  RIM_QUALITY_TIERS,
} from '../src/game/production/itemLineage';
import {
  buildWeaponModularComponents,
  listModularBlueprints,
  listUnlockedSalvageParts,
} from '../src/game/production/modularCraft';
import {
  EXPERT_MANUAL_WOOD_COST,
  writeExpertManual,
} from '../src/game/production/supplyLogistics15';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Structure } from '../src/game/types';

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'src', 'App.tsx'))) {
      return dir;
    }
  }
  return process.cwd();
}

function roundTrip(state: GameState): GameState {
  const payload = JSON.parse(exportCurrentProgress(state));
  return migrateGameState({ ...payload, tiles: decodeTiles(payload.encodedTiles) });
}

function makeBlankColony(seed = 101050): GameState {
  const s = createInitialGameState(
    'Ironspire',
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
  s.day = 6;
  s.hour = 11;
  s.season = 'spring';
  s.gameTime = 420;
  s.crashPods = [];
  s.groundItems = [];
  s.alerts = [];
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.nextEventAt = 1e6;
  s.weaponStash = {};
  Object.assign(s.resources, {
    wood: 220,
    steel: 180,
    stone: 140,
    raw_food: 24,
    meal: 12,
    medicine: 4,
    silver: 100,
  });

  for (const row of s.tiles) {
    for (const t of row) {
      t.terrain = 'grass';
      t.natural = 'none';
      t.zone = 'none';
      t.designation = 'none';
      t.structure = null;
      t.blueprint = null;
      t.fire = 0;
      t.filth = 0;
    }
  }

  s.pawns.forEach((p, idx) => {
    Object.assign(p, {
      x: 16.5 + idx * 1.5,
      y: 22.5,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      isYouth: false,
      age: 26 + idx * 3,
      food: 90,
      rest: 90,
      joy: 85,
      mood: 82,
      weapon: 'fists',
      job: { type: 'idle', label: 'Idle' },
      path: [],
      carrying: null,
      workGear: undefined,
    });
    p.skills.construction = idx === 0 ? 10 : 4;
    p.skills.intellectual = idx === 1 ? 9 : 4;
    p.skills.medical = idx === 2 ? 9 : 3;
    p.skills.cooking = 5;
  });

  markGridDirty(s);
  return s;
}

function placeStructure(s: GameState, x: number, y: number, type: Structure['type']): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
}

function buildBoxRoom(
  s: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor'
): void {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      s.tiles[y][x].terrain = floor;
      const border = y === y0 || y === y0 + h - 1 || x === x0 || x === x0 + w - 1;
      if (border) {
        if (y === y0 + h - 1 && x === x0 + Math.floor(w / 2)) {
          placeStructure(s, x, y, 'door');
        } else {
          placeStructure(s, x, y, wall);
        }
      }
    }
  }
  markGridDirty(s);
}

export function runWave10EraForgeUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`wave10EraForgeUi failed: ${label}`);
    assertions++;
  };

  // ---------------------------------------------------------------------------
  // 1. Civilization Era Roadmap Progression (Camp -> Sovereign City) + Tool Tiers + Cold Cellar
  // ---------------------------------------------------------------------------
  {
    const s = makeBlankColony(101051);
    check(
      buildEraFromProduction === buildCivilizationEraViewModel,
      'Production.tsx re-exports buildCivilizationEraViewModel'
    );

    const campVm = buildCivilizationEraViewModel(s);
    check(campVm.eraId === 'camp' && campVm.eraRank === 1, 'Fresh colony starts in Era 1 (Camp)');
    check(campVm.nextEraLabel === 'Homestead', 'Next era from Camp is Homestead');
    check(campVm.phases.length === 5, 'Era roadmap exposes all 5 eras');
    check(campVm.milestones.length === 8, 'District checklist tracks all 8 milestones');
    check(campVm.toolQualities.length === 5, 'All 5 CDDA tool qualities (HAMMER/CUT/SEW/FORGE/MEDICAL) reported');
    check(
      campVm.toolQualities.every((tq) => tq.tier === 1),
      'Baseline colony starts at Tier 1 across all 5 CDDA tool qualities'
    );
    check(
      campVm.milestones.every((m) => !m.completed),
      'Blank colony has zero falsely completed district milestones'
    );

    // Upgrade to Homestead: Enclosed dorm + campfire + stockpile + farm + table + research_bench + workshops
    buildBoxRoom(s, 8, 8, 6, 5, 'wood_wall', 'wood_floor');
    placeStructure(s, 9, 9, 'bed');
    placeStructure(s, 10, 9, 'bed');
    placeStructure(s, 11, 9, 'bed');
    placeStructure(s, 12, 9, 'bed');
    placeStructure(s, 10, 11, 'table');
    placeStructure(s, 12, 11, 'research_bench');
    placeStructure(s, 15, 10, 'campfire');
    for (let x = 15; x <= 18; x++) s.tiles[13][x].zone = 'grow';
    s.tiles[12][15].zone = 'stockpile';
    s.tiles[12][16].zone = 'stockpile';

    // Build enclosed Production Hall (5x5) with forge + mill + herb_bench + sewing_table
    buildBoxRoom(s, 20, 8, 6, 5, 'wood_wall', 'stone_floor');
    placeStructure(s, 21, 9, 'forge');
    placeStructure(s, 23, 9, 'mill');
    placeStructure(s, 24, 9, 'herb_bench');
    placeStructure(s, 22, 11, 'sewing_table');
    markGridDirty(s);

    const homesteadVm = buildCivilizationEraViewModel(s);
    check(
      homesteadVm.eraId === 'homestead' && homesteadVm.eraRank === 2,
      `Colony advances to Era 2 Homestead (got ${homesteadVm.eraId})`
    );
    check(
      homesteadVm.milestones.find((m) => m.id === 'enclosed_shelter')?.completed === true,
      'Enclosed Shelter milestone completes once all colonists have sheltered beds'
    );
    check(
      homesteadVm.milestones.find((m) => m.id === 'production_hall')?.completed === true,
      'Production Hall milestone completes with enclosed workshop hall'
    );

    // Upgrade CDDA tools to T3 (metallurgy + tools + weaving/apron + herbalism/satchel)
    s.research.unlocked.metallurgy = true;
    s.research.unlocked.weaving = true;
    s.research.unlocked.herbalism = true;
    s.productionQueue = { serial: 1, orders: [], flour: 0, tools: 40, picks: 20 };
    s.pawns[0].workGear = { kind: 'apron', hp: 100 };
    s.pawns[1].workGear = { kind: 'satchel', hp: 100 };

    const toolsVm = buildCivilizationEraViewModel(s);
    const tierByQ = Object.fromEntries(toolsVm.toolQualities.map((t) => [t.quality, t.tier]));
    check(tierByQ.HAMMER === 3 && tierByQ.FORGE === 3 && tierByQ.CUT === 3, 'Metallurgy + forged tools upgrade HAMMER/FORGE/CUT to T3');
    check(tierByQ.SEW === 3, 'Weaving + sewing table + apron upgrades SEW to T3');
    check(tierByQ.MEDICAL === 3, 'Herbalism + herb bench + medic satchel upgrades MEDICAL to T3');

    // Add Frontier Town & Industrial Outpost districts: power, tavern, cafe, clinic, cold cellar (<5°C), armory
    placeStructure(s, 8, 16, 'solar_panel');
    placeStructure(s, 10, 16, 'battery');
    placeStructure(s, 12, 16, 'sandbag');
    placeStructure(s, 13, 16, 'sandbag');
    placeStructure(s, 14, 16, 'tavern_bar');
    placeStructure(s, 16, 16, 'hearth_cafe');
    placeStructure(s, 18, 16, 'med_bed');
    s.research.unlocked.armory = true;
    s.batteryCharge = 260;

    // Cold Stone Cellar with active cooler & shelves (winter/chilled or cooler bringing room <5°C)
    buildBoxRoom(s, 28, 8, 5, 5, 'stone_wall', 'stone_floor');
    placeStructure(s, 29, 9, 'cooler');
    placeStructure(s, 30, 9, 'cooler');
    placeStructure(s, 31, 9, 'shelf');
    s.tiles[10][30].zone = 'stockpile';
    s.season = 'winter';
    markGridDirty(s);

    const industrialVm = buildCivilizationEraViewModel(s);
    check(
      industrialVm.eraId === 'industrial_outpost' && industrialVm.eraRank === 4,
      `Colony advances to Era 4 Industrial Outpost (got ${industrialVm.eraId})`
    );
    check(
      industrialVm.milestones.find((m) => m.id === 'frontier_tavern')?.completed === true &&
        industrialVm.milestones.find((m) => m.id === 'hearth_cafe')?.completed === true,
      'Frontier Tavern and Hearth Cafe district milestones complete'
    );
    check(
      industrialVm.milestones.find((m) => m.id === 'cold_cellar')?.completed === true &&
        industrialVm.storageBonus.coldCellarActive === true,
      `Cold Cellar (<5°C) completes with live shelf-life bonus (${industrialVm.storageBonus.shelfLifeLabel})`
    );
    check(
      industrialVm.milestones.find((m) => m.id === 'armory')?.completed === true &&
        industrialVm.milestones.find((m) => m.id === 'clinic_prosthetics')?.completed === true,
      'Armory and Clinic & Prosthetics district milestones complete'
    );

    // Advance to Era 5 Sovereign City: redundant power, stone perimeter + turret + ship_reactor
    placeStructure(s, 9, 16, 'solar_panel');
    placeStructure(s, 11, 16, 'battery');
    placeStructure(s, 15, 16, 'turret');
    placeStructure(s, 17, 16, 'turret');
    placeStructure(s, 20, 16, 'ship_reactor');
    s.research.unlocked.starship = true;
    markGridDirty(s);

    const sovereignVm = buildCivilizationEraViewModel(s);
    check(
      sovereignVm.eraId === 'sovereign_city' && sovereignVm.eraRank === 5,
      `Colony reaches Era 5 Sovereign City (got ${sovereignVm.eraId})`
    );
    check(
      sovereignVm.milestones.find((m) => m.id === 'stone_perimeter')?.completed === true,
      'Stone Perimeter milestone completes with stone walls and turrets'
    );
    check(
      sovereignVm.eraProgressPct === 100 && sovereignVm.nextEraLabel === null,
      'Sovereign City hits 100% era progression'
    );
  }

  // ---------------------------------------------------------------------------
  // 2. Living Heirloom Forge: 7-Tier Quality, 4-Slot Modular, Tuning, Sanitized Rename & Raider Salvage
  // ---------------------------------------------------------------------------
  {
    const s = makeBlankColony(101052);
    const smith = s.pawns[0];
    const guard = s.pawns[1];

    // Verify all 7 RimWorld quality badges (Awful -> Legendary)
    let prevDamage = 0;
    for (let i = 0; i < RIM_QUALITY_TIERS.length; i++) {
      const tier = RIM_QUALITY_TIERS[i];
      const badge = rimQualityBadgeFor(tier);
      check(
        badge.tierIndex === i && badge.label.length > 0 && badge.damageMult > prevDamage,
        `7-tier quality badge ${tier} has valid strictly ascending stats`
      );
      prevDamage = badge.damageMult;
    }

    // Register a Legendary Rifle with Maker's Mark, 4 modular components, and combat kill deeds
    const modular = buildWeaponModularComponents(s, 'rifle');
    const heirloom = registerCraftedItem(s, {
      category: 'weapon',
      baseKind: 'rifle',
      name: 'Dawnbreaker Rifle',
      makerId: smith.id,
      makerName: smith.name,
      quality: 'masterwork',
      qualityTier: 'legendary',
      makersMark: `Stamping of ${smith.name}`,
      inspired: true,
      materialsUsed: { steel: 32, wood: 12 },
      components: modular.components,
    });
    equipTrackedItem(s, heirloom.id, guard, s.day);
    recordWeaponKillDeed(s, heirloom.id, guard, 'Raider Gunner', s.day);
    recordWeaponKillDeed(s, heirloom.id, guard, 'Bloodclaw Sapper', s.day);

    const list = buildLivingHeirloomList(s);
    check(list.length === 1, 'Living heirloom list surfaces tracked weapon');
    check(
      list[0].qualityTier === 'legendary' && list[0].qualityBadge.label === 'Legendary',
      'Heirloom displays 7-tier Legendary badge'
    );
    check(list[0].makersMark === `Stamping of ${smith.name}`, 'Heirloom displays Maker\'s Mark');
    check(list[0].killCount === 2 && list[0].killDeeds.length === 2, 'Heirloom displays Kill Deeds');
    check(list[0].components.length === 4, 'Heirloom displays all 4 modular component slots');

    // Bannerlord Reach <-> Handling Tuning via applyTuningToResolved + save/reload persistence
    const baseStats = list[0].resolved.stats;
    const tuned = tuneTrackedWeapon(s, heirloom.id, { reachSlider: 0.75, handlingSlider: -0.25 });
    check(tuned.ok === true && tuned.resolved !== undefined, 'tuneTrackedWeapon succeeds on active heirloom');
    check(
      tuned.resolved!.stats.weaponRange > baseStats.weaponRange &&
        tuned.resolved!.stats.weightKg > baseStats.weightKg,
      'Extended reach tuning increases range and weight honestly via applyTuningToResolved'
    );
    check(
      tuned.item?.components?.some((c) => c.slot === 'counterweight' && c.label.includes('R+0.75/H-0.25')),
      'Tuning updates counterweight component snapshot'
    );

    // Rename Heirloom: XSS sanitization + clean custom name + bounds
    const xssClean = sanitizeHeirloomName('<script>alert(1)</script><b>Iron Fang</b> javascript:void(0)');
    check(
      !xssClean.includes('<') &&
        !xssClean.includes('>') &&
        !xssClean.toLowerCase().includes('script') &&
        !xssClean.toLowerCase().includes('javascript'),
      `sanitizeHeirloomName strips XSS/script vectors (got "${xssClean}")`
    );
    check(
      sanitizeHeirloomName('A'.repeat(90)).length === HEIRLOOM_NAME_MAX,
      `sanitizeHeirloomName bounds names to ${HEIRLOOM_NAME_MAX} chars`
    );
    const badRename = renameTrackedHeirloom(s, heirloom.id, '<script>alert(1)</script>');
    check(!badRename.ok, 'Pure XSS payload with no clean name is rejected');

    const goodRename = renameTrackedHeirloom(s, heirloom.id, '  Ironspire Fang  ');
    check(goodRename.ok === true && goodRename.name === 'Ironspire Fang', 'Clean heirloom rename succeeds');

    // Save/reload persistence check for BOTH custom name and Reach/Handling tuning
    const reloaded = roundTrip(s);
    const reloadedList = buildLivingHeirloomList(reloaded);
    check(
      reloadedList[0]?.item.name === 'Ironspire Fang',
      'Custom heirloom name persists across save/reload'
    );
    const reloadedTuning = getTrackedWeaponTuning(reloaded, heirloom.id);
    check(
      reloadedTuning.reachSlider === 0.75 && reloadedTuning.handlingSlider === -0.25,
      'Reach/Handling tuning persists across save/reload'
    );

    // Salvage Raider Gear for Blueprint: disabled/blocked when stash empty, real consumption when stocked
    check(getSalvageableWeapons(s).length === 0, 'Empty weaponStash offers zero salvageable weapons');
    const steelBeforeEmpty = s.resources.steel;
    const emptySalvage = salvageStoredWeaponForBlueprint(s, 'rifle');
    check(
      !emptySalvage.ok && s.resources.steel === steelBeforeEmpty,
      'Salvage fails honestly with zero free steel when no weapon is stored'
    );

    s.weaponStash = { rifle: 1 };
    check(getSalvageableWeapons(s).length === 1, 'Stored raider rifle appears as salvageable');
    const steelBefore = s.resources.steel;
    const woodBefore = s.resources.wood;
    const salvRes = salvageStoredWeaponForBlueprint(s, 'rifle');
    check(salvRes.ok === true, 'Salvage Raider Gear succeeds when stored rifle exists');
    check(
      (s.weaponStash.rifle ?? 0) === 0,
      'Salvaging consumes exact 1 stored rifle from weaponStash'
    );
    check(
      s.resources.steel > steelBefore && s.resources.wood > woodBefore,
      'Salvaging recovers honest steel and wood scrap'
    );
    check(
      listUnlockedSalvageParts(s).length >= 2 && listModularBlueprints(s, 'weapon').length >= 1,
      'Salvaging unlocks modular parts and saves a Clan Blueprint'
    );
    const secondTry = salvageStoredWeaponForBlueprint(s, 'rifle');
    check(!secondTry.ok, 'Cannot double-salvage once weapon stash is empty');
  }

  // ---------------------------------------------------------------------------
  // 3. Interactive Forgeable Prosthetics & Physical Expert Manuals
  // ---------------------------------------------------------------------------
  {
    const s = makeBlankColony(101053);
    const smith = s.pawns[0];
    smith.skills.construction = 10;

    // Without a Forge, all 4 prosthetics are honestly blocked
    const noForgeRow = evaluateProstheticForgeRow(s, 'steel_hook');
    check(
      !noForgeRow.canForge && Boolean(noForgeRow.blockedReason?.includes('Forge')),
      'Prosthetic forging is disabled with honest Forge requirement when no forge exists'
    );
    const steelBeforeNoForge = s.resources.steel;
    const failNoForge = triggerForgeProsthetic(s, 'steel_hook');
    check(
      !failNoForge.ok && s.resources.steel === steelBeforeNoForge,
      'triggerForgeProsthetic refuses to forge without operational forge and spends zero resources'
    );

    // Place operational forge and forge all 4 locally forgeable prosthetics
    placeStructure(s, 20, 20, 'forge');
    markGridDirty(s);

    const steelStart = s.resources.steel;
    const woodStart = s.resources.wood;
    let expectedSteelCost = 0;
    let expectedWoodCost = 0;
    for (const kind of FORGEABLE_PROSTHETICS) {
      const row = evaluateProstheticForgeRow(s, kind);
      check(row.canForge === true, `${kind} becomes forgeable once operational forge + skill + materials exist`);
      const res = triggerForgeProsthetic(s, kind);
      check(res.ok === true && res.stockCount === 1, `Forged ${kind} into prosthetic stock`);
      expectedSteelCost += PROSTHETIC_CATALOG[kind].forgeSteelCost ?? PROSTHETIC_CATALOG[kind].steelCost;
      expectedWoodCost += PROSTHETIC_CATALOG[kind].forgeWoodCost ?? 0;
    }
    check(
      s.resources.steel === steelStart - expectedSteelCost &&
        s.resources.wood === woodStart - expectedWoodCost,
      'Forging all 4 prosthetics deducts exact real Steel and Wood costs'
    );
    const stock = getAvailableProstheticStock(s);
    check(
      FORGEABLE_PROSTHETICS.every((k) => (stock[k] ?? 0) === 1),
      'getAvailableProstheticStock reports stock=1 for Steel Hook, Clockwork Hand, Spring Leg, Field Eye'
    );

    // Insufficient steel disables forging honestly
    s.resources.steel = 2;
    const lowSteelRow = evaluateProstheticForgeRow(s, 'clockwork_hand');
    check(
      !lowSteelRow.canForge && Boolean(lowSteelRow.blockedReason?.includes('steel')),
      'Insufficient steel disables prosthetic forging with honest shortage reason'
    );

    // Physical Expert Manuals: authoring, +35% learning / +1 quality floor, preservation after author death
    const woodBeforeManual = s.resources.wood;
    const manualRes = triggerAuthorExpertManual(s, smith.id, 'construction');
    check(manualRes.ok === true && Boolean(manualRes.manual), 'Lv 10 specialist writes physical Construction manual');
    check(
      s.resources.wood === woodBeforeManual - EXPERT_MANUAL_WOOD_COST,
      'Authoring physical expert manual spends real wood cost'
    );

    const vmWithManual = buildCivilizationEraViewModel(s);
    check(vmWithManual.manuals.length === 1, 'View model lists preserved physical expert manual');
    check(
      vmWithManual.manuals[0].authorName === smith.name &&
        vmWithManual.manuals[0].skillLabel === 'Construction' &&
        vmWithManual.manuals[0].learningBonusPct === 35 &&
        vmWithManual.manuals[0].qualityFloorBonus === 1,
      'Expert manual shows author, skill domain, +35% learning, and +1 quality floor bonus'
    );

    // Author dies -> manual survives and preserves legacy!
    smith.dead = true;
    const vmAfterLoss = buildCivilizationEraViewModel(s);
    check(
      vmAfterLoss.manuals[0].authorStatus === 'deceased' &&
        vmAfterLoss.manuals[0].preservedAfterAuthorLoss === true &&
        vmAfterLoss.manuals[0].learningBonusPct === 35,
      'Physical expert manual survives specialist death and keeps +35% learning / +1 quality floor'
    );

    // Undocumented medical specialist dies -> surfaces Lost Craft Mastery alert honestly
    const doc = s.pawns[2];
    doc.skills.medical = 9;
    doc.dead = true;
    const vmLostMastery = buildCivilizationEraViewModel(s);
    check(
      vmLostMastery.lostMasteries.some((lm) => lm.skill === 'medical' && lm.penaltyPct === 20),
      'Undocumented deceased specialist triggers honest -20% Lost Craft Mastery warning'
    );

    // Write a second manual via writeExpertManual directly and confirm save/reload persistence of prosthetics & manuals
    const scholar = s.pawns[1];
    scholar.skills.intellectual = 10;
    check(writeExpertManual(s, scholar, 'intellectual').ok === true, 'Second specialist writes Intellectual manual');
    const reloaded = roundTrip(s);
    const reloadedVm = buildCivilizationEraViewModel(reloaded);
    check(
      reloadedVm.totalProstheticStock === 4 && reloadedVm.manuals.length === 2,
      'Forged prosthetics and physical expert manuals survive save/reload'
    );
  }

  // ---------------------------------------------------------------------------
  // 4. Static UI Quality Guards (100% English, >=44px Touch Targets, Key Controls)
  // ---------------------------------------------------------------------------
  {
    const root = resolveProjectRoot();
    const eraSrc = fs.readFileSync(path.join(root, 'src', 'components', 'EraForgeRoadmapModal.tsx'), 'utf8');
    const prodSrc = fs.readFileSync(path.join(root, 'src', 'components', 'Production.tsx'), 'utf8');
    const weaponSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WeaponOrders.tsx'), 'utf8');

    const forbiddenNonEnglishUi =
      /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;
    const touchTargetRegex = /\b(?:min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b)/g;

    for (const [file, src] of [
      ['EraForgeRoadmapModal.tsx', eraSrc],
      ['Production.tsx', prodSrc],
      ['WeaponOrders.tsx', weaponSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!forbiddenNonEnglishUi.test(stripped), `100% English UI check passes for ${file}`);
      const touchCount = (src.match(touchTargetRegex) ?? []).length;
      check(touchCount >= 4, `${file} enforces >=44px touch targets (found ${touchCount})`);
    }

    check(
      eraSrc.includes('Era Roadmap') &&
        eraSrc.includes('Forgeable Prosthetics') &&
        eraSrc.includes('Physical Expert Manuals') &&
        eraSrc.includes('CDDA Tool Quality Tiers'),
      'EraForgeRoadmapModal.tsx exposes Era Roadmap, CDDA Tool Tiers, Prosthetics & Expert Manuals UI'
    );
    check(
      prodSrc.includes('EraProgressionHeader') &&
        prodSrc.includes('ProstheticsAndManualsPanel') &&
        prodSrc.includes('EraForgeRoadmapModal'),
      'Production.tsx wires EraProgressionHeader, ProstheticsAndManualsPanel, and EraForgeRoadmapModal'
    );
    check(
      weaponSrc.includes('Living Heirloom Forge') &&
        weaponSrc.includes('Tune Reach ↔ Handling') &&
        weaponSrc.includes('Rename Heirloom') &&
        weaponSrc.includes('Salvage Raider Gear for Blueprint'),
      'WeaponOrders.tsx exposes Living Heirloom Forge, Reach/Handling Tuning, Rename, and Raider Salvage UI'
    );
  }

  return {
    assertions,
    detail:
      '5-Era Civilization Progression (Camp -> Sovereign City), 8 District Milestones, CDDA Tool Quality Tiers (T1-T3), Cold Cellar shelf-life, Living Heirloom Forge (7-tier badges, 4 modular slots, Reach/Handling tuning, sanitized Rename, Raider Salvage), Forgeable Prosthetics & Physical Expert Manuals, save/reload & >=44px English UI',
  };
}

export const runAllTests = runWave10EraForgeUiTests;
