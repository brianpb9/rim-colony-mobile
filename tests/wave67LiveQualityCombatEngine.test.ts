import * as fs from 'node:fs';
import * as path from 'node:path';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, WEAPONS } from '../src/game/constants';
import {
  applyDamageToPawn,
  commandDraftedAttack,
  commandDraftedMove,
  craftColonyPowerArmor,
  equipColonyPowerArmor,
  getColonistLiveCombatSynergyBreakdown,
  stepSimulation,
  type LiveCombatQualityTier,
  type LiveRoyaltyTitleRank,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  createBiotechXenogeneticsState,
  registerBiotechColonist,
  serializeBiotechXenogeneticsForSave,
} from '../src/game/systems/rimworldBiotechXenogenetics';
import {
  createRimworldMedicalQualityState,
  serializeMedicalQualityForSave,
} from '../src/game/systems/rimworldMedicalQuality';
import {
  createRimworldRoyaltyPsycastsState,
  registerRoyaltyColonist,
  serializeRoyaltyPsycastsForSave,
} from '../src/game/systems/rimworldRoyaltyPsycasts';
import type { GameState, Pawn } from '../src/game/types';

export interface Wave67LiveQualityCombatEngineResult {
  passed: boolean;
  assertions: number;
  detail: string;
}

type AugmentedState = GameState & {
  livingExpansion?: Record<string, unknown>;
};

const RAW_SNAKE_RE =
  /\b(?:bionic_eye|bionic_eyes|bionic_arm|bionic_heart|bionic_spine|bionic_leg|archotech_spine|archotech_neural_core|strong_melee|strong_melee_damage|very_fast_runner|great_shooting|gene_pain|quality_weapon|quality_armor|royalty_composure|charge_rifle|flak_vest)\b|_/;

function createArenaColony(seed = 6701, day = 12): AugmentedState {
  const crew = generateStartingCrew('crashlanded', false);
  const s = createInitialGameState(
    `Wave67Combat-${seed}`,
    'temperate',
    'classic',
    'crashlanded',
    crew,
    [],
    false,
    false,
    false,
    false,
    seed
  ) as AugmentedState;
  s.mapSeed = seed;
  s.day = day;
  s.hour = 10;
  s.gameTime = Math.max(1, (day - 1) * SECONDS_PER_DAY + 10 * (SECONDS_PER_DAY / 24));
  s.simulation = { seed, remainder: 0, sequence: 0 };
  s.nextEventAt = 9999999;
  s.speed = 1;
  s.weather = { type: 'clear', endsAt: 9999999 };
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');

  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  for (let y = cy - 10; y <= cy + 10; y++) {
    for (let x = cx - 10; x <= cx + 10; x++) {
      const t = s.tiles[y]?.[x];
      if (!t) continue;
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.structure = null;
      t.blueprint = null;
      t.fire = 0;
      t.filth = 0;
    }
  }
  markGridDirty(s);

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.x = cx - 3 + i * 2;
    p.y = cy;
    p.hp = 100;
    p.maxHp = 100;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.hasArmor = false;
    p.hasBionic = false;
    delete p.helmet;
    delete p.worn;
    delete p.workGear;
    p.weapon = 'rifle';
    p.skills.shooting = 6;
    p.skills.melee = 6;
    p.trait = 'Steadfast';
    p.food = 90;
    p.rest = 90;
    p.mood = 80;
    p.attackCooldown = 0;
    p.drafted = false;
    p.path = [];
    p.job = { type: 'idle', label: 'Idle' };
  }
  return s;
}

function addTestRaider(s: GameState, id: string, x: number, y: number, weapon: Pawn['weapon'] = 'rifle'): Pawn {
  const base = s.pawns[0];
  const raider: Pawn = {
    ...structuredClone(base),
    id,
    name: `Raider ${id.slice(-4)}`,
    faction: 'raider',
    x,
    y,
    hp: 150,
    maxHp: 150,
    bleeding: 0,
    downed: false,
    dead: false,
    hasArmor: false,
    hasBionic: false,
    weapon,
    drafted: false,
    attackCooldown: 0,
    path: [],
    thoughts: [],
    memories: [],
    job: { type: 'idle', label: 'Raiding' },
  };
  delete raider.helmet;
  delete raider.worn;
  delete raider.workGear;
  delete raider.bodyParts;
  s.pawns.push(raider);
  return raider;
}

function measureFirstRangedProjectileDamage(
  seed: number,
  configure: (s: AugmentedState, col: Pawn, foe: Pawn) => void
): number {
  const s = createArenaColony(seed, 16);
  const col = s.pawns[0];
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  col.x = cx - 3;
  col.y = cy;
  col.weapon = 'rifle';
  col.skills.shooting = 7; // < 8 so crit roll never alters base weapon comparison
  col.drafted = true;
  col.attackCooldown = 0;
  // Remove extra colonists so only col fires
  s.pawns = [col];
  const foe = addTestRaider(s, 'raider_target_ranged_01', cx + 1, cy, 'club');
  foe.attackCooldown = 99;
  configure(s, col, foe);
  commandDraftedAttack(s, [col.id], foe.id);

  for (let tick = 0; tick < 60; tick++) {
    stepSimulation(s, 1 / 30);
    const proj = s.projectiles.find((p) => p.sourceId === col.id && p.damage > 0);
    if (proj) return proj.damage;
  }
  return 0;
}

function measureFirstMeleeHitDamage(
  seed: number,
  configure: (s: AugmentedState, col: Pawn, foe: Pawn) => void
): number {
  const s = createArenaColony(seed, 16);
  const col = s.pawns[0];
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  col.x = cx;
  col.y = cy;
  col.weapon = 'knife';
  col.skills.melee = 12;
  col.drafted = true;
  col.attackCooldown = 0;
  s.pawns = [col];
  const foe = addTestRaider(s, 'raider_target_melee_01', cx + 0.8, cy, 'fists');
  foe.hp = 200;
  foe.maxHp = 200;
  foe.attackCooldown = 99;
  configure(s, col, foe);
  commandDraftedAttack(s, [col.id], foe.id);

  for (let tick = 0; tick < 40; tick++) {
    stepSimulation(s, 1 / 30);
    if (foe.hp < 200) {
      const dmgText = s.floatingTexts.find((ft) => /^-\d+$/.test(ft.text));
      if (dmgText) return Math.abs(Number(dmgText.text));
      return Math.round(200 - foe.hp);
    }
  }
  return 0;
}

