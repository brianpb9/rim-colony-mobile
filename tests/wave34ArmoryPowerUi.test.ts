import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave34ArmoryPowerViewModel,
  dispatchWave34ArmoryCraftOrder,
  WeaponOrders,
} from '../src/components/WeaponOrders';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ARMOR_CATALOG,
  ARMOR_IDS,
  QUALITY_SPECS,
  SHIELD_BELT_SPEC,
  WEAPON_CATALOG,
  WEAPON_IDS,
} from '../src/game/systems/rimworldWeaponsArmor';
import type { BuildingType, GameState } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:short_bow|steel_mace|bolt_action_rifle|heavy_smg|assault_rifle|chain_shotgun|sniper_rifle|charge_rifle|cloth_duster|flak_vest|flak_pants|flak_helmet|recon_armor|recon_helmet|marine_armor|marine_helmet|cataphract_armor|cataphract_helmet|shield_belt|cloth_flak|primitive_smithing|missing_tech|workbench_tier_too_low|insufficient_materials|ord_[0-9]+|eq_[0-9]+)\b/;

function makeTestColony(seed = 340301, day = 12): GameState {
  const s = runWithClock({ rng: seed, sequence: 3403, remainder: 0 }, () =>
    createInitialGameState(
      'Ironbastion Ridge',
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
  s.day = day;
  s.hour = 11;
  s.gameTime = day * SECONDS_PER_DAY;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp || 100;
    p.skills.construction = Math.max(10, p.skills.construction ?? 0);
  }
  Object.assign(s.resources, {
    wood: 200,
    stone: 120,
    steel: 450,
    raw_food: 40,
    meal: 80,
    medicine: 20,
    silver: 500,
    component: 40,
    chemfuel: 150,
  });
  s.wardrobe = {
    version: 1,
    fiber: 60,
    cloth: 160,
    serial: 1,
    shelf: [],
  };
  markGridDirty(s);
  return s;
}

function placeIntactBench(state: GameState, type: BuildingType, x: number, y: number): void {
  const tile = state.tiles[y]?.[x];
  if (!tile) throw new Error(`Missing map tile (${x}, ${y})`);
  tile.terrain = 'grass';
  tile.fire = false;
  tile.blueprint = undefined;
  tile.structure = {
    type,
    hp: 150,
    maxHp: 150,
  };
  markGridDirty(state);
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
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

export async function runWave34ArmoryPowerUiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`[wave34ArmoryPowerUi] Assertion failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Pure Zero-Mutation & Deterministic View Model (Fresh + Sparse Saves)
  // =========================================================================
  {
    const fresh = makeTestColony(340301, 12);
    const beforeFresh = JSON.stringify(fresh);
    const vm1 = buildWave34ArmoryPowerViewModel(fresh);
    const vm2 = buildWave34ArmoryPowerViewModel(fresh);
    const afterFresh = JSON.stringify(fresh);

    check(
      beforeFresh === afterFresh,
      'buildWave34ArmoryPowerViewModel performs ZERO mutations on GameState'
    );
    check(
      JSON.stringify(vm1) === JSON.stringify(vm2),
      'buildWave34ArmoryPowerViewModel is 100% deterministic across repeated calls'
    );
    check(
      vm1.weapons.length === 10 &&
        WEAPON_IDS.every((id) => vm1.weapons.some((w) => w.id === id)),
      'View model exposes all 10 RimWorld weapons'
    );
    check(
      vm1.weaponsByTier.length === 3 &&
        vm1.weaponsByTier[0].tier === 'smithy' &&
        vm1.weaponsByTier[1].tier === 'machining' &&
        vm1.weaponsByTier[2].tier === 'fabrication' &&
        vm1.weaponsByTier[0].items.length === 4 &&
        vm1.weaponsByTier[1].items.length === 5 &&
        vm1.weaponsByTier[2].items.length === 1,
      'Weapons are grouped across Smithy (4) -> Machining (5) -> Fabrication (1)'
    );
    check(
      vm1.armorPieces.length === 10 &&
        ARMOR_IDS.every((id) => vm1.armorPieces.some((a) => a.id === id)) &&
        vm1.armorTiers.length === 4 &&
        vm1.armorTiers.map((t) => t.tier).join(',') === 'cloth_flak,recon,marine,cataphract',
      'View model exposes all 10 layered armor pieces across Flak -> Recon -> Marine -> Cataphract'
    );
    check(
      vm1.shieldBelt.id === 'shield_belt' &&
        vm1.shieldBelt.maxEnergy === QUALITY_SPECS.normal.shieldMaxHp &&
        vm1.shieldBelt.empPopWarning.includes('EMP') &&
        vm1.shieldBelt.meleeOnlyWarning.includes('melee-only'),
      'Shield Belt summary includes quality-scaled max energy, EMP pop warning, and melee-only rule'
    );

    // Quality multiplier scaling check (awful 0.80x -> normal 1.00x -> legendary 1.45x)
    const vmAwful = buildWave34ArmoryPowerViewModel(fresh, 'awful');
    const vmLegendary = buildWave34ArmoryPowerViewModel(fresh, 'legendary');
    const rifleNormal = vm1.weapons.find((w) => w.id === 'charge_rifle')!;
    const rifleLegendary = vmLegendary.weapons.find((w) => w.id === 'charge_rifle')!;
    const cataNormal = vm1.armorPieces.find((a) => a.id === 'cataphract_armor')!;
    const cataLegendary = vmLegendary.armorPieces.find((a) => a.id === 'cataphract_armor')!;
    check(
      vmAwful.previewQualityMultiplier === 0.8 &&
        vmLegendary.previewQualityMultiplier === 1.45 &&
        rifleLegendary.damage > rifleNormal.damage &&
        rifleLegendary.armorPenetrationPct > rifleNormal.armorPenetrationPct &&
        cataLegendary.sharpPct > cataNormal.sharpPct &&
        vmAwful.shieldBelt.maxEnergy === 120 &&
        vmLegendary.shieldBelt.maxEnergy === 180,
      'Quality multiplier scales weapon damage/AP%, armor Sharp/Blunt/Heat %, and Shield Belt HP (120..180)'
    );

    // Sparse / legacy save resilience
    const sparse = {
      colonyName: 'Legacy Outpost',
      day: 3,
      gameTime: 240,
    } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseVm = buildWave34ArmoryPowerViewModel(sparse);
    check(
      JSON.stringify(sparse) === sparseBefore &&
        sparseVm.weapons.length === 10 &&
        sparseVm.armorPieces.length === 10 &&
        sparseVm.weapons.every((w) => w.canCraft === false) &&
        sparseVm.armorPieces.every((a) => a.canCraft === false) &&
        sparseVm.shieldBelt.canCraft === false &&
        !JSON.stringify(sparseVm).includes('NaN'),
      'Sparse legacy save resolves safely with zero mutations, zero freebies, and zero NaN'
    );
  }

  // =========================================================================
  // 2. 1-Tap Paid Craft Dispatch (Zero Freebies: Tech + Workbench + Materials)
  // =========================================================================
  {
    const s = makeTestColony(340302, 15);
    // Remove any pre-existing benches so we test strict workbench gating first
    for (const row of s.tiles) {
      for (const tile of row) {
        if (
          tile.structure?.type === 'forge' ||
          tile.structure?.type === 'table' ||
          tile.structure?.type === 'machining_table' ||
          tile.structure?.type === 'fabrication_bench'
        ) {
          tile.structure = undefined;
        }
      }
    }
    markGridDirty(s);

    // 2a. Missing workbench blocks Short Bow (even though tech=null and wood=200)
    const woodBefore = s.resources.wood;
    const noBenchRes = dispatchWave34ArmoryCraftOrder(s, 'short_bow');
    check(
      noBenchRes.ok === false &&
        (noBenchRes.reason ?? '').includes('Smithy Forge') &&
        s.resources.wood === woodBefore &&
        buildWave34ArmoryPowerViewModel(s).activeOrders.length === 0,
      'Missing workbench blocks Short Bow with zero wood deduction'
    );

    // 2b. Build Smithy Forge -> Short Bow succeeds & deducts exact 30 wood; Shield Belt still blocked by tech
    placeIntactBench(s, 'forge', 12, 12);
    const bowRes = dispatchWave34ArmoryCraftOrder(s, 'short_bow');
    const ordersAfterBow = buildWave34ArmoryPowerViewModel(s).activeOrders;
    check(
      bowRes.ok === true &&
        s.resources.wood === woodBefore - (WEAPON_CATALOG.short_bow.craftCost.wood ?? 0) &&
        ordersAfterBow.length === 1 &&
        ordersAfterBow[0].itemId === 'short_bow',
      'Built Smithy Forge allows paid Short Bow craft and deducts exact 30 Wood'
    );

    const steelBeforeBlocked = s.resources.steel;
    const shieldNoTech = dispatchWave34ArmoryCraftOrder(s, 'shield_belt');
    check(
      shieldNoTech.ok === false &&
        (shieldNoTech.reason ?? '').includes('Armory') &&
        s.resources.steel === steelBeforeBlocked &&
        buildWave34ArmoryPowerViewModel(s).activeOrders.length === 1,
      'Locked Armory tech blocks Shield Belt craft with zero resource deduction'
    );

    // 2c. Unlock Armory tech, still only Smithy Forge -> Shield Belt blocked by workbench tier
    s.research.unlocked.armory = true;
    const shieldLowBench = dispatchWave34ArmoryCraftOrder(s, 'shield_belt');
    check(
      shieldLowBench.ok === false &&
        (shieldLowBench.reason ?? '').includes('Machining Table') &&
        s.resources.steel === steelBeforeBlocked &&
        buildWave34ArmoryPowerViewModel(s).activeOrders.length === 1,
      'Smithy-only colony cannot craft Machining-tier Shield Belt (zero debit)'
    );

    // 2d. Build Machining Table -> Shield Belt & Flak Vest succeed with exact steel/component/chemfuel/cloth deductions
    placeIntactBench(s, 'machining_table', 14, 12);
    const steelBeforeShield = s.resources.steel;
    const compBeforeShield = s.resources.component ?? 0;
    const fuelBeforeShield = s.resources.chemfuel ?? 0;
    const shieldOk = dispatchWave34ArmoryCraftOrder(s, 'shield_belt');
    check(
      shieldOk.ok === true &&
        s.resources.steel === steelBeforeShield - (SHIELD_BELT_SPEC.craftCost.steel ?? 0) &&
        (s.resources.component ?? 0) ===
          compBeforeShield - (SHIELD_BELT_SPEC.craftCost.component ?? 0) &&
        (s.resources.chemfuel ?? 0) ===
          fuelBeforeShield - (SHIELD_BELT_SPEC.craftCost.chemfuel ?? 0) &&
        buildWave34ArmoryPowerViewModel(s).activeOrders.length === 2,
      'Machining Table + Armory tech deducts exact Steel/Components/Chemfuel for Shield Belt'
    );

    const clothBeforeFlak = s.wardrobe?.cloth ?? 0;
    const steelBeforeFlak = s.resources.steel;
    const compBeforeFlak = s.resources.component ?? 0;
    const flakOk = dispatchWave34ArmoryCraftOrder(s, 'flak_vest');
    check(
      flakOk.ok === true &&
        (s.wardrobe?.cloth ?? 0) === clothBeforeFlak - (ARMOR_CATALOG.flak_vest.craftCost.cloth ?? 0) &&
        s.resources.steel === steelBeforeFlak - (ARMOR_CATALOG.flak_vest.craftCost.steel ?? 0) &&
        (s.resources.component ?? 0) ===
          compBeforeFlak - (ARMOR_CATALOG.flak_vest.craftCost.component ?? 0),
      'Flak Vest paid craft deducts exact Cloth from wardrobe + Steel + Components'
    );

    // 2e. Insufficient materials blocks Cataphract Power Armor even with Fabrication Bench + tech
    s.research.unlocked.starship = true; // bridges Fabrication tech
    placeIntactBench(s, 'fabrication_bench', 16, 12);
    s.resources.steel = 50; // Cataphract Armor needs 160 Steel
    const cataFail = dispatchWave34ArmoryCraftOrder(s, 'cataphract_armor');
    check(
      cataFail.ok === false &&
        (cataFail.reason ?? '').includes('Steel') &&
        s.resources.steel === 50,
      'Insufficient Steel blocks Cataphract Power Armor with zero deduction'
    );

    // 2f. Supply exact resources -> Cataphract Power Armor succeeds
    s.resources.steel = 200;
    s.resources.component = 20;
    s.resources.chemfuel = 60;
    const cataOk = dispatchWave34ArmoryCraftOrder(s, 'cataphract_armor');
    check(
      cataOk.ok === true &&
        s.resources.steel === 200 - (ARMOR_CATALOG.cataphract_armor.craftCost.steel ?? 0) &&
        s.resources.component === 20 - (ARMOR_CATALOG.cataphract_armor.craftCost.component ?? 0) &&
        s.resources.chemfuel === 60 - (ARMOR_CATALOG.cataphract_armor.craftCost.chemfuel ?? 0),
      'Fabrication Bench + tech + materials dispatches Cataphract Power Armor with exact deductions'
    );
  }

  // =========================================================================
  // 3. Real SSR Render Audit (100% English, Zero Raw snake_case, All Sections)
  // =========================================================================
  {
    const s = makeTestColony(340303, 18);
    s.research.unlocked.armory = true;
    s.research.unlocked.starship = true;
    placeIntactBench(s, 'fabrication_bench', 15, 15);
    const queued = dispatchWave34ArmoryCraftOrder(s, 'charge_rifle');
    check(queued.ok === true, 'Pre-render paid Charge Rifle order queued cleanly');

    const html = renderToStaticMarkup(
      React.createElement(WeaponOrders, { state: s, onChange: () => {} })
    );
    const visibleText = stripTags(html);

    check(
      html.includes('data-testid="wave34-armory-power-forge"') &&
        html.includes('data-testid="wave34-weapon-comparison"') &&
        html.includes('data-testid="wave34-layered-armor"') &&
        html.includes('data-testid="wave34-shield-belt-card"') &&
        html.includes('data-testid="wave34-emp-pop-warning"') &&
        html.includes('data-testid="wave34-active-orders"'),
      'SSR renders all Wave 34 Armory & Power Armor forge sections and active orders'
    );
    check(
      visibleText.includes('RimWorld Layered Armor') &&
        visibleText.includes('Smithy Forge') &&
        visibleText.includes('Machining Table') &&
        visibleText.includes('Fabrication Bench') &&
        visibleText.includes('Short Bow') &&
        visibleText.includes('Bolt-Action Rifle') &&
        visibleText.includes('Charge Rifle') &&
        visibleText.includes('Flak Vest') &&
        visibleText.includes('Recon Power Armor') &&
        visibleText.includes('Marine Power Armor') &&
        visibleText.includes('Cataphract Power Armor') &&
        visibleText.includes('Shield Belt') &&
        visibleText.includes('EMP Pop Warning') &&
        visibleText.includes('Sharp Armor') &&
        visibleText.includes('Blunt Armor') &&
        visibleText.includes('Heat Armor'),
      'SSR displays all 10-weapon tiers, Flak -> Recon -> Marine -> Cataphract armor tiers, Shield Belt, and EMP Pop Warning'
    );
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(visibleText),
      'Rendered WeaponOrders SSR text is 100% English'
    );
    check(
      !FORBIDDEN_RAW_SNAKE_IDS.test(visibleText),
      `Rendered WeaponOrders SSR text has ZERO raw snake_case IDs (matched: ${visibleText.match(FORBIDDEN_RAW_SNAKE_IDS)?.[0] ?? 'none'})`
    );
  }

  // =========================================================================
  // 4. Mobile-First Layout (390x844 & 844x390), >=44px Tap Targets & Disabled Contrast
  // =========================================================================
  {
    const srcPath = path.resolve(process.cwd(), 'src', 'components', 'WeaponOrders.tsx');
    const source = fs.readFileSync(srcPath, 'utf8');
    const wave34Start = source.indexOf('data-testid="wave34-armory-power-forge"');
    check(wave34Start > 0, 'WeaponOrders.tsx contains wave34-armory-power-forge section');
    const wave34Section = source.slice(wave34Start);

    check(
      wave34Section.includes('flex-col sm:flex-row'),
      'Wave 34 Armory section uses flex-col sm:flex-row headers for 390x844 and 844x390 layouts'
    );
    const buttons = extractJsxButtonOpenTags(wave34Section);
    check(
      buttons.length >= 3 &&
        buttons.every((tag) => tag.includes('min-h-[44px]') && tag.includes('disabled:text-slate-400')),
      `All ${buttons.length} Wave 34 craft buttons enforce >=44px tap targets and disabled:text-slate-400`
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 34 Armory & Power Armor UI tests passed (${assertions} assertions).`,
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave34ArmoryPowerUi')) {
  runWave34ArmoryPowerUiTests()
    .then((res) => {
      console.log(`[PASS] ${res.summary}`);
    })
    .catch((err) => {
      console.error('[FAIL]', err);
      process.exit(1);
    });
}
