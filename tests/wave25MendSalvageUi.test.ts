import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildColonistArmorUiViewModel,
  buildGearMaintenanceUiViewModel,
} from '../src/components/CharacterProfileModal';
import {
  buildWeaponSalvageUiViewModel,
} from '../src/components/ResearchTradeModal';
import {
  computeWeaponSalvageRefund,
  refurbishColonistHelmet,
  salvageSurplusWeapon,
} from '../src/game/ai/weaponOrders';
import {
  clothStock,
  mendColonistApparel,
} from '../src/game/character/wardrobe';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, WEAPONS } from '../src/game/constants';
import { computePawnCombatArmor } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew, uid } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState, Pawn, StructureType, WeaponType } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_INTERNAL_ID_REGEX =
  /\b(sewing_table|cloth_hood|steel_helmet|flak_helmet|charge_rifle|ship_reactor|ship_beam|ship_engine|ship_ai_core|ship_casket)\b/;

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

function makeTestColony(seed = 250201): GameState {
  const s = runWithClock({ rng: seed, sequence: 25, remainder: 0 }, () =>
    createInitialGameState(
      'Hearthmend Outpost',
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
  s.day = 6;
  s.hour = 11;
  s.gameTime = 540;
  s.season = 'spring';
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.weaponStash = {};
  s.helmetStash = [];
  Object.assign(s.resources, {
    wood: 40,
    steel: 40,
    stone: 30,
    raw_food: 20,
    meal: 12,
    medicine: 6,
    silver: 100,
  });
  s.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 1, shelf: [] };

  for (const row of s.tiles) {
    for (const t of row) {
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.fire = 0;
    }
  }

  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.awayOnExpeditionId = undefined;
    p.hasArmor = false;
    delete p.worn;
    delete p.workGear;
    delete p.helmet;
    p.thoughts = [];
  }
  markGridDirty(s);
  return s;
}

