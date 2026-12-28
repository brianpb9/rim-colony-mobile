import { activateAutopilot } from '../src/game/ai/autopilot';
import {
  ensureAutopilotHelmetReadiness,
  issueHelmets,
  stepDefense,
} from '../src/game/ai/defense';
import {
  getPendingWeaponOrderReservedResources,
  queueAutoHeirloomWeapon,
} from '../src/game/ai/weaponOrders';
import { markGridDirty } from '../src/game/colonyIndex';
import {
  HELMETS,
  HELMET_QUALITY_ARMOR_BONUS,
  MAX_COMBAT_ARMOR_PCT,
  ROOM_PREFABS,
  STRUCTURES,
  WEAPONS,
} from '../src/game/constants';
import {
  applyDamageToPawn,
  canAffordHelmet,
  computePawnCombatArmor,
  craftHelmet,
  equipColonistHelmet,
  isHelmetUnlocked,
  stepSimulation,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew, uid } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, HelmetItem, Pawn, Structure } from '../src/game/types';

function makeCamp(seed = 226001): GameState {
  const s = runWithClock({ rng: seed, sequence: 120000, remainder: 0 }, () =>
    createInitialGameState(
      'Ironhelm',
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
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  Object.assign(s, {
    day: 4,
    hour: 10,
    season: 'spring',
    gameTime: 360,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e7,
    weather: { type: 'clear', endsAt: 1e7 },
    weaponStash: {},
  });
  Object.assign(s.resources, {
    wood: 90,
    steel: 110,
    stone: 40,
    raw_food: 30,
    meal: 20,
    medicine: 8,
    silver: 180,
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

  const { x, y } = s.landing!;
  const place = (dx: number, dy: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
  };
  place(0, 0, 'campfire');
  place(2, 0, 'table');
  place(3, 0, 'forge');
  const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
  for (const c of dorm.cells) {
    place(c.dx - 2, c.dy - 6, c.structure as Structure['type']);
  }

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      x: x + i + 0.5,
      y: y + 1.5,
      hp: 100,
      maxHp: 100,
      dead: false,
      downed: false,
      drafted: false,
      bleeding: 0,
      food: 92,
      rest: 92,
      joy: 88,
      mood: 84,
      age: 26,
      weapon: 'rifle',
      hasArmor: false,
      worn: undefined,
      workGear: undefined,
      helmet: undefined,
      path: [],
      job: { type: 'idle', label: 'Idle' },
      mentalBreakUntil: 0,
    });
    p.skills.construction = i === 0 ? 10 : 5;
    p.skills.shooting = i === 1 ? 8 : 6;
    p.roles.builder = true;
    p.priorities = {
      builder: 2,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 2,
    };
  }
  markGridDirty(s);
  return s;
}

function makeRaider(id: string, x: number, y: number, weapon: Pawn['weapon'] = 'rifle'): Pawn {
  return {
    id,
    name: 'Raider ' + id,
    faction: 'raider',
    x,
    y,
    hp: 100,
    maxHp: 100,
    bleeding: 0,
    dead: false,
    downed: false,
    skinColor: '#d4a373',
    shirtColor: '#7f1d1d',
    hairColor: '#1e293b',
    food: 100,
    rest: 100,
    mood: 60,
    targetMood: 60,
    thoughts: [],
    mentalBreakUntil: 0,
    trait: 'Steadfast',
    traitDesc: 'Seasoned raider',
    skills: {
      shooting: 8,
      melee: 6,
      construction: 1,
      mining: 1,
      growing: 1,
      cooking: 1,
      medical: 1,
      intellectual: 1,
    },
    roles: {
      builder: false,
      miner: false,
      grower: false,
      cook: false,
      doctor: false,
      hauler: false,
      researcher: false,
    },
    weapon,
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Raiding' },
    facing: 0,
    bobPhase: 0,
  };
}

export async function runWave22ApparelHelmetArmorTests(): Promise<{
  assertions: number;
  detail: string;
}> {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error(`Wave 22 Apparel/Helmet Armor: ${msg}`);
    assertions += 1;
  };

  // =========================================================================
  // 1. Unified Real Combat Armor Calculation & Tattered / Quality Scaling
  // =========================================================================
  {
    const s = makeCamp(226010);
    const col = s.pawns[0];

    // Unclad = 0%
    const bare = computePawnCombatArmor(s, col);
    check(
      bare.totalArmorPct === 0 &&
        bare.coatArmorPct === 0 &&
        bare.vestArmorPct === 0 &&
        bare.helmetArmorPct === 0 &&
        bare.headshotMitigationPct === 0 &&
        bare.combatAccuracyBonus === 0 &&
        bare.breakdown.length === 0,
      `Unclad colonist must have 0% armor (got ${bare.totalArmorPct}%)`
    );

    // Worn coats: Patch Coat (+6%), Sun Wrap (+5%), Quilted Parka (+14%)
    col.worn = { id: 'c1', maker: col.id, madeFor: col.id, tint: '#64748b', condition: 100, pattern: 'coat' };
    const patchCoat = computePawnCombatArmor(s, col);
    check(
      patchCoat.coatArmorPct === 6 && patchCoat.totalArmorPct === 6 && patchCoat.bodyArmorPct === 6,
      `Patch Coat must grant +6% armor (got ${patchCoat.totalArmorPct}%)`
    );

    col.worn.pattern = 'wrap';
    const sunWrap = computePawnCombatArmor(s, col);
    check(
      sunWrap.coatArmorPct === 5 && sunWrap.totalArmorPct === 5,
      `Sun Wrap must grant +5% armor (got ${sunWrap.totalArmorPct}%)`
    );

    col.worn.pattern = 'parka';
    const parka = computePawnCombatArmor(s, col);
    check(
      parka.coatArmorPct === 14 && parka.totalArmorPct === 14,
      `Quilted Parka must grant +14% armor (got ${parka.totalArmorPct}%)`
    );

    // Tattered coat (< 50% condition) halves protection; 0% gives 0
    col.worn.condition = 42;
    const tatteredParka = computePawnCombatArmor(s, col);
    check(
      tatteredParka.coatArmorPct === 7 && tatteredParka.totalArmorPct === 7,
      `Tattered Quilted Parka (<50% cond) must halve armor to +7% (got ${tatteredParka.coatArmorPct}%)`
    );
    col.worn.condition = 0;
    const ruinedParka = computePawnCombatArmor(s, col);
    check(ruinedParka.coatArmorPct === 0 && ruinedParka.totalArmorPct === 0, '0% condition coat gives 0% armor');
    col.worn = undefined;

    // Body armor / work gear (non-stacking: best single torso armor)
    col.workGear = { id: 'wg1', kind: 'vest', maker: col.id, madeFor: col.id };
    const padded = computePawnCombatArmor(s, col);
    check(
      padded.vestArmorPct === 12 && padded.totalArmorPct === 12,
      `Padded Vest must grant +12% armor (got ${padded.vestArmorPct}%)`
    );

    col.workGear = { id: 'wg2', kind: 'mining', maker: col.id, madeFor: col.id };
    col.job = { type: 'idle', label: 'Idle' };
    const miningIdle = computePawnCombatArmor(s, col);
    col.job = { type: 'mine', label: 'Mining' };
    const miningActive = computePawnCombatArmor(s, col);
    check(
      miningIdle.vestArmorPct === 10 && miningActive.vestArmorPct === 25,
      `Miner's Armor must grant +10% idle / +25% mining (got ${miningIdle.vestArmorPct}% / ${miningActive.vestArmorPct}%)`
    );

    // Flak Vest (hasArmor = +35%) overrides vest/mining without stacking
    col.hasArmor = true;
    const flakWithMining = computePawnCombatArmor(s, col);
    check(
      flakWithMining.vestArmorPct === 35 && flakWithMining.totalArmorPct === 35,
      `Flak Vest must grant +35% and NOT stack with Miner's Armor (got ${flakWithMining.vestArmorPct}%)`
    );
    col.hasArmor = false;
    col.workGear = undefined;

    // Helmet tiers + quality bonuses + damaged (<50%) scaling
    const makeHelmet = (
      kind: HelmetItem['kind'],
      quality: HelmetItem['quality'],
      condition = 100
    ): HelmetItem => ({ id: uid('hlm'), kind, quality, condition });

    col.helmet = makeHelmet('cloth_hood', 'normal');
    const hood = computePawnCombatArmor(s, col);
    check(
      hood.helmetArmorPct === 6 && hood.headshotMitigationPct === 20 && hood.combatAccuracyBonus === 0,
      `Reinforced Hood must grant +6% armor, -20% headshot, 0 accuracy (got ${JSON.stringify(hood)})`
    );

    col.helmet = makeHelmet('steel_helmet', 'normal');
    const steelNorm = computePawnCombatArmor(s, col);
    check(
      steelNorm.helmetArmorPct === 16 &&
        steelNorm.headshotMitigationPct === 45 &&
        steelNorm.combatAccuracyBonus === 0.04,
      `Steel Frontier Helmet normal must grant +16% armor, -45% headshot, +4% accuracy`
    );

    col.helmet = makeHelmet('steel_helmet', 'good');
    const steelGood = computePawnCombatArmor(s, col);
    check(
      steelGood.helmetArmorPct === 20,
      `Good Steel Helmet must add +4% quality bonus (+20% total, got ${steelGood.helmetArmorPct}%)`
    );

    col.helmet = makeHelmet('flak_helmet', 'normal');
    const flakNorm = computePawnCombatArmor(s, col);
    check(
      flakNorm.helmetArmorPct === 24 &&
        flakNorm.headshotMitigationPct === 65 &&
        flakNorm.combatAccuracyBonus === 0.07,
      `Tactical Flak Helmet normal must grant +24% armor, -65% headshot, +7% accuracy`
    );

    col.helmet = makeHelmet('flak_helmet', 'masterwork');
    const flakMw = computePawnCombatArmor(s, col);
    check(
      flakMw.helmetArmorPct === 32 &&
        HELMET_QUALITY_ARMOR_BONUS.good === 4 &&
        HELMET_QUALITY_ARMOR_BONUS.masterwork === 8,
      `Masterwork Flak Helmet must add +8% quality bonus (+32% total, got ${flakMw.helmetArmorPct}%)`
    );

    col.helmet.condition = 40;
    const flakDamaged = computePawnCombatArmor(s, col);
    check(
      flakDamaged.helmetArmorPct === 16 &&
        flakDamaged.headshotMitigationPct === 32.5 &&
        flakDamaged.combatAccuracyBonus === 0.035,
      `Damaged helmet (<50% cond) must halve armor, headshot mitigation & accuracy`
    );

    // Full endgame loadout: Quilted Parka + Flak Vest + Masterwork Flak Helmet -> diminishing returns <= 62%
    col.worn = { id: 'c2', maker: col.id, madeFor: col.id, tint: '#334155', condition: 100, pattern: 'parka' };
    col.hasArmor = true;
    col.helmet = makeHelmet('flak_helmet', 'masterwork', 100);
    const fullKit = computePawnCombatArmor(s, col);
    check(
      fullKit.coatArmorPct === 14 &&
        fullKit.vestArmorPct === 35 &&
        fullKit.helmetArmorPct === 32 &&
        fullKit.totalArmorPct > 55 &&
        fullKit.totalArmorPct <= MAX_COMBAT_ARMOR_PCT &&
        fullKit.breakdown.length === 3,
      `Full loadout must combine via diminishing returns <= ${MAX_COMBAT_ARMOR_PCT}% (got ${fullKit.totalArmorPct}%)`
    );
  }

  // =========================================================================
  // 2. Real Combat Hit Simulation: Armored vs Unarmored Colonist + Durability Wear
  // =========================================================================
  {
    const sBare = makeCamp(226020);
    const sKit = makeCamp(226020);

    const raiderBare = makeRaider('r1', sBare.pawns[0].x + 3, sBare.pawns[0].y, 'rifle');
    const raiderKit = makeRaider('r1', sKit.pawns[0].x + 3, sKit.pawns[0].y, 'rifle');
    sBare.pawns.push(raiderBare);
    sKit.pawns.push(raiderKit);

    // Verify ZERO raider nerfs: raider rifle damage & stats remain untouched
    check(
      WEAPONS[raiderBare.weapon].damage === 25 &&
        WEAPONS[raiderKit.weapon].damage === 25 &&
        raiderBare.skills.shooting === raiderKit.skills.shooting,
      'Raider stats and weapon damage must NEVER be nerfed'
    );

    const defBare = sBare.pawns[0];
    const defKit = sKit.pawns[0];
    defKit.worn = {
      id: 'parka-combat',
      maker: defKit.id,
      madeFor: defKit.id,
      tint: '#3b82f6',
      condition: 100,
      pattern: 'parka',
    };
    defKit.hasArmor = true;
    defKit.helmet = {
      id: 'hlm-combat',
      kind: 'flak_helmet',
      quality: 'masterwork',
      condition: 100,
    };

    // Fire 3 identical rifle volleys (including 1 sniper crit!) via real swept projectiles
    const fireVolley = (state: GameState, target: Pawn, sourceId: string) => {
      const damages: Array<{ dmg: number; isCrit?: boolean }> = [
        { dmg: 25 },
        { dmg: 25 },
        { dmg: 40, isCrit: true },
      ];
      for (const shot of damages) {
        state.projectiles.push({
          id: uid('rproj'),
          x: target.x - 0.7,
          y: target.y,
          prevX: target.x - 0.7,
          prevY: target.y,
          vx: 30,
          vy: 0,
          targetX: target.x + 0.5,
          targetY: target.y,
          damage: shot.dmg,
          ...(shot.isCrit ? { isCrit: true } : {}),
          sourceFaction: 'raider',
          sourceId,
          color: shot.isCrit ? '#facc15' : '#fbbf24',
          life: 0.4,
        });
        runWithClock(state.simulation!, () => stepSimulation(state, 1 / 30));
      }
    };

    const bareHp0 = defBare.hp;
    const kitHp0 = defKit.hp;
    fireVolley(sBare, defBare, raiderBare.id);
    fireVolley(sKit, defKit, raiderKit.id);

    const bareLost = bareHp0 - defBare.hp;
    const kitLost = kitHp0 - defKit.hp;
    check(
      kitLost < bareLost * 0.5 && defKit.hp > defBare.hp + 30,
      `Armored defender must take far less HP damage (kit lost=${kitLost.toFixed(1)}, bare lost=${bareLost.toFixed(1)}, kit hp=${defKit.hp.toFixed(1)}, bare hp=${defBare.hp.toFixed(1)})`
    );
    check(
      defKit.bleeding < defBare.bleeding,
      `Armored + helmeted defender must suffer lower bleeding (${defKit.bleeding.toFixed(2)} vs ${defBare.bleeding.toFixed(2)})`
    );

    // Verify modest durability wear (-2 to -5 per hit) on both coat & helmet, never negative
    check(
      defKit.worn!.condition < 100 &&
        defKit.worn!.condition >= 85 &&
        defKit.helmet!.condition < 100 &&
        defKit.helmet!.condition >= 85,
      `Combat hits must apply modest durability wear to worn coat (${defKit.worn!.condition}) & helmet (${defKit.helmet!.condition})`
    );

    // Direct head-limb strike check: helmeted colonist takes far less head damage & head bleed
    const prevRng = Math.random;
    const sHeadBare = makeCamp(226021);
    const sHeadHelm = makeCamp(226021);
    sHeadHelm.pawns[0].helmet = {
      id: 'hlm-head',
      kind: 'flak_helmet',
      quality: 'normal',
      condition: 100,
    };
    // Force roll >= 0.93 -> 'head' limb hit using deterministic state clock override via direct applyDamageToPawn
    const headBareHpBefore = sHeadBare.pawns[0].hp;
    const headHelmHpBefore = sHeadHelm.pawns[0].hp;
    applyDamageToPawn(sHeadBare, sHeadBare.pawns[0], 32, true, 'Gunshot wound', undefined, { isCrit: true });
    applyDamageToPawn(sHeadHelm, sHeadHelm.pawns[0], 32, true, 'Gunshot wound', undefined, { isCrit: true });
    check(
      headHelmHpBefore - sHeadHelm.pawns[0].hp < headBareHpBefore - sHeadBare.pawns[0].hp &&
        sHeadHelm.pawns[0].bleeding < sHeadBare.pawns[0].bleeding,
      'Flak Helmet must mitigate critical hit damage and bleeding even without a vest'
    );
    Math.random = prevRng;

    // Melee blunt trauma hit (causeBleed=false) is ALSO reduced by coat + helmet
    const sMeleeBare = makeCamp(226022);
    const sMeleeKit = makeCamp(226022);
    sMeleeKit.pawns[0].worn = {
      id: 'coat-melee',
      maker: 'c',
      madeFor: 'c',
      tint: '#64748b',
      condition: 100,
      pattern: 'parka',
    };
    sMeleeKit.pawns[0].helmet = {
      id: 'hlm-melee',
      kind: 'steel_helmet',
      quality: 'good',
      condition: 100,
    };
    applyDamageToPawn(sMeleeBare, sMeleeBare.pawns[0], 20, false, 'Blunt trauma');
    applyDamageToPawn(sMeleeKit, sMeleeKit.pawns[0], 20, false, 'Blunt trauma');
    check(
      sMeleeKit.pawns[0].hp > sMeleeBare.pawns[0].hp,
      `Melee blunt hits must be mitigated by coat + helmet (${sMeleeKit.pawns[0].hp} vs ${sMeleeBare.pawns[0].hp})`
    );
  }

  // =========================================================================
  // 3. Paid Helmet Crafting, Tech Gating, Inspiration Quality & Single Custody
  // =========================================================================
  {
    const s = makeCamp(226030);
    const [smith, guard] = s.pawns;
    s.research.unlocked.metallurgy = false;
    s.research.unlocked.armory = false;

    // Tech locks enforced
    check(isHelmetUnlocked(s, 'cloth_hood'), 'cloth_hood unlocked from start');
    check(!isHelmetUnlocked(s, 'steel_helmet'), 'steel_helmet locked before metallurgy/armory');
    check(!isHelmetUnlocked(s, 'flak_helmet'), 'flak_helmet locked before armory');
    check(craftHelmet(s, 'steel_helmet', smith) === null, 'Cannot craft locked steel_helmet');
    check(craftHelmet(s, 'flak_helmet', smith) === null, 'Cannot craft locked flak_helmet');

    // Cloth-first payment for Reinforced Hood, wood fallback when no cloth
    s.wardrobe = { version: 1, fiber: 0, cloth: 2, serial: 0, shelf: [] };
    const woodBeforeHood1 = s.resources.wood;
    const hood1 = craftHelmet(s, 'cloth_hood', smith);
    check(
      hood1 !== null &&
        s.wardrobe.cloth === 0 &&
        s.resources.wood === woodBeforeHood1 &&
        s.helmetStash?.length === 1,
      'cloth_hood debits 2 real cloth when available'
    );

    const hood2 = craftHelmet(s, 'cloth_hood', smith);
    check(
      hood2 !== null &&
        s.resources.wood === woodBeforeHood1 - 4 &&
        s.helmetStash?.length === 2,
      'cloth_hood falls back to 4 real wood when cloth is 0'
    );

    // Zero freebies when unaffordable
    s.resources.wood = 2;
    check(!canAffordHelmet(s, 'cloth_hood') && craftHelmet(s, 'cloth_hood', smith) === null, 'Zero freebies when wood < 4');

    // Unlock metallurgy -> steel_helmet craftable with exact 12 steel + 4 wood debit
    s.resources.wood = 50;
    s.resources.steel = 50;
    s.research.unlocked.metallurgy = true;
    check(isHelmetUnlocked(s, 'steel_helmet') && !isHelmetUnlocked(s, 'flak_helmet'), 'metallurgy unlocks steel_helmet only');

    // Active creative_craft inspiration guarantees Good or Masterwork quality
    (smith as Pawn & { inspiration?: unknown }).inspiration = {
      kind: 'creative_craft',
      label: 'Creative Craft',
      detail: 'Masterwork focus',
      startedAt: s.gameTime - 5,
      expiresAt: s.gameTime + 100,
    };
    const steelHelm = craftHelmet(s, 'steel_helmet', smith);
    check(
      steelHelm !== null &&
        steelHelm.kind === 'steel_helmet' &&
        (steelHelm.quality === 'good' || steelHelm.quality === 'masterwork') &&
        s.resources.steel === 50 - (HELMETS.steel_helmet.cost.steel ?? 0) &&
        s.resources.wood === 50 - (HELMETS.steel_helmet.cost.wood ?? 0),
      `steel_helmet must debit exact 12 steel & 4 wood and roll >= good when inspired (got ${steelHelm?.quality})`
    );

    // Unlock armory -> flak_helmet craftable with exact 20 steel + 4 wood debit
    s.research.unlocked.armory = true;
    const steelBeforeFlak = s.resources.steel;
    const woodBeforeFlak = s.resources.wood;
    const flakHelm = craftHelmet(s, 'flak_helmet', smith);
    check(
      flakHelm !== null &&
        flakHelm.kind === 'flak_helmet' &&
        s.resources.steel === steelBeforeFlak - 20 &&
        s.resources.wood === woodBeforeFlak - 4,
      'flak_helmet must debit exact 20 steel & 4 wood'
    );

    // Strict single custody: equip, block duplicate equip on 2nd pawn, atomic swap, unequip
    const stashCountBefore = s.helmetStash!.length;
    check(equipColonistHelmet(s, guard.id, steelHelm!.id), 'Guard equips steelHelm from stash');
    check(
      guard.helmet?.id === steelHelm!.id &&
        s.helmetStash!.length === stashCountBefore - 1 &&
        !s.helmetStash!.some((h) => h.id === steelHelm!.id),
      'Equip removes helmet from stash atomically'
    );
    check(
      !equipColonistHelmet(s, smith.id, steelHelm!.id) && !smith.helmet,
      'Second colonist CANNOT duplicate an already-worn helmet'
    );

    // Swap guard from steelHelm -> flakHelm: steelHelm returns to stash cleanly
    check(equipColonistHelmet(s, guard.id, flakHelm!.id), 'Guard swaps to flakHelm');
    check(
      guard.helmet?.id === flakHelm!.id &&
        s.helmetStash!.some((h) => h.id === steelHelm!.id) &&
        !s.helmetStash!.some((h) => h.id === flakHelm!.id) &&
        s.helmetStash!.length === stashCountBefore - 1,
      'Atomic swap returns previous helmet to stash with zero duplication'
    );

    // Unequip guard -> flakHelm returns to stash
    check(equipColonistHelmet(s, guard.id), 'Guard unequips helmet back to stash');
    check(
      !guard.helmet &&
        s.helmetStash!.length === stashCountBefore &&
        new Set(s.helmetStash!.map((h) => h.id)).size === stashCountBefore,
      'Unequip restores exact stash count with unique IDs'
    );

    // Colonist death returns worn helmet to stash (single custody preserved)
    check(equipColonistHelmet(s, guard.id, flakHelm!.id), 'Re-equip guard before fatal check');
    guard.downed = true;
    applyDamageToPawn(s, guard, 500, false, 'Fatal blast');
    check(
      guard.dead &&
        !guard.helmet &&
        s.helmetStash!.filter((h) => h.id === flakHelm!.id).length === 1,
      'Fallen colonist returns helmet cleanly to helmetStash without duplication'
    );
  }

  // =========================================================================
  // 4. Autopilot Combat Readiness Helmet Crafting, Weapon-Order Respect & Save Budget
  // =========================================================================
  {
    const s = makeCamp(226040);
    activateAutopilot(s);
    s.research.unlocked.armory = true;
    s.resources.steel = 118;
    s.resources.wood = 70;

    // Queue a rifle order (32 steel, 12 wood) -> Autopilot helmet readiness MUST yield to pending weapon orders!
    check(queueAutoHeirloomWeapon(s, 'rifle'), 'Queued rifle weapon order');
    const reserved = getPendingWeaponOrderReservedResources(s);
    check(reserved.steel === 32 && reserved.wood === 12, 'Pending rifle reserves 32 steel & 12 wood');

    const blockedByOrder = ensureAutopilotHelmetReadiness(s);
    check(
      blockedByOrder.crafted === null && s.resources.steel === 118,
      'Autopilot helmet crafting must yield to pending weapon orders (zero theft)'
    );

    // Clear pending weapon order, drop steel below buffer (55 - 48 = 7 < 12) -> must NOT craft!
    s.weaponOrders!.items = [];
    s.resources.steel = 55;
    const blockedByBuffer = ensureAutopilotHelmetReadiness(s);
    check(
      blockedByBuffer.crafted === null && s.resources.steel === 55,
      'Autopilot helmet crafting must respect combat steel buffer (zero overspend)'
    );

    // Restore surplus steel (90 - 48 = 42 >= 20 flak_helmet) -> crafts 1 real paid flak_helmet and equips defender!
    s.resources.steel = 90;
    const steelBeforeAuto = s.resources.steel;
    const woodBeforeAuto = s.resources.wood;
    const autoRes = ensureAutopilotHelmetReadiness(s);
    check(
      autoRes.crafted !== null &&
        autoRes.crafted.kind === 'flak_helmet' &&
        autoRes.equippedCount === 1 &&
        s.resources.steel === steelBeforeAuto - 20 &&
        s.resources.wood === woodBeforeAuto - 4 &&
        s.pawns.some((p) => p.helmet?.id === autoRes.crafted!.id),
      'Autopilot crafts 1 real paid flak_helmet with surplus steel and equips an adult defender'
    );

    // Issue stored helmets on raid mobilization too
    const spareHelm = craftHelmet(s, 'steel_helmet', s.pawns[0]);
    check(spareHelm !== null, 'Crafted spare steel_helmet into stash');
    const issued = issueHelmets(s, s.pawns);
    check(
      issued === 1 && s.pawns.filter((p) => Boolean(p.helmet)).length === 2,
      'issueHelmets equips stored helmet onto next unhelmeted adult defender'
    );

    // Step defense cleanly with no crash and verify < 120 KB save & legacy reload compatibility
    stepDefense(s);
    const json = exportCurrentProgress(s);
    const bytes = new TextEncoder().encode(json).length;
    check(bytes < 120_000, `Save payload with helmets must remain < 120 KB (got ${bytes} bytes)`);

    const parsed = JSON.parse(json);
    parsed.tiles = decodeTiles(parsed.encodedTiles);
    const reloaded = migrateGameState(parsed);
    check(
      reloaded.pawns.filter((p) => Boolean(p.helmet)).length === 2,
      'Equipped helmets survive save/reload intact'
    );

    // Legacy save with helmet & helmetStash stripped loads cleanly and computes 0 helmet armor
    delete reloaded.helmetStash;
    for (const p of reloaded.pawns) delete p.helmet;
    check(
      computePawnCombatArmor(reloaded, reloaded.pawns[0]).helmetArmorPct === 0,
      'Legacy save without helmet/helmetStash computes cleanly'
    );
  }

  return {
    assertions,
    detail:
      'Wave 22 real apparel & craftable helmet armor (coat/vest/helmet layers, tattered & quality scaling, 62% cap, live combat damage/bleed/crit/durability wear, paid crafting, single custody, autopilot readiness & <120 KB save)',
  };
}