export async function runWave67LiveQualityCombatEngineTests(): Promise<Wave67LiveQualityCombatEngineResult> {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`FAIL [wave67LiveQualityCombatEngine]: ${msg}`);
    assertions += 1;
  };

  // ── 1. Day 1-7 & No-DLC Exact Identity (Bit-Exact Backwards Compatibility) ──
  {
    for (const day of [1, 7]) {
      const s = createArenaColony(6701 + day, day);
      const col = s.pawns[0];
      const bd = getColonistLiveCombatSynergyBreakdown(s, col.id);
      check(bd.qualityWeaponTier === null, `Day ${day} no-DLC qualityWeaponTier is null`);
      check(bd.weaponDamageMult === 1, `Day ${day} no-DLC weaponDamageMult === 1`);
      check(bd.qualityArmorTier === null, `Day ${day} no-DLC qualityArmorTier is null`);
      check(bd.armorMitigationBonus === 0, `Day ${day} no-DLC armorMitigationBonus === 0`);
      check(bd.bionicDamageMult === 1, `Day ${day} no-DLC bionicDamageMult === 1`);
      check(bd.bionicMoveMult === 1, `Day ${day} no-DLC bionicMoveMult === 1`);
      check(bd.bionicBleedResist === 0, `Day ${day} no-DLC bionicBleedResist === 0`);
      check(bd.bionicAccuracyBonus === 0, `Day ${day} no-DLC bionicAccuracyBonus === 0`);
      check(bd.geneIncomingDamageMult === 1, `Day ${day} no-DLC geneIncomingDamageMult === 1`);
      check(bd.geneMeleeDamageMult === 1, `Day ${day} no-DLC geneMeleeDamageMult === 1`);
      check(bd.genePainThresholdDelta === 0, `Day ${day} no-DLC genePainThresholdDelta === 0`);
      check(bd.royaltyTitle === 'none', `Day ${day} no-DLC royaltyTitle === none`);
      check(bd.royaltyComposureBonus === 0, `Day ${day} no-DLC royaltyComposureBonus === 0`);
      check(bd.combinedRangedDamageMult === 1, `Day ${day} no-DLC combinedRangedDamageMult === 1`);
      check(bd.combinedMeleeDamageMult === 1, `Day ${day} no-DLC combinedMeleeDamageMult === 1`);
      check(bd.hasActiveSynergy === false, `Day ${day} no-DLC hasActiveSynergy === false`);
      check(bd.summaryLabels.length === 0, `Day ${day} no-DLC summaryLabels empty`);
      check(Object.isFrozen(bd) && Object.isFrozen(bd.summaryLabels), `Day ${day} breakdown is immutable`);

      // Live damage exact match (unarmored 25 raw -> exact 25 HP loss; armored 35% -> exact 16 HP loss)
      col.hp = 100;
      col.hasArmor = false;
      applyDamageToPawn(s, col, 25, true, 'Gunshot wound');
      check(col.hp === 75, `Day ${day} unarmored exact 25 damage (got ${100 - col.hp})`);
      check(col.bleeding === 0.32, `Day ${day} unarmored exact 0.32 bleed (got ${col.bleeding})`);

      col.hp = 100;
      col.bleeding = 0;
      col.hasArmor = true;
      applyDamageToPawn(s, col, 25, true, 'Gunshot wound');
      check(col.hp === 84, `Day ${day} Flak Vest exact 16 damage (got ${100 - col.hp})`);
    }

    // Defensive handling of empty / malformed livingExpansion payloads
    const sBad = createArenaColony(6709, 14);
    const col = sBad.pawns[0];
    sBad.livingExpansion = {
      rimworldMedQual: 'not-valid-json',
      biotechXeno: { p: '{broken' },
      royaltyPsycasts: 12345,
    };
    const bdBad = getColonistLiveCombatSynergyBreakdown(sBad, col.id);
    check(bdBad.hasActiveSynergy === false && bdBad.weaponDamageMult === 1, 'Malformed livingExpansion safely falls back to identity');
    const bdMissing = getColonistLiveCombatSynergyBreakdown(sBad, 'nonexistent_colonist_id_12345678');
    check(bdMissing.hasActiveSynergy === false && bdMissing.weaponDamageMult === 1, 'Unknown pawnId returns identity');
  }

  // ── 2. 7-Tier Weapon Quality (Rich & Compact Wire Formats + Live Damage + 1.65x Cap) ──
  {
    const expectedWeaponMults: Array<[LiveCombatQualityTier, number, number]> = [
      ['awful', 0, 0.85],
      ['poor', 1, 0.92],
      ['normal', 2, 1.0],
      ['good', 3, 1.08],
      ['excellent', 4, 1.15],
      ['masterwork', 5, 1.22],
      ['legendary', 6, 1.35],
    ];
    let prevMult = 0;
    for (const [tier, idx, expected] of expectedWeaponMults) {
      // Rich format (artWorks)
      const sRich = createArenaColony(6710 + idx, 15);
      const colR = sRich.pawns[0];
      colR.weapon = 'rifle';
      sRich.livingExpansion = {
        rimworldMedQual: {
          artWorks: [{ itemCategory: 'weapon', quality: tier, itemName: 'Assault Rifle' }],
        },
      };
      const bdR = getColonistLiveCombatSynergyBreakdown(sRich, colR.id);
      check(bdR.qualityWeaponTier === tier, `Rich weapon tier ${tier} detected`);
      check(bdR.weaponDamageMult === expected, `Rich weapon tier ${tier} mult === ${expected} (got ${bdR.weaponDamageMult})`);
      check(bdR.weaponDamageMult > prevMult, `Weapon quality multiplier strictly monotonic at ${tier}`);
      prevMult = bdR.weaponDamageMult;

      // Compact format (`aw` inside `{ v, d, p }` wrapper as JSON string)
      const sCompact = createArenaColony(6720 + idx, 15);
      const colC = sCompact.pawns[0];
      colC.weapon = 'rifle';
      sCompact.livingExpansion = {
        rimworldMedQual: {
          v: 1,
          d: 15,
          p: JSON.stringify({
            v: 1,
            s: 6720,
            d: 15,
            aw: [[101, 'Charge Rifle', 0, idx, 'Artisan', 'Haven', 15, '', '']],
          }),
        },
      };
      const bdC = getColonistLiveCombatSynergyBreakdown(sCompact, colC.id);
      check(bdC.qualityWeaponTier === tier && bdC.weaponDamageMult === expected, `Compact wrapped aw weapon tier ${tier} === ${expected}`);
    }

    // Canonical Wave 61 serializeMedicalQualityForSave round-trip with Legendary weapon
    {
      const sCanon = createArenaColony(6729, 18);
      const col = sCanon.pawns[0];
      col.weapon = 'rifle';
      const medCore = createRimworldMedicalQualityState(6729, 18, 'Haven');
      medCore.artWorks.push({
        artSeed: 9001,
        itemName: 'Pulse Rifle',
        itemCategory: 'weapon',
        quality: 'legendary',
        crafterName: col.name,
        colonyName: 'Haven',
        day: 18,
        milestone: '',
        commemoratedColonist: col.name,
        engraving: {
          title: 'Starfall',
          description: 'A legendary weapon.',
          quality: 'legendary',
          qualityLabel: 'Legendary',
          commemoratedDay: 18,
          crafterName: col.name,
          colonyName: 'Haven',
        },
      });
      sCanon.livingExpansion = {
        rimworldMedQual: JSON.parse(serializeMedicalQualityForSave(medCore)),
      };
      const bd = getColonistLiveCombatSynergyBreakdown(sCanon, col.id);
      check(bd.qualityWeaponTier === 'legendary' && bd.weaponDamageMult === 1.35, 'Canonical serializeMedicalQualityForSave Legendary weapon detected');

      // Bare-handed (fists) does NOT gain colony-wide weapon quality
      col.weapon = 'fists';
      const bdFists = getColonistLiveCombatSynergyBreakdown(sCanon, col.id);
      check(bdFists.qualityWeaponTier === null && bdFists.weaponDamageMult === 1, 'Unarmed fists do not inherit colony-wide weapon quality');
    }

    // Live ranged weapon damage via stepSimulation: Legendary > Masterwork > Normal > Awful
    const baseRifleDmg = WEAPONS.rifle.damage;
    const dmgNormal = measureFirstRangedProjectileDamage(6731, () => {});
    const dmgAwful = measureFirstRangedProjectileDamage(6731, (s) => {
      s.livingExpansion = {
        rimworldMedQual: {
          aw: [[1, 'Rusty Rifle', 0, 0, 'Smith', 'Haven', 16, '', '']],
        },
      };
    });
    const dmgMasterwork = measureFirstRangedProjectileDamage(6731, (s) => {
      s.livingExpansion = {
        rimworldMedQual: {
          aw: [[2, 'Masterwork Rifle', 0, 5, 'Smith', 'Haven', 16, '', '']],
        },
      };
    });
    const dmgLegendary = measureFirstRangedProjectileDamage(6731, (s) => {
      s.livingExpansion = {
        rimworldMedQual: {
          aw: [[3, 'Legendary Rifle', 0, 6, 'Smith', 'Haven', 16, '', '']],
        },
      };
    });
    check(dmgNormal === baseRifleDmg, `Baseline live rifle projectile damage === ${baseRifleDmg} (got ${dmgNormal})`);
    check(dmgAwful === Math.round(baseRifleDmg * 0.85), `Awful rifle damage === ${Math.round(baseRifleDmg * 0.85)} (got ${dmgAwful})`);
    check(dmgMasterwork === Math.round(baseRifleDmg * 1.22), `Masterwork rifle damage === ${Math.round(baseRifleDmg * 1.22)} (got ${dmgMasterwork})`);
    check(dmgLegendary === Math.round(baseRifleDmg * 1.35), `Legendary rifle damage === ${Math.round(baseRifleDmg * 1.35)} (got ${dmgLegendary})`);
    check(dmgAwful < dmgNormal && dmgNormal < dmgMasterwork && dmgMasterwork < dmgLegendary, 'Live ranged damage strictly ordered Awful < Normal < Masterwork < Legendary');

    // Live melee damage + strict <= 1.65x outgoing cap even with EVERY offensive buff stacked
    const baseKnifeDmg = WEAPONS.knife.damage;
    const meleeNormal = measureFirstMeleeHitDamage(6735, () => {});
    const meleeLegendary = measureFirstMeleeHitDamage(6735, (s) => {
      s.livingExpansion = {
        rimworldMedQual: {
          craftedItems: [{ itemCategory: 'weapon', quality: 'legendary' }],
        },
      };
    });
    const meleeMaxStacked = measureFirstMeleeHitDamage(6735, (s, col) => {
      s.livingExpansion = {
        rimworldMedQual: {
          aw: [[4, 'Legendary Blade', 0, 6, 'Smith', 'Haven', 16, '', '']],
          bionicLoadouts: [
            { colonistId: col.id, implants: ['bionic_eye', 'bionic_arm', 'archotech_spine', 'archotech_neural_core'] },
          ],
        },
        biotechXeno: {
          colonists: [{ id: col.id, xenogenes: ['strong_melee'] }],
        },
        royaltyPsycasts: {
          colonists: [{ id: col.id, title: 'count' }],
        },
      };
      const bd = getColonistLiveCombatSynergyBreakdown(s, col.id);
      check(bd.combinedMeleeDamageMult === 1.65, `Max-stacked melee mult strictly capped at 1.65 (got ${bd.combinedMeleeDamageMult})`);
      check(bd.combinedRangedDamageMult <= 1.65, `Max-stacked ranged mult strictly <= 1.65 (got ${bd.combinedRangedDamageMult})`);
    });
    check(meleeNormal === baseKnifeDmg, `Baseline live knife melee damage === ${baseKnifeDmg} (got ${meleeNormal})`);
    check(meleeLegendary === Math.round(baseKnifeDmg * 1.35), `Legendary knife melee damage === ${Math.round(baseKnifeDmg * 1.35)} (got ${meleeLegendary})`);
    check(meleeMaxStacked === Math.round(baseKnifeDmg * 1.65), `Max-stacked melee hit capped at <= 1.65x (${Math.round(baseKnifeDmg * 1.65)}, got ${meleeMaxStacked})`);
  }

  // ── 3. 7-Tier Armor Quality (-0.04..+0.14) across Sharp/Blunt/Heat & Unarmored Guard ──
  {
    const expectedArmorBonuses: Array<[LiveCombatQualityTier, number, number]> = [
      ['awful', 0, -0.04],
      ['poor', 1, -0.02],
      ['normal', 2, 0],
      ['good', 3, 0.04],
      ['excellent', 4, 0.07],
      ['masterwork', 5, 0.1],
      ['legendary', 6, 0.14],
    ];
    let prevArmor = -1;
    for (const [tier, idx, expected] of expectedArmorBonuses) {
      const s = createArenaColony(6740 + idx, 16);
      const col = s.pawns[0];
      col.hasArmor = true;
      s.livingExpansion = {
        rimworldMedQual: {
          aw: [[10 + idx, 'Flak Plate', 1, idx, 'Artisan', 'Haven', 16, '', '']],
        },
      };
      const bd = getColonistLiveCombatSynergyBreakdown(s, col.id);
      check(bd.qualityArmorTier === tier, `Compact armor tier ${tier} detected`);
      check(bd.armorMitigationBonus === expected, `Armor tier ${tier} mitigation bonus === ${expected} (got ${bd.armorMitigationBonus})`);
      check(bd.armorMitigationBonus > prevArmor, `Armor mitigation strictly monotonic at ${tier}`);
      prevArmor = bd.armorMitigationBonus;
    }

    // Unarmored colonist gets 0 from colony-wide armor artwork
    {
      const s = createArenaColony(6749, 16);
      const col = s.pawns[0];
      col.hasArmor = false;
      s.livingExpansion = {
        rimworldMedQual: {
          aw: [[99, 'Legendary Plate', 1, 6, 'Artisan', 'Haven', 16, '', '']],
        },
      };
      const bdUnarmored = getColonistLiveCombatSynergyBreakdown(s, col.id);
      check(bdUnarmored.qualityArmorTier === null && bdUnarmored.armorMitigationBonus === 0, 'Unarmored colonist does not gain colony-wide armor quality bonus');
    }

    // Live Sharp, Blunt, and Heat mitigation comparison (Legendary < Masterwork < Normal < Awful)
    const testHit = (tier: LiveCombatQualityTier | null, injuryLabel: string, dmgType?: 'sharp' | 'blunt' | 'heat' | 'emp') => {
      const s = createArenaColony(6751, 16);
      const col = s.pawns[0];
      col.hasArmor = true;
      col.hp = 100;
      if (tier) {
        s.livingExpansion = {
          rimworldMedQual: {
            artWorks: [{ itemCategory: 'armor', quality: tier, itemName: 'Flak Plate' }],
          },
        };
      }
      applyDamageToPawn(s, col, 40, false, injuryLabel, undefined, dmgType ? { damageType: dmgType } : undefined);
      return 100 - col.hp;
    };

    for (const [label, dtype] of [
      ['Gunshot wound', 'sharp'],
      ['Blunt trauma', 'blunt'],
      ['Burn injury', 'heat'],
    ] as const) {
      const dAwful = testHit('awful', label, dtype);
      const dNormal = testHit(null, label, dtype);
      const dMasterwork = testHit('masterwork', label, dtype);
      const dLegendary = testHit('legendary', label, dtype);
      check(
        dLegendary < dMasterwork && dMasterwork < dNormal && dNormal < dAwful,
        `Live ${dtype} damage follows Legendary (${dLegendary}) < Masterwork (${dMasterwork}) < Normal (${dNormal}) < Awful (${dAwful})`
      );
    }

    // EMP damage does NOT get quality armor mitigation
    const empNormal = testHit(null, 'EMP shock', 'emp');
    const empLegendary = testHit('legendary', 'EMP shock', 'emp');
    check(empNormal === empLegendary, `EMP damage unaffected by quality armor (${empNormal} === ${empLegendary})`);

    // Wave 34 Power Armor + Wave 67 Legendary Armor + Robust still respects non-zero lethal hit
    {
      const s = createArenaColony(6755, 18);
      const col = s.pawns[0];
      const cx = Math.floor(s.width / 2);
      const cy = Math.floor(s.height / 2);
      s.research.unlocked.armory = true;
      s.research.unlocked.starship = true;
      s.tiles[cy][cx + 2].structure = { type: 'fabrication_bench', hp: 150, maxHp: 150 };
      markGridDirty(s);
      s.resources.steel = 1000;
      s.resources.component = 40;
      s.resources.chemfuel = 200;
      const crafted = craftColonyPowerArmor(s, 'marine_armor', col.id);
      check(crafted.ok && crafted.item !== null, 'Crafted Wave 34 Marine Armor for synergy check');
      check(equipColonyPowerArmor(s, col.id, crafted.item!.uid).ok, 'Equipped Wave 34 Marine Armor');
      s.livingExpansion = {
        rimworldMedQual: { aw: [[12, 'Legendary Plate', 1, 6, 'Artisan', 'Haven', 18, '', '']] },
        biotechXeno: { colonists: [{ id: col.id, xenogenes: ['robust'] }] },
      };
      const bd = getColonistLiveCombatSynergyBreakdown(s, col.id);
      check(bd.qualityArmorTier === 'legendary' && bd.armorMitigationBonus === 0.14, 'Wave 34 Power Armor satisfies wearing-armor check for quality armor bonus');
      col.hp = 100;
      applyDamageToPawn(s, col, 40, false, 'Gunshot wound', undefined, {
        damageType: 'sharp',
        armorPenetration: 1.5, // force full penetration so hit lands
        rollsOverride: [0.99, 0.99],
      });
      check(col.hp < 100 && col.hp > 60, `Penetrating high-AP shot through Wave 34 + Legendary + Robust still deals lethal damage (HP=${col.hp})`);
    }
  }

  // ── 4. Biotech Combat Xenogenes (robust, delicate, strong_melee, wimp) ─────
  {
    // Canonical Biotech compact save round-trip for robust & delicate
    {
      const s = createArenaColony(6760, 16);
      const [colA, colB] = s.pawns;
      let bio = createBiotechXenogeneticsState({ seed: 6760, day: 16 });
      bio = registerBiotechColonist(bio, { id: colA.id, name: colA.name, endogenes: ['robust'] }).state;
      bio = registerBiotechColonist(bio, { id: colB.id, name: colB.name, xenogenes: ['delicate'] }).state;
      s.livingExpansion = {
        biotechXeno: JSON.parse(serializeBiotechXenogeneticsForSave(bio)),
      };
      const bdA = getColonistLiveCombatSynergyBreakdown(s, colA.id);
      const bdB = getColonistLiveCombatSynergyBreakdown(s, colB.id);
      check(bdA.geneIncomingDamageMult === 0.85, `Compact Biotech robust geneIncomingDamageMult === 0.85 (got ${bdA.geneIncomingDamageMult})`);
      check(bdB.geneIncomingDamageMult === 1.15, `Compact Biotech delicate geneIncomingDamageMult === 1.15 (got ${bdB.geneIncomingDamageMult})`);

      colA.hp = 100;
      colB.hp = 100;
      applyDamageToPawn(s, colA, 30, false, 'Gunshot wound');
      applyDamageToPawn(s, colB, 30, false, 'Gunshot wound');
      check(colA.hp === 74, `Robust colonist takes 26 of 30 damage (HP=${colA.hp})`);
      check(colB.hp === 65, `Delicate colonist takes 35 of 30 damage (HP=${colB.hp})`);
    }

    // Extended compact bitmask (bit 12 = strong_melee, bit 13 = wimp) & string arrays in `co`
    {
      const s = createArenaColony(6762, 16);
      const [colA, colB] = s.pawns;
      s.livingExpansion = {
        biotechXeno: {
          v: 1,
          d: 16,
          co: [
            [colA.id, colA.name, 'Brawler', 0, (1 << 12) | (1 << 0), 0, 0, 0, 1, 0, 0],
            [colB.id, colB.name, 'Fragile', ['wimp', 'delicate'], [], 0, 0, 0, 1, 0, 0],
          ],
        },
      };
      const bdA = getColonistLiveCombatSynergyBreakdown(s, colA.id);
      const bdB = getColonistLiveCombatSynergyBreakdown(s, colB.id);
      check(bdA.geneMeleeDamageMult === 1.2 && bdA.geneIncomingDamageMult === 0.85, 'Compact bitmask strong_melee + robust decoded');
      check(bdB.genePainThresholdDelta === -0.3 && bdB.geneIncomingDamageMult === 1.15, 'Compact string-array wimp + delicate decoded');
    }

    // strong_melee boosts MELEE specifically and NOT RANGED in live combat
    {
      const rangedBase = measureFirstRangedProjectileDamage(6764, () => {});
      const rangedStrongMelee = measureFirstRangedProjectileDamage(6764, (s, col) => {
        s.livingExpansion = {
          biotechXeno: { colonists: [{ id: col.id, xenogenes: ['strong_melee'] }] },
        };
        const bd = getColonistLiveCombatSynergyBreakdown(s, col.id);
        check(bd.geneMeleeDamageMult === 1.2, 'strong_melee geneMeleeDamageMult === 1.2');
        check(bd.combinedRangedDamageMult === 1, 'strong_melee combinedRangedDamageMult === 1 (ranged untouched)');
        check(bd.combinedMeleeDamageMult === 1.2, 'strong_melee combinedMeleeDamageMult === 1.2');
      });
      check(rangedStrongMelee === rangedBase, `strong_melee does NOT boost ranged shots (${rangedStrongMelee} === ${rangedBase})`);

      const meleeBase = measureFirstMeleeHitDamage(6764, () => {});
      const meleeStrong = measureFirstMeleeHitDamage(6764, (s, col) => {
        s.livingExpansion = {
          biotechXeno: { colonists: [{ id: col.id, xenogenes: ['strong_melee'] }] },
        };
      });
      check(meleeStrong === Math.round(meleeBase * 1.2), `strong_melee boosts live melee damage (${meleeStrong} vs base ${meleeBase})`);
    }

    // wimp triggers earlier pain-shock downing at higher HP, while overkill still kills
    {
      const s = createArenaColony(6766, 16);
      const [colNormal, colWimp] = s.pawns;
      s.livingExpansion = {
        biotechXeno: { colonists: [{ id: colWimp.id, xenogenes: ['wimp'] }] },
      };
      colNormal.hp = 100;
      colNormal.maxHp = 100;
      colWimp.hp = 100;
      colWimp.maxHp = 100;

      // Hit 1: 40 damage -> both stay at 60 HP standing
      applyDamageToPawn(s, colNormal, 40, false, 'Blunt trauma');
      applyDamageToPawn(s, colWimp, 40, false, 'Blunt trauma');
      check(!colNormal.downed && colNormal.hp === 60, 'Normal colonist standing at 60 HP');
      check(!colWimp.downed && colWimp.hp === 60, 'Wimp colonist still standing at 60 HP (> 30 threshold)');

      // Hit 2: 35 damage -> both drop to 25 HP; normal stands, wimp downs early!
      applyDamageToPawn(s, colNormal, 35, false, 'Blunt trauma');
      applyDamageToPawn(s, colWimp, 35, false, 'Blunt trauma');
      check(!colNormal.downed && colNormal.hp === 25, 'Normal colonist still standing at 25 HP');
      check(colWimp.downed && !colWimp.dead && colWimp.hp === 25, `Wimp colonist downs early from pain shock at 25 HP (downed=${colWimp.downed}, hp=${colWimp.hp})`);
      check(s.floatingTexts.some((ft) => ft.text === 'Pain Shock!'), 'Wimp early downing emits plain English Pain Shock! floating text');

      // Already downed wimp taking another non-lethal hit stays downed, then dies at <= 0 HP
      applyDamageToPawn(s, colWimp, 10, false, 'Blunt trauma');
      check(colWimp.downed && !colWimp.dead && colWimp.hp === 15, 'Downed wimp survives 10 dmg down to 15 HP');
      applyDamageToPawn(s, colWimp, 20, false, 'Blunt trauma');
      check(colWimp.dead && colWimp.hp === 0, 'Downed wimp dies cleanly when HP reaches 0');
    }

    // Hard mitigation cap: maxed armored + Legendary + Robust + Count STILL takes >= 25% lethal floor
    {
      const s = createArenaColony(6768, 18);
      const col = s.pawns[0];
      col.hasArmor = true;
      col.helmet = { id: 'h1', kind: 'flak_helmet', quality: 'masterwork', condition: 100 };
      col.worn = { kind: 'parka', condition: 100, warm: true } as unknown as Pawn['worn'];
      s.livingExpansion = {
        rimworldMedQual: { aw: [[55, 'Legendary Plate', 1, 6, 'Smith', 'Haven', 18, '', '']] },
        biotechXeno: { colonists: [{ id: col.id, xenogenes: ['robust'] }] },
        royaltyPsycasts: { colonists: [{ id: col.id, title: 'count' }] },
      };
      col.hp = 100;
      applyDamageToPawn(s, col, 40, false, 'Gunshot wound');
      const dmgTaken = 100 - col.hp;
      check(dmgTaken >= 10 && dmgTaken <= 14, `Max-stacked defensive colonist respects 25% lethal floor (took ${dmgTaken} of 40)`);
      // Sustained fire MUST still down a maxed colonist
      for (let i = 0; i < 12 && !col.downed && !col.dead; i++) {
        applyDamageToPawn(s, col, 40, false, 'Gunshot wound');
      }
      check(col.downed || col.dead, 'Max-stacked colonist is NEVER invincible against sustained lethal fire');
    }
  }

  // ── 5. Bionic Organs (bionic_eye, bionic_arm, bionic_heart, archotech_spine) ─
  {
    const s = createArenaColony(6770, 18);
    const [cEye, cArm, cHeart] = s.pawns;
    s.livingExpansion = {
      rimworldMedQual: {
        bionicLoadouts: [
          { colonistId: cEye.id, implants: ['bionic_eye', 'bionic_eyes'] }, // dedup check!
          { colonistId: cArm.id, implants: ['bionic_arm'] },
          { colonistId: cHeart.id, implants: ['bionic_heart', 'archotech_spine'] },
        ],
      },
    };
    const bdEye = getColonistLiveCombatSynergyBreakdown(s, cEye.id);
    const bdArm = getColonistLiveCombatSynergyBreakdown(s, cArm.id);
    const bdHeart = getColonistLiveCombatSynergyBreakdown(s, cHeart.id);

    check(bdEye.bionicDamageMult === 1.07 && bdEye.bionicAccuracyBonus === 0.08, 'bionic_eye (+ dedup bionic_eyes) grants 1.07 dmg & +0.08 aim');
    check(bdArm.bionicDamageMult === 1.1 && bdArm.bionicAccuracyBonus === 0.03, 'bionic_arm grants 1.10 dmg & +0.03 aim');
    check(bdHeart.bionicMoveMult === 1.24, `bionic_heart + archotech_spine grants 1.24 move mult (got ${bdHeart.bionicMoveMult})`);
    check(bdHeart.bionicBleedResist === 0.26, `bionic_heart + archotech_spine grants 0.26 bleed resist (got ${bdHeart.bionicBleedResist})`);
    check(bdHeart.bionicDamageMult === 1.05, `archotech_spine grants 1.05 dmg mult (got ${bdHeart.bionicDamageMult})`);

    // Compact `bi` numeric index decoding (0=heart, 2=eyes, 3=arm, 6=archotech_spine) + cap check
    {
      const sCap = createArenaColony(6771, 18);
      const col = sCap.pawns[0];
      sCap.livingExpansion = {
        rimworldMedQual: {
          v: 1,
          d: 18,
          bi: [[col.id, col.name, [0, 1, 2, 3, 4, 5, 6]]],
        },
      };
      const bdCap = getColonistLiveCombatSynergyBreakdown(sCap, col.id);
      check(bdCap.bionicDamageMult === 1.25, `Stacked bionics damage strictly capped at 1.25 (got ${bdCap.bionicDamageMult})`);
      check(bdCap.bionicMoveMult === 1.28, `Stacked bionics move strictly capped at 1.28 (got ${bdCap.bionicMoveMult})`);
      check(bdCap.bionicBleedResist === 0.34 && bdCap.bionicBleedResist <= 0.35, `Stacked bionics bleed resist strictly bounded <= 0.35 (got ${bdCap.bionicBleedResist})`);
      check(bdCap.bionicAccuracyBonus === 0.14, `Stacked bionics accuracy strictly capped at 0.14 (got ${bdCap.bionicAccuracyBonus})`);
    }

    // Live bionic_eye accuracy bonus increases ranged hit count over deterministic multi-shot volley
    {
      const countVolleyHits = (withBionicEye: boolean): number => {
        let hits = 0;
        for (let trial = 0; trial < 40; trial++) {
          const sv = createArenaColony(6800 + trial * 997, 18);
          sv.simulation = { seed: 6800 + trial * 997, remainder: 0, sequence: trial * 13 };
          const col = sv.pawns[0];
          sv.pawns = [col];
          const cx = Math.floor(sv.width / 2);
          const cy = Math.floor(sv.height / 2);
          col.x = cx - 8;
          col.y = cy;
          col.weapon = 'rifle';
          col.skills.shooting = 0; // base accuracy lowered by low skill + distance + sandbag cover
          col.drafted = true;
          col.attackCooldown = 0;
          sv.tiles[cy][cx + 1].structure = { type: 'sandbag', hp: 100, maxHp: 100 };
          markGridDirty(sv);
          const foe = addTestRaider(sv, `raider_eye_${trial}`, cx + 2, cy, 'fists');
          foe.attackCooldown = 99;
          if (withBionicEye) {
            sv.livingExpansion = {
              rimworldMedQual: {
                bionicLoadouts: [{ colonistId: col.id, implants: ['bionic_eye'] }],
              },
            };
          }
          commandDraftedAttack(sv, [col.id], foe.id);
          for (let tick = 0; tick < 30; tick++) {
            stepSimulation(sv, 1 / 30);
            const proj = sv.projectiles.find((p) => p.sourceId === col.id);
            if (proj) {
              if (proj.damage > 0) hits += 1;
              break;
            }
          }
        }
        return hits;
      };
      const baseHits = countVolleyHits(false);
      const eyeHits = countVolleyHits(true);
      check(eyeHits > baseHits, `bionic_eye measurably improves live ranged accuracy (${eyeHits}/40 hits > ${baseHits}/40 baseline)`);
    }

    // Live bleed resistance from bionic_heart + archotech_spine
    {
      const sBleed = createArenaColony(6772, 18);
      const [colBase, colHeart] = sBleed.pawns;
      sBleed.livingExpansion = {
        rimworldMedQual: {
          bionicLoadouts: [{ colonistId: colHeart.id, implants: ['bionic_heart', 'archotech_spine'] }],
        },
      };
      colBase.bleeding = 0;
      colHeart.bleeding = 0;
      applyDamageToPawn(sBleed, colBase, 20, true, 'Blade laceration');
      applyDamageToPawn(sBleed, colHeart, 20, true, 'Blade laceration');
      check(colBase.bleeding === 0.32, `Baseline bleed add === 0.32 (got ${colBase.bleeding})`);
      check(colHeart.bleeding === 0.24 && colHeart.bleeding < colBase.bleeding, `bionic_heart + archotech_spine lowers live bleeding to 0.24 (got ${colHeart.bleeding})`);
    }

    // Live movement speed boost from bionic_heart + bionic_spine (surviving bridge compaction) & archotech_spine
    {
      const walkDistance = (implants: Array<number | string> | null): number => {
        const sw = createArenaColony(6773, 18);
        const col = sw.pawns[0];
        sw.pawns = [col];
        const cx = Math.floor(sw.width / 2);
        const cy = Math.floor(sw.height / 2);
        col.x = cx - 6;
        col.y = cy;
        col.drafted = true;
        if (implants) {
          sw.livingExpansion = {
            lastExpansionDay: 18,
            rimworldMedQual: {
              v: 1,
              s: 6773,
              d: 18,
              c: 'Haven',
              q: 1,
              st: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
              ac: [],
              bi: [[col.id, col.name, implants]],
              ft: [],
              aw: [],
              ev: [],
              ld: 18,
            },
            rimworldMoodMental: {
              v: 1,
              s: 6773,
              d: 18,
              st: [0, 0, 0, 0, 0, 0, 0],
              co: [],
              rm: [],
              ch: [],
              ld: 18,
            },
          };
        }
        commandDraftedMove(sw, [col.id], cx + 6, cy);
        for (let i = 0; i < 30; i++) stepSimulation(sw, 1 / 30);
        return col.x - (cx - 6);
      };
      const distBase = walkDistance(null);
      const distHeartSpine = walkDistance([0, 1]); // canonical bionic_heart + bionic_spine (1.18x)
      const distArchotech = walkDistance([0, 6]); // bionic_heart + archotech_spine (1.24x)
      check(distBase > 2 && distHeartSpine > distBase * 1.12, `bionic_heart + bionic_spine measurably accelerates live movement (${distHeartSpine.toFixed(2)} vs ${distBase.toFixed(2)})`);
      check(distArchotech > distHeartSpine, `archotech_spine accelerates live movement faster than standard bionic_spine (${distArchotech.toFixed(2)} > ${distHeartSpine.toFixed(2)})`);
    }

    // Live bionic_arm + bionic_eye outgoing weapon damage boost
    const rangedBase = measureFirstRangedProjectileDamage(6774, () => {});
    const rangedBionic = measureFirstRangedProjectileDamage(6774, (sR, col) => {
      sR.livingExpansion = {
        rimworldMedQual: {
          bionicLoadouts: [{ colonistId: col.id, implants: ['bionic_eye', 'bionic_arm'] }],
        },
      };
    });
    check(rangedBionic > rangedBase, `bionic_eye + bionic_arm boosts live ranged damage (${rangedBionic} > ${rangedBase})`);
  }

  // ── 6. Imperial Royalty Composure (yeoman..count, +0..+8%) ──────────────────
  {
    const ranks: Array<[LiveRoyaltyTitleRank, number]> = [
      ['none', 0],
      ['yeoman', 0.015],
      ['acolyte', 0.025],
      ['knight', 0.04],
      ['praetor', 0.055],
      ['baron', 0.068],
      ['count', 0.08],
    ];
    let prevBonus = -1;
    for (const [rank, expected] of ranks) {
      const s = createArenaColony(6780, 20);
      const col = s.pawns[0];
      let roy = createRimworldRoyaltyPsycastsState({ seed: 6780, day: 20 });
      roy = registerRoyaltyColonist(roy, { id: col.id, name: col.name, title: rank }).state;
      s.livingExpansion = {
        royaltyPsycasts: JSON.parse(serializeRoyaltyPsycastsForSave(roy)),
      };
      const bd = getColonistLiveCombatSynergyBreakdown(s, col.id);
      check(bd.royaltyTitle === rank, `Compact Royalty rank ${rank} decoded`);
      check(bd.royaltyComposureBonus === expected, `Royalty ${rank} composure === ${expected} (got ${bd.royaltyComposureBonus})`);
      check(bd.royaltyComposureBonus > prevBonus, `Royalty composure strictly monotonic at ${rank}`);
      prevBonus = bd.royaltyComposureBonus;
    }

    // Live Count outgoing damage boost & incoming damage stability
    const countRanged = measureFirstRangedProjectileDamage(6785, (sR, col) => {
      sR.livingExpansion = {
        royaltyPsycasts: { colonists: [{ id: col.id, title: 'count' }] },
      };
    });
    const baseRanged = measureFirstRangedProjectileDamage(6785, () => {});
    check(countRanged === Math.round(baseRanged * 1.08), `Imperial Count boosts live ranged damage by +8% (${countRanged} vs ${baseRanged})`);

    const sInc = createArenaColony(6786, 20);
    const [cCommon, cCount] = sInc.pawns;
    sInc.livingExpansion = {
      royaltyPsycasts: { colonists: [{ id: cCount.id, title: 'count' }] },
    };
    cCommon.hp = 100;
    cCount.hp = 100;
    applyDamageToPawn(sInc, cCommon, 30, false, 'Gunshot wound');
    applyDamageToPawn(sInc, cCount, 30, false, 'Gunshot wound');
    check(cCommon.hp === 70 && cCount.hp === 72, `Imperial Count reduces incoming damage via composure (Commoner HP=${cCommon.hp}, Count HP=${cCount.hp})`);
  }

  // ── 7. Enemy Zero-Nerf Guarantee (Raiders & Hostiles Untouched) ─────────────
  {
    const s = createArenaColony(6790, 20);
    const col = s.pawns[0];
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    const raider = addTestRaider(s, 'raider_unnerfed_0000000000000001', cx + 3, cy, 'rifle');

    // Even if raider ID is injected into livingExpansion, enemies MUST stay exact 1.0 / 0!
    s.livingExpansion = {
      rimworldMedQual: {
        aw: [[88, 'Awful Gun', 0, 0, 'X', 'Y', 20, '', '']],
        colonistGear: { [raider.id]: { weaponQuality: 'awful', armorQuality: 'awful' } },
        bionicLoadouts: [{ colonistId: raider.id, implants: ['bionic_heart', 'bionic_arm'] }],
      },
      biotechXeno: {
        colonists: [{ id: raider.id, xenogenes: ['delicate', 'wimp'] }],
      },
      royaltyPsycasts: {
        colonists: [{ id: raider.id, title: 'count' }],
      },
    };
    const bdRaider = getColonistLiveCombatSynergyBreakdown(s, raider.id);
    check(bdRaider.hasActiveSynergy === false, 'Enemy raider NEVER receives livingExpansion synergy');
    check(bdRaider.weaponDamageMult === 1 && bdRaider.geneIncomingDamageMult === 1 && bdRaider.genePainThresholdDelta === 0, 'Enemy raider stats remain exact 1.0 / 0');

    // Raider incoming damage is NOT amplified by delicate or downed early by wimp
    raider.hp = 100;
    raider.maxHp = 100;
    applyDamageToPawn(s, raider, 30, false, 'Gunshot wound');
    check(raider.hp === 70 && !raider.downed, `Enemy raider takes exact unnerfed 30 damage (HP=${raider.hp})`);
    applyDamageToPawn(s, raider, 45, false, 'Gunshot wound');
    check(raider.hp === 25 && !raider.downed, `Enemy raider is NOT downed early by wimp at 25 HP (downed=${raider.downed})`);

    // Raider outgoing damage against a baseline colonist is 100% unnerfed
    const measureRaiderShot = (withLivingExp: boolean): number => {
      const sr = createArenaColony(6791, 20);
      const targetCol = sr.pawns[0];
      sr.pawns = [targetCol];
      const rx = Math.floor(sr.width / 2);
      const ry = Math.floor(sr.height / 2);
      targetCol.x = rx - 2;
      targetCol.y = ry;
      targetCol.drafted = true;
      targetCol.attackCooldown = 99;
      const foe = addTestRaider(sr, 'raider_shooter_0001', rx + 2, ry, 'rifle');
      foe.skills.shooting = 6;
      foe.attackCooldown = 0;
      if (withLivingExp) {
        sr.livingExpansion = {
          rimworldMedQual: {
            colonistGear: { [foe.id]: { weaponQuality: 'awful' } },
          },
        };
      }
      for (let t = 0; t < 60; t++) {
        stepSimulation(sr, 1 / 30);
        const proj = sr.projectiles.find((p) => p.sourceId === foe.id && p.damage > 0);
        if (proj) return proj.damage;
      }
      return 0;
    };
    const rShotBase = measureRaiderShot(false);
    const rShotWithExp = measureRaiderShot(true);
    check(rShotBase === WEAPONS.rifle.damage && rShotWithExp === rShotBase, `Enemy raider outgoing shot strictly unnerfed (${rShotWithExp} === ${rShotBase})`);
    check(col.faction === 'colony', 'Colony faction invariant intact');
  }

  // ── 8. Full 32-Char uid('col') IDs, 30Hz === 60Hz Parity, Plain English & Static Audit ──
  {
    const idAlpha = 'col_sharedprefix1234_alpha_00001'; // 32 chars
    const idBravo = 'col_sharedprefix1234_bravo_00002'; // 32 chars (same first 20 chars!)
    check(idAlpha.length === 32 && idBravo.length === 32, 'Test colonist IDs are exact 32-char uid(col) format');
    check(idAlpha.slice(0, 20) === idBravo.slice(0, 20), 'Test colonist IDs collide on first 20 chars to prove 32-char isolation');

    const s32 = createArenaColony(6795, 22);
    s32.pawns[0].id = idAlpha;
    s32.pawns[1].id = idBravo;
    s32.pawns[0].hasArmor = true;
    s32.pawns[1].hasArmor = true;

    let bio = createBiotechXenogeneticsState({ seed: 6795, day: 22 });
    bio = registerBiotechColonist(bio, { id: idAlpha, name: s32.pawns[0].name, xenogenes: ['robust'] }).state;
    bio = registerBiotechColonist(bio, { id: idBravo, name: s32.pawns[1].name, xenogenes: ['delicate'] }).state;

    let roy = createRimworldRoyaltyPsycastsState({ seed: 6795, day: 22 });
    roy = registerRoyaltyColonist(roy, { id: idAlpha, name: s32.pawns[0].name, title: 'count' }).state;
    roy = registerRoyaltyColonist(roy, { id: idBravo, name: s32.pawns[1].name, title: 'yeoman' }).state;

    s32.livingExpansion = {
      rimworldMedQual: {
        eq: [
          [idAlpha, 6, 6],
          [idBravo, 0, 0],
        ],
        bi: [
          [idAlpha, s32.pawns[0].name, ['bionic_eye', 'bionic_arm']],
          [idBravo, s32.pawns[1].name, ['bionic_heart']],
        ],
      },
      biotechXeno: JSON.parse(serializeBiotechXenogeneticsForSave(bio)),
      royaltyPsycasts: JSON.parse(serializeRoyaltyPsycastsForSave(roy)),
    };

    const bdAlpha = getColonistLiveCombatSynergyBreakdown(s32, idAlpha);
    const bdBravo = getColonistLiveCombatSynergyBreakdown(s32, idBravo);
    check(bdAlpha.qualityWeaponTier === 'legendary' && bdBravo.qualityWeaponTier === 'awful', '32-char IDs isolate weapon quality with zero collision');
    check(bdAlpha.qualityArmorTier === 'legendary' && bdBravo.qualityArmorTier === 'awful', '32-char IDs isolate armor quality with zero collision');
    check(bdAlpha.bionicDamageMult === 1.17 && bdBravo.bionicDamageMult === 1, '32-char IDs isolate bionics damage with zero collision');
    check(bdAlpha.bionicBleedResist === 0 && bdBravo.bionicBleedResist === 0.18, '32-char IDs isolate bionics bleed resist with zero collision');
    check(bdAlpha.geneIncomingDamageMult === 0.85 && bdBravo.geneIncomingDamageMult === 1.15, '32-char IDs isolate Biotech genes with zero collision');
    check(bdAlpha.royaltyTitle === 'count' && bdBravo.royaltyTitle === 'yeoman', '32-char IDs isolate Royalty titles with zero collision');

    // Exact 30Hz === 60Hz combat & movement parity with full Wave 67 synergies active
    const runParitySim = (hz: 30 | 60) => {
      const sp = createArenaColony(6798, 22);
      const col = sp.pawns[0];
      sp.pawns = [col];
      const cx = Math.floor(sp.width / 2);
      const cy = Math.floor(sp.height / 2);
      col.id = idAlpha;
      col.x = cx - 4;
      col.y = cy;
      col.weapon = 'rifle';
      col.hasArmor = true;
      col.drafted = true;
      const foe = addTestRaider(sp, 'raider_parity_0001', cx + 2, cy, 'rifle');
      foe.skills.shooting = 6;
      const bioP = registerBiotechColonist(
        createBiotechXenogeneticsState({ seed: 6798, day: 22 }),
        { id: idAlpha, name: col.name, xenogenes: ['robust'] }
      ).state;
      const royP = registerRoyaltyColonist(
        createRimworldRoyaltyPsycastsState({ seed: 6798, day: 22 }),
        { id: idAlpha, name: col.name, title: 'baron' }
      ).state;
      sp.livingExpansion = {
        lastExpansionDay: 22,
        rimworldMedQual: {
          v: 1,
          s: 6798,
          d: 22,
          c: 'Haven',
          q: 2,
          st: [0, 0, 0, 0, 0, 0, 0, 2, 1, 1, 0, 0, 0],
          ac: [],
          bi: [[idAlpha, col.name, [0, 2, 3, 6]]],
          ft: [],
          aw: [
            [7, 'Legendary Rifle', 0, 6, 'Smith', 'Haven', 22, '', ''],
            [8, 'Masterwork Armor', 1, 5, 'Smith', 'Haven', 22, '', ''],
          ],
          ev: [],
          ld: 22,
        },
        rimworldMoodMental: {
          v: 1,
          s: 6798,
          d: 22,
          st: [0, 0, 0, 0, 0, 0, 0],
          co: [],
          rm: [],
          ch: [],
          ld: 22,
        },
        biotechXeno: { ...JSON.parse(serializeBiotechXenogeneticsForSave(bioP)), ld: 22 },
        royaltyPsycasts: { ...JSON.parse(serializeRoyaltyPsycastsForSave(royP)), ld: 22 },
      };
      commandDraftedAttack(sp, [col.id], foe.id);
      const dt = 1 / hz;
      const steps = hz * 3; // 3 full simulated seconds
      for (let i = 0; i < steps; i++) {
        stepSimulation(sp, dt);
      }
      const endSynergy = getColonistLiveCombatSynergyBreakdown(sp, idAlpha);
      check(
        endSynergy.hasActiveSynergy &&
          endSynergy.qualityWeaponTier === 'legendary' &&
          endSynergy.qualityArmorTier === 'masterwork' &&
          endSynergy.royaltyTitle === 'baron',
        `${hz}Hz parity sim preserved all active Wave 67 synergies across ${steps} ticks`
      );
      return {
        colHp: col.hp,
        colBleed: col.bleeding,
        colX: Math.round(col.x * 10000),
        colY: Math.round(col.y * 10000),
        foeHp: foe.hp,
        foeDowned: foe.downed,
        foeDead: foe.dead,
        seq: sp.simulation?.sequence ?? -1,
      };
    };
    const r30 = runParitySim(30);
    const r60 = runParitySim(60);
    check(r30.foeHp < 150, `Parity sim actually engaged in combat (foeHp=${r30.foeHp})`);
    check(
      r30.colHp === r60.colHp &&
        r30.colBleed === r60.colBleed &&
        r30.colX === r60.colX &&
        r30.colY === r60.colY &&
        r30.foeHp === r60.foeHp &&
        r30.foeDowned === r60.foeDowned &&
        r30.foeDead === r60.foeDead &&
        r30.seq === r60.seq,
      `Exact 30Hz === 60Hz parity verified (30Hz=${JSON.stringify(r30)}, 60Hz=${JSON.stringify(r60)})`
    );

    // 100% Plain English summaryLabels (0 raw snake_case across every possible label)
    const sAllLabels = createArenaColony(6799, 22);
    const cL = sAllLabels.pawns[0];
    cL.hasArmor = true;
    const allLabels: string[] = [];
    for (const tier of ['awful', 'poor', 'good', 'excellent', 'masterwork', 'legendary'] as const) {
      sAllLabels.livingExpansion = {
        rimworldMedQual: {
          colonistGear: { [cL.id]: { weaponQuality: tier, armorQuality: tier } },
          bionicLoadouts: [
            {
              colonistId: cL.id,
              implants: [
                'bionic_eye',
                'bionic_arm',
                'bionic_heart',
                'archotech_spine',
                'bionic_spine',
                'bionic_leg',
                'archotech_neural_core',
              ],
            },
          ],
        },
        biotechXeno: {
          colonists: [{ id: cL.id, xenogenes: ['robust', 'delicate', 'strong_melee', 'wimp'] }],
        },
        royaltyPsycasts: {
          colonists: [{ id: cL.id, title: 'count' }],
        },
      };
      const bd = getColonistLiveCombatSynergyBreakdown(sAllLabels, cL.id);
      for (const lbl of bd.summaryLabels) allLabels.push(lbl);
    }
    check(allLabels.length >= 60, `Collected ${allLabels.length} summary labels across all tiers/bionics/genes/titles`);
    check(
      allLabels.every((lbl) => !RAW_SNAKE_RE.test(lbl) && lbl.trim().length > 0),
      'Zero raw snake_case in summaryLabels (100% plain English)'
    );

    // Static source audit: zero non-seeded RNG, zero simulationRandom in W67 block, zero new bridge imports
    const enginePath = path.resolve(process.cwd(), 'src/game/engine.ts');
    const engineSrc = fs.readFileSync(enginePath, 'utf8');
    const w67Start = engineSrc.indexOf('// ── WAVE 67 LIVE QUALITY, BIONICS, BIOTECH GENES & ROYALTY COMBAT SYNERGY ──');
    const w67End = engineSrc.indexOf('// ── END WAVE 67 LIVE QUALITY, BIONICS, BIOTECH GENES & ROYALTY COMBAT SYNERGY ──');
    check(w67Start > 0 && w67End > w67Start, 'Located Wave 67 synergy block in src/game/engine.ts');
    const w67Block = engineSrc.slice(w67Start, w67End);
    check(!/Math\.random\b/.test(w67Block), 'Static audit: 0 non-seeded RNG calls in Wave 67 block');
    check(!/simulationRandom\b/.test(w67Block), 'Static audit: 0 simulationRandom calls in Wave 67 block');
    check(!/liveRuntimeBridge/.test(w67Block), 'Static audit: 0 liveRuntimeBridge references in Wave 67 block');
    const bridgeImportLines = engineSrc
      .split('\n')
      .filter((line) => line.includes('liveRuntimeBridge'));
    check(
      bridgeImportLines.length <= 1 &&
        bridgeImportLines.every((l) => l.trim() === "import { stepLiveRuntimeBridge } from './liveRuntimeBridge';"),
      'Static audit: 0 new liveRuntimeBridge imports added to src/game/engine.ts'
    );

    const selfPath = path.resolve(process.cwd(), 'tests/wave67LiveQualityCombatEngine.test.ts');
    const selfSrc = fs.readFileSync(selfPath, 'utf8');
    const selfNoComments = selfSrc.replace(/\/\/[^\n]*/g, '');
    check(
      !/^\s*import\b[^\n]*liveRuntimeBridge/m.test(selfNoComments),
      'Static audit: 0 liveRuntimeBridge imports in wave67LiveQualityCombatEngine.test.ts'
    );
    check(
      !/Math\.random\s*\(/.test(selfNoComments),
      'Static audit: 0 non-seeded RNG calls in wave67LiveQualityCombatEngine.test.ts'
    );
  }

  return {
    passed: true,
    assertions,
    detail: `Wave 67 Live Quality, Bionics, Biotech Genes & Imperial Royalty Combat Engine verified (${assertions} assertions: Day 1-7 exact identity, 7-tier weapon & armor quality rich+compact, <=1.65x outgoing cap, sharp/blunt/heat mitigation & lethal floor, robust/delicate/strong_melee/wimp, bionic_eye/bionic_arm/bionic_heart/archotech_spine, yeoman..count composure, enemy zero-nerf, full 32-char IDs, 30Hz===60Hz parity, 0 Math.random, 0 snake_case, 0 bridge imports).`,
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave67LiveQualityCombatEngine')) {
  runWave67LiveQualityCombatEngineTests()
    .then((res) => {
      console.log(`PASS [wave67LiveQualityCombatEngine]: ${res.assertions} assertions — ${res.detail}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
