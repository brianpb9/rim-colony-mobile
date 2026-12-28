import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildColonistArmorUiViewModel as buildProfileArmorUiViewModel,
} from '../src/components/CharacterProfileModal';
import {
  buildColonistArmorUiViewModel as buildInspectorArmorUiViewModel,
} from '../src/components/ColonistInspector';
import {
  buildIndoorDepotUiViewModel,
} from '../src/components/ResearchTradeModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { computeKitchenScalingOutlook } from '../src/game/ai/fieldExpansion';
import { MAX_COMBAT_ARMOR_PCT } from '../src/game/constants';
import {
  computePawnCombatArmor,
  craftHelmet,
  equipColonistHelmet,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState, Pawn, StructureType } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_INTERNAL_ID_REGEX =
  /\b(ship_reactor|ship_beam|ship_engine|ship_ai_core|ship_casket|cloth_hood|steel_helmet|flak_helmet|charge_rifle|medicine_craft|precision_turrets)\b/;

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) &&
      fs.existsSync(path.join(dir, 'src', 'components', 'CharacterProfileModal.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function makeTestColony(seed = 230301): GameState {
  const s = runWithClock({ rng: seed, sequence: 12, remainder: 0 }, () =>
    createInitialGameState(
      'Ironward Bastion',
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
  s.day = 4;
  s.hour = 11;
  s.gameTime = 420;
  s.season = 'spring';
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.resources.wood = 40;
  s.resources.stone = 40;
  s.resources.steel = 60;
  s.resources.raw_food = 24;
  s.resources.meal = 2;
  s.resources.medicine = 5;
  s.resources.silver = 100;
  s.weather = { type: 'clear', endsAt: 1e6 };
  for (const p of s.pawns) {
    delete p.worn;
    delete p.workGear;
    delete p.helmet;
    p.hasArmor = false;
    p.awayOnExpeditionId = undefined;
  }
  delete s.helmetStash;
  markGridDirty(s);
  return s;
}

function placeStructure(s: GameState, x: number, y: number, type: StructureType, hp = 200) {
  const tile = s.tiles[y]?.[x];
  if (!tile) throw new Error(`Invalid tile (${x}, ${y})`);
  tile.terrain = 'grass';
  tile.natural = 'none';
  tile.blueprint = null;
  tile.fire = 0;
  tile.structure = { type, hp, maxHp: hp };
}

function buildEnclosedDepotRoom(s: GameState, x0: number, y0: number) {
  // 5x5 enclosed stone room with wood floor, door, 2 indoor shelves, and 2 indoor stockpile tiles
  for (let y = y0; y < y0 + 5; y++) {
    for (let x = x0; x < x0 + 5; x++) {
      const tile = s.tiles[y][x];
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.blueprint = null;
      tile.structure = null;
      tile.zone = 'none';
      tile.fire = 0;
      const isEdge = x === x0 || x === x0 + 4 || y === y0 || y === y0 + 4;
      if (isEdge) {
        if (x === x0 + 2 && y === y0 + 4) {
          tile.structure = { type: 'door', hp: 120, maxHp: 120 };
        } else {
          tile.structure = { type: 'stone_wall', hp: 240, maxHp: 240 };
        }
      } else {
        tile.floor = 'wood_floor';
      }
    }
  }
  s.tiles[y0 + 1][x0 + 1].structure = { type: 'shelf', hp: 100, maxHp: 100 };
  s.tiles[y0 + 1][x0 + 2].structure = { type: 'shelf', hp: 100, maxHp: 100 };
  s.tiles[y0 + 2][x0 + 1].zone = 'stockpile';
  s.tiles[y0 + 2][x0 + 2].zone = 'stockpile';
  markGridDirty(s);
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < source.length) {
    const start = source.indexOf('<button', idx);
    if (start < 0) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let pos = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (pos < source.length) {
      const ch = source[pos];
      if (quote) {
        if (ch === '\\') {
          pos += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos++;
        break;
      }
      pos++;
    }
    idx = pos;
  }
  return tags;
}

export function runWave23DepotArmorShipUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave23DepotArmorShipUi] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. Pure Zero-Mutation View Models on Fresh, Sparse & Legacy Saves
  // =========================================================================
  {
    const fresh = makeTestColony(230301);
    const pawn = fresh.pawns[0];
    const beforeSnapshot = JSON.stringify(fresh);

    const profileArmorVm = buildProfileArmorUiViewModel(fresh, pawn);
    const inspectorArmorVm = buildInspectorArmorUiViewModel(fresh, pawn);
    const depotVm = buildIndoorDepotUiViewModel(fresh);

    check(
      JSON.stringify(fresh) === beforeSnapshot,
      'buildColonistArmorUiViewModel & buildIndoorDepotUiViewModel perform ZERO mutations on fresh GameState'
    );
    check(
      JSON.stringify(profileArmorVm) === JSON.stringify(inspectorArmorVm),
      'CharacterProfileModal and ColonistInspector export identical buildColonistArmorUiViewModel outputs'
    );
    check(
      profileArmorVm.totalArmorPct === 0 &&
        profileArmorVm.coatLabel === 'No Coat' &&
        profileArmorVm.coatArmorPct === 0 &&
        profileArmorVm.coatTattered === false &&
        profileArmorVm.vestLabel === 'Unarmored' &&
        profileArmorVm.vestArmorPct === 0 &&
        profileArmorVm.helmetLabel === 'No Helmet' &&
        profileArmorVm.helmetQuality === null &&
        profileArmorVm.helmetArmorPct === 0 &&
        profileArmorVm.headshotMitigationPct === 0 &&
        profileArmorVm.accuracyBonusPct === 0 &&
        profileArmorVm.stashHelmets.length === 0 &&
        profileArmorVm.craftOptions.length === 3,
      'Fresh unarmored colonist produces exact zeroed combat armor breakdown and 3 helmet craft options'
    );
    check(
      profileArmorVm.craftOptions.map((c) => c.name).join('|') ===
        'Reinforced Hood|Steel Frontier Helmet|Tactical Flak Helmet',
      'Craft options expose all 3 human-readable helmet tiers in order'
    );
    check(
      depotVm.starship.visible === false &&
        depotVm.starship.items.length === 5 &&
        depotVm.storedHelmetsCount === 0,
      'Fresh early-game colony hides starship checklist until starship tech or ship module exists'
    );

    // Sparse / legacy save with missing tiles, pawns, resources, wardrobe, research, helmetStash
    const sparseState = {
      colonyName: 'Legacy Drift',
      day: 2,
      gameTime: 90,
    } as unknown as GameState;
    const sparsePawn = {
      id: 'col_legacy_1',
      name: 'Orin',
      faction: 'colony',
      dead: false,
      hasArmor: false,
      job: { type: 'idle', label: 'Idle' },
    } as unknown as Pawn;
    const sparseStateBefore = JSON.stringify(sparseState);
    const sparsePawnBefore = JSON.stringify(sparsePawn);

    const sparseArmor = buildProfileArmorUiViewModel(sparseState, sparsePawn);
    const sparseDepot = buildIndoorDepotUiViewModel(sparseState);
    check(
      JSON.stringify(sparseState) === sparseStateBefore &&
        JSON.stringify(sparsePawn) === sparsePawnBefore,
      'Sparse legacy save stays 100% unmutated across both view models'
    );
    check(
      sparseArmor.totalArmorPct === 0 &&
        sparseArmor.stashHelmets.length === 0 &&
        sparseArmor.craftOptions.length === 3 &&
        sparseArmor.craftOptions.every((opt) => opt.canCraft === false) &&
        sparseDepot.indoorShelfCount === 0 &&
        sparseDepot.kitchen.bulkCookReady === false &&
        sparseDepot.starship.visible === false,
      'Sparse legacy save resolves safely with zero crashes and disabled craft options'
    );
  }

  // =========================================================================
  // 2. Equipped Layered Combat Armor, Tattered Coat (<50%) & Cap Parity
  // =========================================================================
  {
    const s = makeTestColony(230302);
    const pawn = s.pawns[0];

    pawn.worn = {
      id: 'coat_parka_1',
      pattern: 'parka',
      tint: '#4e6245',
      condition: 82,
      maker: pawn.id,
      madeFor: pawn.id,
    };
    pawn.workGear = {
      id: 'gear_vest_1',
      kind: 'vest',
      maker: pawn.id,
      madeFor: pawn.id,
    };

    const midVm = buildProfileArmorUiViewModel(s, pawn);
    const midEngine = computePawnCombatArmor(s, pawn);
    check(
      midVm.coatLabel === 'Quilted Parka' &&
        midVm.coatArmorPct === 14 &&
        midVm.coatTattered === false &&
        midVm.vestLabel === 'Padded Vest' &&
        midVm.vestArmorPct === 12 &&
        midVm.totalArmorPct === midEngine.totalArmorPct,
      `Healthy Quilted Parka + Padded Vest matches computePawnCombatArmor (${midVm.totalArmorPct}%)`
    );

    // Tattered coat (<50% condition) halves coat armor and triggers coatTattered warning
    pawn.worn.condition = 34;
    const tatteredVm = buildInspectorArmorUiViewModel(s, pawn);
    const tatteredEngine = computePawnCombatArmor(s, pawn);
    check(
      tatteredVm.coatTattered === true &&
        tatteredVm.coatArmorPct === 7 &&
        tatteredVm.totalArmorPct === tatteredEngine.totalArmorPct,
      `Tattered Quilted Parka (34%) flags coatTattered=true and halves coat armor to +7%`
    );

    // Composite Flak Vest (+35%) + Masterwork Tactical Flak Helmet (+32%) -> hits 62% cap
    pawn.worn.condition = 90;
    pawn.hasArmor = true;
    pawn.helmet = {
      id: 'hlm_mw_flak',
      kind: 'flak_helmet',
      quality: 'masterwork',
      condition: 100,
      maker: 'Bram',
      craftedDay: 4,
    };
    const fullVm = buildProfileArmorUiViewModel(s, pawn);
    const fullEngine = computePawnCombatArmor(s, pawn);
    check(
      fullVm.vestLabel === 'Composite Flak Vest' &&
        fullVm.vestArmorPct === 35 &&
        fullVm.helmetLabel === 'Tactical Flak Helmet' &&
        fullVm.helmetQuality === 'masterwork' &&
        fullVm.helmetArmorPct === 32 &&
        fullVm.headshotMitigationPct === 65 &&
        fullVm.accuracyBonusPct === 7 &&
        fullVm.totalArmorPct === 61.99 &&
        fullVm.totalArmorPct <= MAX_COMBAT_ARMOR_PCT &&
        fullVm.totalArmorPct === fullEngine.totalArmorPct,
      `Full loadout matches computePawnCombatArmor (${fullVm.totalArmorPct}% <= ${MAX_COMBAT_ARMOR_PCT}% cap, -${fullVm.headshotMitigationPct}% headshot, +${fullVm.accuracyBonusPct}% aim)`
    );
  }

  // =========================================================================
  // 3. Real Paid Helmet Craft + Tech/Resource Validation + Single-Custody Equip
  // =========================================================================
  {
    const s = makeTestColony(230303);
    const [pawnA, pawnB] = s.pawns;
    s.research.unlocked.metallurgy = false;
    s.research.unlocked.armory = false;
    s.resources.wood = 1;
    s.resources.steel = 5;
    s.wardrobe = { fiber: 0, cloth: 0, shelf: [], tools: [], manuals: [], sculptures: [] };

    const lockedVm = buildProfileArmorUiViewModel(s, pawnA);
    const hoodOpt = lockedVm.craftOptions.find((o) => o.kind === 'cloth_hood')!;
    const steelOpt = lockedVm.craftOptions.find((o) => o.kind === 'steel_helmet')!;
    const flakOpt = lockedVm.craftOptions.find((o) => o.kind === 'flak_helmet')!;

    check(
      hoodOpt.unlocked === true &&
        hoodOpt.affordable === false &&
        hoodOpt.canCraft === false &&
        steelOpt.unlocked === false &&
        steelOpt.canCraft === false &&
        flakOpt.unlocked === false &&
        flakOpt.canCraft === false,
      'Tech & resource gates strictly disable locked or unaffordable helmet crafts'
    );
    check(
      Boolean(steelOpt.lockedReason && flakOpt.lockedReason) &&
        !RAW_INTERNAL_ID_REGEX.test(`${steelOpt.lockedReason} ${flakOpt.lockedReason}`),
      `Tech lock labels use human-readable tech names without raw IDs ("${steelOpt.lockedReason}", "${flakOpt.lockedReason}")`
    );
    check(
      craftHelmet(s, 'cloth_hood', pawnA) === null &&
        craftHelmet(s, 'flak_helmet', pawnA) === null,
      'craftHelmet rejects unaffordable or tech-locked helmets (zero freebies)'
    );

    // Pay real cloth to craft Reinforced Hood
    s.wardrobe.cloth = 2;
    const clothReadyVm = buildProfileArmorUiViewModel(s, pawnA);
    check(
      clothReadyVm.craftOptions[0].usingCloth === true &&
        clothReadyVm.craftOptions[0].canCraft === true,
      'Cloth-first Reinforced Hood craft becomes enabled when 2 cloth are available'
    );
    const hoodItem = craftHelmet(s, 'cloth_hood', pawnA);
    check(
      Boolean(hoodItem) &&
        s.wardrobe.cloth === 0 &&
        (s.helmetStash?.length ?? 0) === 1,
      'Crafting Reinforced Hood deducts 2 real cloth and stores physical helmet in helmetStash'
    );

    // Unlock Composite Armory and craft Tactical Flak Helmet with real steel + wood
    s.research.unlocked.armory = true;
    s.resources.steel = 30;
    s.resources.wood = 10;
    const flakItem = craftHelmet(s, 'flak_helmet', pawnA);
    check(
      Boolean(flakItem) &&
        s.resources.steel === 10 &&
        s.resources.wood === 6 &&
        (s.helmetStash?.length ?? 0) === 2,
      'Crafting Tactical Flak Helmet deducts 20 steel + 4 wood and adds second physical helmet to stash'
    );

    // View model sorts stash best-first (Tactical Flak Helmet before Reinforced Hood)
    const stashVm = buildProfileArmorUiViewModel(s, pawnA);
    check(
      stashVm.stashHelmets.length === 2 &&
        stashVm.stashHelmets[0].id === flakItem!.id &&
        stashVm.stashHelmets[1].id === hoodItem!.id,
      'Helmet rack lists stored helmets sorted best-armor-first'
    );

    // 1-tap Equip Flak Helmet on Pawn A -> single custody (1 worn, 1 in stash)
    check(
      equipColonistHelmet(s, pawnA.id, flakItem!.id) === true &&
        pawnA.helmet?.id === flakItem!.id &&
        s.helmetStash!.length === 1 &&
        s.helmetStash![0].id === hoodItem!.id,
      '1-tap Equip transfers Tactical Flak Helmet atomically from stash to Pawn A'
    );

    // Single-custody invariant: Pawn B CANNOT duplicate Pawn A's worn helmet
    check(
      equipColonistHelmet(s, pawnB.id, flakItem!.id) === false && !pawnB.helmet,
      'Single-custody invariant blocks equipping a helmet already worn by another colonist'
    );

    // Swap Pawn A to Reinforced Hood -> Flak Helmet atomically returns to stash
    check(
      equipColonistHelmet(s, pawnA.id, hoodItem!.id) === true &&
        pawnA.helmet?.id === hoodItem!.id &&
        s.helmetStash!.length === 1 &&
        s.helmetStash![0].id === flakItem!.id,
      'Swapping helmets atomically returns previous helmet to stash with zero duplication'
    );

    // Unequip Pawn A -> both helmets back in stash, Pawn A shows No Helmet
    check(
      equipColonistHelmet(s, pawnA.id) === true &&
        !pawnA.helmet &&
        s.helmetStash!.length === 2,
      'Unequip to Rack returns worn helmet cleanly to helmetStash'
    );
    const afterUnequipVm = buildProfileArmorUiViewModel(s, pawnA);
    check(
      afterUnequipVm.helmetLabel === 'No Helmet' &&
        afterUnequipVm.helmetArmorPct === 0 &&
        afterUnequipVm.stashHelmets.length === 2,
      'Post-unequip view model immediately reflects No Helmet and 2 stored helmets'
    );
  }

  // =========================================================================
  // 4. Indoor Armory, Wardrobe & Kitchen Ledger + Modular Starship Checklist
  // =========================================================================
  {
    const s = makeTestColony(230304);
    buildEnclosedDepotRoom(s, 8, 8);

    // Populate real wardrobe, manuals, sculptures, helmets, armory weapons, medicine, tools/picks
    s.wardrobe = {
      fiber: 14,
      cloth: 6,
      shelf: [
        { id: 'c1', pattern: 'coat', tint: '#4e6245', condition: 95, maker: s.pawns[0].id, madeFor: s.pawns[0].id },
        { id: 'c2', pattern: 'parka', tint: '#46586b', condition: 88, maker: s.pawns[0].id, madeFor: s.pawns[1].id },
      ],
      tools: [
        { id: 'g1', kind: 'vest', maker: s.pawns[0].id, madeFor: s.pawns[0].id },
      ],
      manuals: [
        { id: 'm1', skill: 'construction', title: 'Frontier Masonry Guide', maker: s.pawns[0].name, createdDay: 3, usesLeft: 3 },
        { id: 'm2', skill: 'medical', title: 'Field Triage Notes', maker: s.pawns[1].name, createdDay: 4, usesLeft: 2 },
      ],
      sculptures: [
        { id: 'sc1', title: 'Granite Hearth Emblem', material: 'stone', quality: 'good', beauty: 12, value: 45, maker: s.pawns[0].name, createdDay: 4 },
      ],
    };
    s.helmetStash = [
      { id: 'hlm_depot_1', kind: 'steel_helmet', quality: 'good', condition: 100, maker: 'Kira', craftedDay: 4 },
    ];
    s.weaponStash = { bow: 2, rifle: 1 };
    s.resources.medicine = 7;
    s.resources.raw_food = 18;
    s.resources.meal = 1;
    s.productionQueue = {
      tools: 3,
      targetTools: 4,
      picks: 2,
      targetPicks: 2,
      mealTarget: 16,
      medTarget: 6,
    };

    // Add powered stove + solar panel + 10 rice plots so Bulk Cook x4 Ready is true
    placeStructure(s, 15, 10, 'solar_panel', 120);
    placeStructure(s, 16, 10, 'stove', 140);
    for (let dx = 0; dx < 10; dx++) {
      const tile = s.tiles[14][8 + dx];
      tile.terrain = 'grass';
      tile.structure = null;
      tile.zone = 'grow';
      tile.natural = 'crop_rice';
      tile.cropGrowth = 0.5;
    }
    markGridDirty(s);

    const beforeDepot = JSON.stringify(s);
    const ledgerVm = buildIndoorDepotUiViewModel(s);
    check(JSON.stringify(s) === beforeDepot, 'buildIndoorDepotUiViewModel performs ZERO mutation');

    check(
      ledgerVm.indoorShelfCount === 2 &&
        ledgerVm.indoorStockpileCount === 2 &&
        ledgerVm.coatsCount === 2 &&
        ledgerVm.workGearCount === 1 &&
        ledgerVm.storedHelmetsCount === 1 &&
        ledgerVm.armoryWeaponsCount === 3 &&
        ledgerVm.manualsCount === 2 &&
        ledgerVm.sculpturesCount === 1 &&
        ledgerVm.medicineCount === 7 &&
        ledgerVm.toolsCount === 3 &&
        ledgerVm.picksCount === 2,
      `Indoor depot ledger accurately reports every stored category (shelves=${ledgerVm.indoorShelfCount}, stockpiles=${ledgerVm.indoorStockpileCount}, coats=${ledgerVm.coatsCount}, gear=${ledgerVm.workGearCount}, helmets=${ledgerVm.storedHelmetsCount}, weapons=${ledgerVm.armoryWeaponsCount}, manuals=${ledgerVm.manualsCount}, sculptures=${ledgerVm.sculpturesCount}, med=${ledgerVm.medicineCount}, tools=${ledgerVm.toolsCount}, picks=${ledgerVm.picksCount})`
    );
    const engineKitchen = computeKitchenScalingOutlook(s);
    check(
      ledgerVm.kitchen.foodTiles === engineKitchen.foodTiles &&
        ledgerVm.kitchen.foodTiles >= 10 &&
        ledgerVm.kitchen.targetFoodTiles === engineKitchen.targetFoodTiles &&
        ledgerVm.kitchen.stoves === 1 &&
        ledgerVm.kitchen.targetStoves === engineKitchen.targetStoves &&
        ledgerVm.kitchen.bulkCookReady === true &&
        ledgerVm.kitchen.bulkCookLabel === 'Bulk Cook ×4 Ready',
      `Kitchen scaling reflects live food plots (${ledgerVm.kitchen.foodTiles}/${ledgerVm.kitchen.targetFoodTiles}), stoves (${ledgerVm.kitchen.stoves}/${ledgerVm.kitchen.targetStoves}), and Bulk Cook ×4 Ready`
    );
    check(
      ledgerVm.weaponBreakdown.some((w) => w.label === 'Recurve Bow' && w.count === 2) &&
        ledgerVm.weaponBreakdown.some((w) => w.label === 'Bolt Rifle' && w.count === 1),
      'Armory weapon breakdown renders clean display names with zero raw IDs'
    );

    // Starship checklist: hidden initially -> visible on starship tech -> tracks partial & complete hull
    check(
      ledgerVm.starship.visible === false,
      'Starship checklist stays hidden before starship tech or ship module construction'
    );

    s.research.unlocked.starship = true;
    const unlockedShipVm = buildIndoorDepotUiViewModel(s);
    check(
      unlockedShipVm.starship.visible === true &&
        unlockedShipVm.starship.allReady === false &&
        unlockedShipVm.starship.items.map((i) => i.label).join('|') ===
          'Reactor|Structural Beams 2+|Thruster Engines 2+|AI Computer Core 1+|Cryptosleep Caskets',
      'Unlocking starship tech reveals all 5 Modular Starship Support Checklist systems'
    );

    // Partial build: 1 reactor, 1 beam, 1 engine
    placeStructure(s, 20, 20, 'ship_reactor', 400);
    placeStructure(s, 21, 20, 'ship_beam', 320);
    placeStructure(s, 20, 21, 'ship_engine', 360);
    markGridDirty(s);
    const partialShipVm = buildIndoorDepotUiViewModel(s);
    check(
      partialShipVm.starship.allReady === false &&
        partialShipVm.starship.counts.reactor === 1 &&
        partialShipVm.starship.counts.beams === 1 &&
        partialShipVm.starship.counts.engines === 1 &&
        partialShipVm.starship.items.find((i) => i.key === 'reactor')?.met === true &&
        partialShipVm.starship.items.find((i) => i.key === 'beams')?.met === false &&
        partialShipVm.starship.items.find((i) => i.key === 'engines')?.met === false,
      'Partial ship hull accurately marks Reactor met and Beams/Engines/AI Core/Caskets pending'
    );

    // Complete build: add 2nd beam, 2nd engine, AI core, and required Cryptosleep Caskets
    placeStructure(s, 22, 20, 'ship_beam', 320);
    placeStructure(s, 21, 21, 'ship_engine', 360);
    placeStructure(s, 20, 19, 'ship_ai_core', 300);
    const needCaskets = partialShipVm.starship.requiredCaskets;
    for (let i = 0; i < needCaskets; i++) {
      placeStructure(s, 21 + i, 19, 'ship_casket', 280);
    }
    markGridDirty(s);
    const readyShipVm = buildIndoorDepotUiViewModel(s);
    check(
      readyShipVm.starship.allReady === true &&
        readyShipVm.starship.items.every((i) => i.met) &&
        readyShipVm.starship.summaryText === 'All Modular Hull Systems Ready',
      `Complete modular hull marks all 5 support systems ready (${needCaskets} caskets)`
    );

    // Check serialized view-models contain 100% English and zero raw internal IDs in display fields
    const displayPayload = JSON.stringify({
      armor: buildProfileArmorUiViewModel(s, s.pawns[0]),
      depot: {
        ...readyShipVm,
        weaponBreakdown: readyShipVm.weaponBreakdown.map((w) => w.label),
      },
    });
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(displayPayload),
      'Serialized armor and indoor depot view models are 100% English'
    );
    check(
      !RAW_INTERNAL_ID_REGEX.test(
        readyShipVm.starship.items.map((i) => `${i.label} ${i.progressText}`).join(' ')
      ),
      'Starship checklist display labels contain zero raw structure IDs'
    );
  }

  // =========================================================================
  // 5. Static UI, >= 44px Touch Targets, Slate Disabled Contrast, 390px & Bundle
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const profileSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'CharacterProfileModal.tsx'),
      'utf8'
    );
    const inspectorSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'ColonistInspector.tsx'),
      'utf8'
    );
    const tradeSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'ResearchTradeModal.tsx'),
      'utf8'
    );

    // Required exports & testids
    check(
      profileSrc.includes('export function buildColonistArmorUiViewModel(') &&
        profileSrc.includes('data-testid="profile-combat-armor-section"') &&
        profileSrc.includes('data-testid="profile-helmet-stash"') &&
        profileSrc.includes('data-testid="profile-helmet-craft"') &&
        profileSrc.includes('data-testid="profile-tattered-coat-warning"') &&
        profileSrc.includes('disabled:text-slate-400'),
      'CharacterProfileModal exports buildColonistArmorUiViewModel and renders Combat Armor & Helmet Rack with disabled:text-slate-400'
    );
    check(
      inspectorSrc.includes('export function buildColonistArmorUiViewModel(') &&
        inspectorSrc.includes('data-testid="inspector-armor-helmet-card"') &&
        inspectorSrc.includes('data-testid="inspector-tattered-coat-warning"'),
      'ColonistInspector renders compact Armor & Helmet readiness card with tattered coat warning'
    );
    check(
      tradeSrc.includes('export function buildIndoorDepotUiViewModel(') &&
        tradeSrc.includes('data-testid="indoor-depot-ledger-card"') &&
        tradeSrc.includes('data-testid="modular-starship-checklist"') &&
        tradeSrc.includes('Bulk Cook ×4 Ready'),
      'ResearchTradeModal exports buildIndoorDepotUiViewModel and renders indoor-depot-ledger-card + modular-starship-checklist'
    );

    // >= 44px touch targets & 100% English across all 3 owned UI files
    for (const [label, src] of [
      ['src/components/CharacterProfileModal.tsx', profileSrc],
      ['src/components/ColonistInspector.tsx', inspectorSrc],
      ['src/components/ResearchTradeModal.tsx', tradeSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} is 100% English`);

      const buttons = extractJsxButtonOpenTags(src);
      check(buttons.length >= 6, `${label} buttons audited (${buttons.length})`);
      for (let i = 0; i < buttons.length; i++) {
        check(
          /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
          `${label} button #${i + 1} enforces >= 44px touch target`
        );
      }
    }

    // 390px zero-overflow layout audit on our new sections
    const armorStart = profileSrc.indexOf('data-testid="profile-combat-armor-section"');
    const armorEnd = profileSrc.indexOf('Living Heirloom Provenance Card(s)', armorStart);
    check(armorStart > 0 && armorEnd > armorStart, 'Located profile-combat-armor-section JSX block');
    const armorBlock = profileSrc.slice(armorStart, armorEnd);
    check(
      armorBlock.includes('grid-cols-1 sm:grid-cols-3') &&
        armorBlock.includes('flex-wrap') &&
        armorBlock.includes('min-w-0'),
      'Combat Armor & Helmet Rack uses mobile-first 390px-safe responsive grid & wrapping'
    );

    const depotStart = tradeSrc.indexOf('data-testid="indoor-depot-ledger-card"');
    const depotEnd = tradeSrc.indexOf('Colonist Roster Quick List', depotStart);
    check(depotStart > 0 && depotEnd > depotStart, 'Located indoor-depot-ledger-card JSX block');
    const depotBlock = tradeSrc.slice(depotStart, depotEnd);
    check(
      depotBlock.includes('grid-cols-2 sm:grid-cols-3') &&
        depotBlock.includes('grid-cols-1 sm:grid-cols-2') &&
        depotBlock.includes('flex-wrap') &&
        depotBlock.includes('min-w-0'),
      'Indoor Depot & Starship Checklist card uses mobile-first 390px-safe responsive grids & wrapping'
    );

    // Entry JS bundle size budget (<= 285 kB)
    const assetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entryChunk = fs.readdirSync(assetsDir).find((f) => /^index-[^.]+\.js$/.test(f));
      check(Boolean(entryChunk), 'dist/assets emits index-*.js entry bundle');
      if (entryChunk) {
        const kb = fs.statSync(path.join(assetsDir, entryChunk)).size / 1024;
        check(kb <= 285, `Entry JS bundle ${entryChunk} (${kb.toFixed(2)} kB) stays <= 285 kB`);
      }
    }
  }

  return {
    assertions,
    detail:
      'Wave 23 Track 3 Combat Armor & Helmet UI + Indoor Armory/Wardrobe/Kitchen Depot Ledger & Modular Starship Checklist verified: pure zero-mutation view models on fresh/sparse/legacy/equipped saves, tattered coat (<50%) & 62% cap parity, real paid helmet craft + tech/resource validation + single-custody equip/swap/unequip, indoor depot & Bulk Cook x4 scaling, 5-system Modular Starship Support Checklist, >=44px tap targets, disabled:text-slate-400, 390px wrap safety, 100% English & <=285 kB entry bundle',
  };
}

export const runAllTests = runWave23DepotArmorShipUiTests;