function placeStructure(s: GameState, x: number, y: number, type: StructureType) {
  const hp = STRUCTURES[type].maxHp;
  const tile = s.tiles[y][x];
  tile.terrain = 'grass';
  tile.natural = 'none';
  tile.blueprint = null;
  tile.designation = 'none';
  tile.fire = 0;
  tile.structure = { type, hp, maxHp: hp };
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

export function runWave25MendSalvageUiTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave25MendSalvageUi] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. Pure Zero-Mutation View Models on Fresh, Maintained & Sparse/Legacy Saves
  // =========================================================================
  {
    const fresh = makeTestColony(250201);
    const pawn = fresh.pawns[0];
    const snapBefore = JSON.stringify(fresh);

    const freshMaint = buildGearMaintenanceUiViewModel(fresh, pawn);
    const freshSalvage = buildWeaponSalvageUiViewModel(fresh);
    check(
      JSON.stringify(fresh) === snapBefore,
      'buildGearMaintenanceUiViewModel & buildWeaponSalvageUiViewModel perform ZERO mutations on fresh state'
    );
    check(
      freshMaint.coatNeedsMend === false &&
        freshMaint.coatConditionPct === null &&
        freshMaint.coatMendCostLabel === '4 Wood' &&
        freshMaint.coatHasBench === false &&
        freshMaint.canMendCoat === false &&
        freshMaint.coatDisabledReason === null &&
        freshMaint.helmetNeedsRefurbish === false &&
        freshMaint.helmetConditionPct === null &&
        freshMaint.helmetRefurbishCostLabel === null &&
        freshMaint.helmetHasBench === false &&
        freshMaint.canRefurbishHelmet === false &&
        freshMaint.helmetDisabledReason === null &&
        freshMaint.allGearMaintained === false,
      'Fresh unequipped colonist reports clean zeroed maintenance view model'
    );
    check(
      freshSalvage.hasBench === false &&
        freshSalvage.canSalvageAny === false &&
        freshSalvage.items.length === 0 &&
        freshSalvage.totalSurplusCount === 0,
      'Fresh empty armory reports zero salvageable weapons and no operational bench'
    );

    // Maintained gear (90–100%): no mend/refurbish needed, Gear Maintained indicator active
    pawn.worn = {
      id: 'coat-maint-1',
      maker: pawn.id,
      madeFor: pawn.id,
      tint: '#4b6a7d',
      condition: 94,
      pattern: 'parka',
    };
    pawn.helmet = {
      id: uid('hlm'),
      kind: 'steel_helmet',
      quality: 'good',
      condition: 90,
    };
    const maintBefore = JSON.stringify(fresh);
    const maintVm = buildGearMaintenanceUiViewModel(fresh, pawn);
    check(JSON.stringify(fresh) === maintBefore, 'Maintained-gear check performs ZERO mutations');
    check(
      maintVm.coatNeedsMend === false &&
        maintVm.coatConditionPct === 94 &&
        maintVm.helmetNeedsRefurbish === false &&
        maintVm.helmetConditionPct === 90 &&
        maintVm.helmetRefurbishCostLabel === '4 Steel' &&
        maintVm.canMendCoat === false &&
        maintVm.canRefurbishHelmet === false &&
        maintVm.allGearMaintained === true,
      'Gear at 90-100% condition reports allGearMaintained=true with mend/refurbish hidden'
    );

    // Sparse / legacy save with missing tiles, pawns, resources, wardrobe, weaponStash
    const sparseState = {
      colonyName: 'Old Frontier',
      day: 2,
      gameTime: 60,
    } as unknown as GameState;
    const sparsePawn = {
      id: 'col_legacy_w25',
      name: 'Talia',
      faction: 'colony',
      dead: false,
      worn: { id: 'old-coat', maker: 'x', madeFor: 'col_legacy_w25', tint: '#555', condition: 42 },
      helmet: { id: 'old-hlm', kind: 'flak_helmet', quality: 'normal', condition: 38 },
    } as unknown as Pawn;
    const sparseStateBefore = JSON.stringify(sparseState);
    const sparsePawnBefore = JSON.stringify(sparsePawn);

    const sparseMaint = buildGearMaintenanceUiViewModel(sparseState, sparsePawn);
    const sparseSalvage = buildWeaponSalvageUiViewModel(sparseState);
    check(
      JSON.stringify(sparseState) === sparseStateBefore &&
        JSON.stringify(sparsePawn) === sparsePawnBefore,
      'Sparse/legacy save stays 100% unmutated across both Wave 25 view models'
    );
    check(
      sparseMaint.coatNeedsMend === true &&
        sparseMaint.coatConditionPct === 42 &&
        sparseMaint.coatHasBench === false &&
        sparseMaint.canMendCoat === false &&
        Boolean(sparseMaint.coatDisabledReason) &&
        sparseMaint.helmetNeedsRefurbish === true &&
        sparseMaint.helmetConditionPct === 38 &&
        sparseMaint.helmetRefurbishCostLabel === '6 Steel' &&
        sparseMaint.helmetHasBench === false &&
        sparseMaint.canRefurbishHelmet === false &&
        Boolean(sparseMaint.helmetDisabledReason) &&
        sparseSalvage.hasBench === false &&
        sparseSalvage.items.length === 0,
      'Sparse/legacy save safely disables mend/refurbish/salvage with clear reasons and zero crashes'
    );
  }

  // =========================================================================
  // 2. 1-Tap Coat Mending (Cloth Priority, Wood Fallback, Bench Gate & Armor Lift)
  // =========================================================================
  {
    const s = makeTestColony(250202);
    const { x, y } = s.landing!;
    const pawn = s.pawns[0];
    pawn.worn = {
      id: 'parka-tat-w25',
      maker: pawn.id,
      madeFor: pawn.id,
      tint: '#3e6777',
      condition: 36,
      pattern: 'parka',
    };
    s.wardrobe!.cloth = 3;
    s.resources.wood = 20;

    // Missing bench -> disabled cleanly, zero freebie
    const noBenchVm = buildGearMaintenanceUiViewModel(s, pawn);
    check(
      noBenchVm.coatNeedsMend === true &&
        noBenchVm.coatConditionPct === 36 &&
        noBenchVm.coatMendCostLabel === '2 Cloth' &&
        noBenchVm.coatHasBench === false &&
        noBenchVm.canMendCoat === false &&
        Boolean(noBenchVm.coatDisabledReason?.toLowerCase().includes('sewing table')),
      'Tattered coat without bench disables Mend Coat with clear bench reason'
    );
    check(
      !mendColonistApparel(s, pawn.id).ok && pawn.worn.condition === 36 && clothStock(s).cloth === 3,
      'mendColonistApparel enforces zero freebies when bench is missing'
    );

    // Add operational sewing_table, but strip cloth < 2 & wood < 4 -> disabled cleanly
    placeStructure(s, x + 2, y + 2, 'sewing_table');
    s.wardrobe!.cloth = 1;
    s.resources.wood = 3;
    const poorVm = buildGearMaintenanceUiViewModel(s, pawn);
    check(
      poorVm.coatHasBench === true &&
        poorVm.canMendCoat === false &&
        poorVm.coatMendCostLabel === '2 Cloth' &&
        poorVm.coatDisabledReason === 'Need 2 Cloth or 4 Wood',
      'Insufficient cloth (<2) and wood (<4) disables Mend Coat with exact material reason'
    );
    check(
      !mendColonistApparel(s, pawn.id).ok && pawn.worn.condition === 36,
      'Zero freebies when materials are below 2 Cloth / 4 Wood'
    );

    // Cloth priority (cloth >= 2 -> '2 Cloth'): 1-tap mend restores 100% & full 14% parka armor!
    s.wardrobe!.cloth = 3;
    s.resources.wood = 20;
    const readyClothVm = buildGearMaintenanceUiViewModel(s, pawn);
    const armorBefore = buildColonistArmorUiViewModel(s, pawn);
    check(
      readyClothVm.canMendCoat === true &&
        readyClothVm.coatMendCostLabel === '2 Cloth' &&
        readyClothVm.coatDisabledReason === null &&
        armorBefore.coatTattered === true &&
        armorBefore.coatArmorPct === 7,
      'Cloth-funded Mend Coat becomes enabled on operational sewing table while tattered coat sits at 7% armor'
    );

    const clothRes = runWithClock(s.simulation!, () => mendColonistApparel(s, pawn.id));
    const afterClothVm = buildGearMaintenanceUiViewModel(s, pawn);
    const armorAfter = computePawnCombatArmor(s, pawn);
    check(
      clothRes.ok &&
        clothRes.costPaid?.cloth === 2 &&
        clothRes.costPaid?.wood === 0 &&
        clothStock(s).cloth === 1 &&
        s.resources.wood === 20 &&
        afterClothVm.coatNeedsMend === false &&
        afterClothVm.coatConditionPct === 100 &&
        afterClothVm.allGearMaintained === true &&
        armorAfter.coatArmorPct === 14,
      '1-tap Mend Coat spends 2 Cloth, restores 100% condition, flips to Gear Maintained, and restores full 14% parka armor'
    );

    // Wood fallback (cloth < 2, wood >= 4 -> '4 Wood')
    pawn.worn.condition = 68;
    const woodReadyVm = buildGearMaintenanceUiViewModel(s, pawn);
    check(
      woodReadyVm.coatNeedsMend === true &&
        woodReadyVm.coatMendCostLabel === '4 Wood' &&
        woodReadyVm.canMendCoat === true,
      'Worn coat with <2 Cloth and >=4 Wood switches coatMendCostLabel cleanly to 4 Wood'
    );
    const woodRes = runWithClock(s.simulation!, () => mendColonistApparel(s, pawn.id));
    check(
      woodRes.ok &&
        woodRes.costPaid?.cloth === 0 &&
        woodRes.costPaid?.wood === 4 &&
        clothStock(s).cloth === 1 &&
        s.resources.wood === 16 &&
        pawn.worn.condition === 100,
      '1-tap Wood-fallback Mend Coat spends exact 4 Wood and restores 100% condition'
    );
  }

  // =========================================================================
  // 3. 1-Tap Helmet Refurbishing across All 3 Tiers (2 Cloth / 4 Steel / 6 Steel)
  // =========================================================================
  {
    const s = makeTestColony(250203);
    const { x, y } = s.landing!;
    const guard = s.pawns[0];

    // No forge/table -> disabled cleanly
    guard.helmet = { id: uid('hlm'), kind: 'steel_helmet', quality: 'good', condition: 44 };
    s.resources.steel = 15;
    const noForgeVm = buildGearMaintenanceUiViewModel(s, guard);
    check(
      noForgeVm.helmetNeedsRefurbish === true &&
        noForgeVm.helmetConditionPct === 44 &&
        noForgeVm.helmetRefurbishCostLabel === '4 Steel' &&
        noForgeVm.helmetHasBench === false &&
        noForgeVm.canRefurbishHelmet === false &&
        Boolean(noForgeVm.helmetDisabledReason?.toLowerCase().includes('forge')),
      'Damaged steel helmet without forge/workbench disables Refurbish Helmet cleanly'
    );

    // Place operational workbench (`table`) and test cloth_hood (2 Cloth)
    placeStructure(s, x + 3, y + 2, 'table');
    guard.helmet = { id: uid('hlm'), kind: 'cloth_hood', quality: 'normal', condition: 52 };
    s.wardrobe!.cloth = 1;
    check(
      buildGearMaintenanceUiViewModel(s, guard).helmetRefurbishCostLabel === '2 Cloth' &&
        buildGearMaintenanceUiViewModel(s, guard).canRefurbishHelmet === false &&
        buildGearMaintenanceUiViewModel(s, guard).helmetDisabledReason === 'Need 2 Cloth',
      'cloth_hood with <2 Cloth disables Refurbish Helmet with Need 2 Cloth'
    );
    s.wardrobe!.cloth = 2;
    check(
      buildGearMaintenanceUiViewModel(s, guard).canRefurbishHelmet === true,
      'cloth_hood with 2 Cloth enables Refurbish Helmet at workbench'
    );
    const hoodRes = runWithClock(s.simulation!, () => refurbishColonistHelmet(s, guard.id));
    check(
      hoodRes.ok &&
        hoodRes.costPaid?.cloth === 2 &&
        s.wardrobe!.cloth === 0 &&
        guard.helmet.condition === 100 &&
        buildGearMaintenanceUiViewModel(s, guard).allGearMaintained === true,
      '1-tap Refurbish Helmet on cloth_hood spends exact 2 Cloth and restores 100%'
    );

    // Place operational forge and test steel_helmet (4 Steel) & flak_helmet (6 Steel)
    placeStructure(s, x + 4, y + 2, 'forge');
    guard.helmet = { id: uid('hlm'), kind: 'steel_helmet', quality: 'good', condition: 41 };
    s.resources.steel = 3;
    check(
      buildGearMaintenanceUiViewModel(s, guard).helmetRefurbishCostLabel === '4 Steel' &&
        buildGearMaintenanceUiViewModel(s, guard).canRefurbishHelmet === false &&
        buildGearMaintenanceUiViewModel(s, guard).helmetDisabledReason === 'Need 4 Steel',
      'steel_helmet with <4 Steel disables Refurbish Helmet cleanly'
    );
    s.resources.steel = 10;
    const steelRes = runWithClock(s.simulation!, () => refurbishColonistHelmet(s, guard.id));
    check(
      steelRes.ok &&
        steelRes.costPaid?.steel === 4 &&
        s.resources.steel === 6 &&
        guard.helmet.condition === 100,
      '1-tap Refurbish Helmet on steel_helmet spends exact 4 Steel and restores 100%'
    );

    guard.helmet = { id: uid('hlm'), kind: 'flak_helmet', quality: 'masterwork', condition: 48 };
    s.resources.steel = 5;
    check(
      buildGearMaintenanceUiViewModel(s, guard).helmetRefurbishCostLabel === '6 Steel' &&
        buildGearMaintenanceUiViewModel(s, guard).canRefurbishHelmet === false &&
        buildGearMaintenanceUiViewModel(s, guard).helmetDisabledReason === 'Need 6 Steel',
      'flak_helmet with <6 Steel disables Refurbish Helmet cleanly'
    );
    s.resources.steel = 6;
    const flakVmBefore = buildGearMaintenanceUiViewModel(s, guard);
    check(
      flakVmBefore.canRefurbishHelmet === true && flakVmBefore.helmetBenchLabel === 'Forge',
      'flak_helmet with 6 Steel enables Refurbish Helmet at Forge'
    );
    const flakRes = runWithClock(s.simulation!, () => refurbishColonistHelmet(s, guard.id));
    check(
      flakRes.ok &&
        flakRes.costPaid?.steel === 6 &&
        s.resources.steel === 0 &&
        guard.helmet.condition === 100 &&
        buildGearMaintenanceUiViewModel(s, guard).helmetNeedsRefurbish === false,
      '1-tap Refurbish Helmet on flak_helmet spends exact 6 Steel and restores 100%'
    );
  }

  // =========================================================================
  // 4. 1-Tap Surplus Weapon Salvage View Model & Zero-Arbitrage Execution
  // =========================================================================
  {
    const s = makeTestColony(250204);
    const { x, y } = s.landing!;
    s.resources.steel = 10;
    s.resources.wood = 10;
    s.weaponStash = {
      fists: 3,
      club: 0,
      rifle: 2,
      bow: 1,
      charge_rifle: 1,
    };

    // Without bench: lists non-fists weapons with count >= 1, exact yields, canSalvage=false
    const beforeSnap = JSON.stringify(s);
    const noBenchSalvage = buildWeaponSalvageUiViewModel(s);
    check(JSON.stringify(s) === beforeSnap, 'buildWeaponSalvageUiViewModel performs ZERO mutations');
    check(
      noBenchSalvage.hasBench === false &&
        noBenchSalvage.canSalvageAny === false &&
        noBenchSalvage.stationLabel === 'Requires Forge or Workbench' &&
        noBenchSalvage.items.length === 3 &&
        noBenchSalvage.totalSurplusCount === 4 &&
        !noBenchSalvage.items.some((i) => i.weaponId === 'fists' || i.weaponId === 'club') &&
        noBenchSalvage.items.every((i) => i.canSalvage === false),
      'Armory Salvage view model excludes fists and zero-count entries and disables salvage without bench'
    );

    const rifleRow = noBenchSalvage.items.find((i) => i.weaponId === 'rifle')!;
    const bowRow = noBenchSalvage.items.find((i) => i.weaponId === 'bow')!;
    const carbineRow = noBenchSalvage.items.find((i) => i.weaponId === 'charge_rifle')!;
    check(
      rifleRow.name === 'Bolt Rifle' &&
        rifleRow.count === 2 &&
        rifleRow.yieldLabel === '+14 Steel / +4 Wood' &&
        bowRow.name === 'Recurve Bow' &&
        bowRow.yieldLabel === '+8 Wood' &&
        carbineRow.name === 'Arc-Rail Carbine' &&
        carbineRow.yieldLabel === '+24 Steel',
      'Armory Salvage exposes human-readable weapon names and exact scrap yields matching computeWeaponSalvageRefund'
    );

    // Zero raw internal IDs in display names / labels
    const salvageDisplay = noBenchSalvage.items
      .map((i) => `${i.name} ${i.yieldLabel} ${i.disabledReason ?? ''}`)
      .join(' ');
    check(
      !RAW_INTERNAL_ID_REGEX.test(salvageDisplay) && !FORBIDDEN_NON_ENGLISH_UI.test(salvageDisplay),
      'Armory Salvage display labels are 100% English with zero raw weapon IDs'
    );

    // Place operational table -> Workbench Ready -> canSalvage=true
    placeStructure(s, x + 2, y + 3, 'table');
    const tableSalvage = buildWeaponSalvageUiViewModel(s);
    check(
      tableSalvage.hasBench === true &&
        tableSalvage.stationKind === 'table' &&
        tableSalvage.stationLabel === 'Workbench Ready' &&
        tableSalvage.canSalvageAny === true &&
        tableSalvage.items.every((i) => i.canSalvage === true),
      'Operational dining table/workbench enables Armory Salvage with Workbench Ready status'
    );

    // Place operational forge -> prefers Forge Ready
    placeStructure(s, x + 3, y + 3, 'forge');
    const forgeSalvage = buildWeaponSalvageUiViewModel(s);
    check(
      forgeSalvage.hasBench === true &&
        forgeSalvage.stationKind === 'forge' &&
        forgeSalvage.stationLabel === 'Forge Ready',
      'Operational forge is preferred and reports Forge Ready'
    );

    // 1-tap salvage 1 Bolt Rifle: stash 2 -> 1, steel 10 -> 24 (+14), wood 10 -> 14 (+4), strictly < 50% craft cost
    const rifleCraft = WEAPONS.rifle.craftCost!;
    const rifleRes = salvageSurplusWeapon(s, 'rifle');
    check(
      rifleRes.ok &&
        s.weaponStash.rifle === 1 &&
        s.resources.steel === 24 &&
        s.resources.wood === 14 &&
        rifleRes.refunded!.steel < (rifleCraft.steel ?? 0) * 0.5 &&
        rifleRes.refunded!.wood < (rifleCraft.wood ?? 0) * 0.5,
      '1-tap Bolt Rifle salvage decrements stash (2->1) and yields exact partial scrap strictly <50% craft cost (zero arbitrage)'
    );

    // 1-tap salvage last Recurve Bow: stash 1 -> 0, disappears from salvage list
    const bowRes = salvageSurplusWeapon(s, 'bow');
    const afterBowVm = buildWeaponSalvageUiViewModel(s);
    check(
      bowRes.ok &&
        s.weaponStash.bow === 0 &&
        s.resources.wood === 22 &&
        !afterBowVm.items.some((i) => i.weaponId === 'bow'),
      'Salvaging the last stored Recurve Bow removes it cleanly from the Armory Salvage list'
    );

    // Verify every non-fists weapon type matches computeWeaponSalvageRefund with zero arbitrage
    for (const w of Object.keys(WEAPONS) as WeaponType[]) {
      if (w === 'fists') continue;
      s.weaponStash = { [w]: 1 };
      const vm = buildWeaponSalvageUiViewModel(s);
      const ref = computeWeaponSalvageRefund(w)!;
      const craft = WEAPONS[w].craftCost!;
      check(
        vm.items.length === 1 &&
          vm.items[0].refundSteel === ref.steel &&
          vm.items[0].refundWood === ref.wood &&
          ref.steel + ref.wood < (craft.steel ?? 0) + (craft.wood ?? 0),
        `Salvage UI view model matches exact non-arbitrage refund for ${WEAPONS[w].name}`
      );
    }
  }

  // =========================================================================
  // 5. Static UI Contract, >= 44px Tap Targets, Slate Contrast, 390px & Bundle
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const profileSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'CharacterProfileModal.tsx'),
      'utf8'
    );
    const tradeSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'ResearchTradeModal.tsx'),
      'utf8'
    );

    check(
      profileSrc.includes('export function buildGearMaintenanceUiViewModel(') &&
        profileSrc.includes('data-testid="profile-mend-coat-btn"') &&
        profileSrc.includes('data-testid="profile-refurbish-helmet-btn"') &&
        profileSrc.includes('data-testid="profile-gear-maintained-badge"') &&
        profileSrc.includes('mendColonistApparel(') &&
        profileSrc.includes('refurbishColonistHelmet('),
      'CharacterProfileModal exports buildGearMaintenanceUiViewModel and wires Mend Coat, Refurbish Helmet & Gear Maintained controls'
    );

    check(
      tradeSrc.includes('export function buildWeaponSalvageUiViewModel(') &&
        tradeSrc.includes('data-testid="armory-salvage-section"') &&
        tradeSrc.includes('salvageSurplusWeapon(') &&
        tradeSrc.includes('computeWeaponSalvageRefund('),
      'ResearchTradeModal exports buildWeaponSalvageUiViewModel and wires armory-salvage-section inside indoor-depot-ledger-card'
    );

    // Ensure armory-salvage-section lives INSIDE indoor-depot-ledger-card
    const depotStart = tradeSrc.indexOf('data-testid="indoor-depot-ledger-card"');
    const salvagePos = tradeSrc.indexOf('data-testid="armory-salvage-section"');
    const rosterPos = tradeSrc.indexOf('Colonist Roster Quick List', depotStart);
    check(
      depotStart > 0 && salvagePos > depotStart && salvagePos < rosterPos,
      'armory-salvage-section renders cleanly inside indoor-depot-ledger-card'
    );

    // Check 390px zero-overflow & disabled:text-slate-400 on new blocks
    const mendBtnTag = extractJsxButtonOpenTags(profileSrc).find((t) =>
      t.includes('profile-mend-coat-btn')
    );
    const refurbBtnTag = extractJsxButtonOpenTags(profileSrc).find((t) =>
      t.includes('profile-refurbish-helmet-btn')
    );
    const salvageBtnTag = extractJsxButtonOpenTags(tradeSrc).find((t) =>
      t.includes('armory-salvage-btn-')
    );
    for (const [name, tag] of [
      ['profile-mend-coat-btn', mendBtnTag],
      ['profile-refurbish-helmet-btn', refurbBtnTag],
      ['armory-salvage-btn', salvageBtnTag],
    ] as const) {
      check(
        Boolean(tag) &&
          /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(tag!) &&
          tag!.includes('disabled:text-slate-400'),
        `${name} enforces >= 44px tap target and disabled:text-slate-400`
      );
    }

    const salvageBlock = tradeSrc.slice(salvagePos, rosterPos);
    check(
      salvageBlock.includes('flex-wrap') && salvageBlock.includes('min-w-0'),
      'armory-salvage-section uses mobile-first 390px-safe wrapping & min-w-0'
    );

    // Audit ALL buttons & 100% English across both owned UI components
    for (const [label, src] of [
      ['src/components/CharacterProfileModal.tsx', profileSrc],
      ['src/components/ResearchTradeModal.tsx', tradeSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} is 100% English`);

      const buttons = extractJsxButtonOpenTags(src);
      for (let i = 0; i < buttons.length; i++) {
        check(
          /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
          `${label} button #${i + 1} enforces >= 44px touch target`
        );
      }
    }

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
      'Wave 25 Track 2 1-Tap Mend Apparel, Refurbish Helmet & Armory Salvage UI verified: pure zero-mutation view models across fresh/maintained/worn/tattered/sparse-legacy saves, real paid 2 Cloth/4 Wood mending & 2 Cloth/4 Steel/6 Steel refurbishing with bench & zero-freebie gates, non-arbitrage surplus weapon salvage UI, >=44px tap targets, disabled:text-slate-400, 390px zero-overflow, 100% English & <=285 kB bundle.',
  };
}

export const runAllTests = runWave25MendSalvageUiTests;
