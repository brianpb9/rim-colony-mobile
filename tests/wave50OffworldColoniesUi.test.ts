import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave50OffworldViewModel,
  executeWave50FoundDaughterColony,
  executeWave50LaunchPlanetMigration,
  executeWave50ReinforceDaughterColony,
  executeWave50UpgradeDaughterColony,
  WorldModal,
} from '../src/components/WorldModal';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  createAlienTechAscensionState,
  serializeAlienTechAscension,
  type AlienTechAscensionState,
} from '../src/game/systems/alienTechAscension';
import {
  createOffworldMigrationState,
  DAUGHTER_COLONY_CATALOG,
  DAUGHTER_COLONY_SPECIALIZATIONS,
  EXOPLANET_CATALOG,
  EXOPLANET_IDS,
  foundDaughterColony,
  serializeOffworldMigration,
  stepOffworldMigrationDaily,
  type OffworldMigrationState,
} from '../src/game/systems/offworldMigration';
import type { GameState, StructureType } from '../src/game/types';

type StateWithLivingOffworldTest = GameState & {
  livingExpansion?: {
    offworld?: unknown;
    alienAscension?: unknown;
    norlandCourt?: unknown;
    [key: string]: unknown;
  };
  wave50Offworld?: unknown;
};

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|kapal|planet|bintang)\b/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:mining_outpost|agrarian_breadbasket|xeno_research_citadel|verdant_gaia|crystalline_forge|archon_relic_world|crimson_frontier|modular_starship|xeno_drive_gravship|dual_fleet|under_raid|raw_food|colony_founded|colony_upgraded|tribute_delivered|frontier_raid|defense_reinforced|raid_breach|planet_migration|phase_lance_rifle|singularity_arc_cannon|plasma_edge_glaive|adaptive_phase_exo_armor|xeno_android_chassis|anti_grav_skimmer|phase_gate_teleporter|holographic_dream_dome|zero_g_arena|empathic_resonance_spire|zero_point_generator|bio_alloy_wall|molecular_synth_kitchen)\b/;

function makeTestColony(seed = 500201, day = 14): StateWithLivingOffworldTest {
  const s = runWithClock({ rng: seed, sequence: 5002, remainder: 0 }, () =>
    createInitialGameState(
      'Starfall Bastion',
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
  ) as StateWithLivingOffworldTest;
  s.day = day;
  s.hour = 11;
  s.gameTime = day * SECONDS_PER_DAY;
  s.weather = { type: 'clear', endsAt: (day + 2) * SECONDS_PER_DAY };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  while (s.pawns.length < 5 && s.pawns.length > 0) {
    const base = s.pawns[0];
    s.pawns.push({
      ...base,
      id: `pioneer-${s.pawns.length + 1}`,
      name: `Pioneer ${s.pawns.length + 1}`,
      age: 26 + s.pawns.length,
      isYouth: false,
      skills: { ...base.skills },
      needs: { ...base.needs },
      roles: { ...base.roles },
    });
  }
  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.isYouth = false;
    p.hp = p.maxHp || 100;
    p.age = Math.max(22, p.age ?? 26);
  }
  Object.assign(s.resources, {
    wood: 900,
    stone: 400,
    steel: 700,
    raw_food: 160,
    meal: 220,
    medicine: 40,
    silver: 2200,
    component: 36,
    chemfuel: 420,
  });
  return s;
}

function buildConnectedModularStarshipOnMap(
  state: StateWithLivingOffworldTest,
  casketCount = 5
): void {
  const cx = Math.max(4, Math.min(state.width - 8, Math.floor(state.width / 2)));
  const cy = Math.max(4, Math.min(state.height - 6, Math.floor(state.height / 2)));

  const place = (x: number, y: number, type: StructureType) => {
    const tile = state.tiles[y]?.[x];
    if (!tile) return;
    tile.terrain = 'stone_floor';
    tile.natural = 'none';
    tile.fire = 0;
    tile.designation = 'none';
    tile.structure = {
      type,
      hp: 300,
      maxHp: 300,
      brokenDown: false,
    };
  };

  place(cx - 2, cy, 'ship_engine');
  place(cx - 1, cy, 'ship_beam');
  place(cx, cy, 'ship_reactor');
  place(cx + 1, cy, 'ship_beam');
  place(cx + 2, cy, 'ship_engine');
  place(cx, cy - 1, 'ship_ai_core');

  const casketOffsets: Array<[number, number]> = [
    [cx - 1, cy - 1],
    [cx + 1, cy - 1],
    [cx - 1, cy + 1],
    [cx, cy + 1],
    [cx + 1, cy + 1],
    [cx + 2, cy + 1],
  ];
  for (let i = 0; i < Math.min(casketCount, casketOffsets.length); i += 1) {
    place(casketOffsets[i][0], casketOffsets[i][1], 'ship_casket');
  }
  state.gridVersion = (state.gridVersion ?? 0) + 1;
}

function attachAlienAscension(
  state: StateWithLivingOffworldTest,
  opts: {
    gravships?: number;
    blueprints?: AlienTechAscensionState['unlockedTechs'];
    androids?: Array<{ id: string; name: string }>;
  }
): void {
  const alien = createAlienTechAscensionState(500299, state.day);
  alien.builtTransports.xeno_drive_gravship = opts.gravships ?? 0;
  alien.unlockedTechs = [...(opts.blueprints ?? [])];
  alien.androids = (opts.androids ?? []).map((a) => ({
    colonistId: a.id,
    colonistName: a.name,
    ascendedDay: Math.max(10, state.day - 2),
    bleedingImmunity: true,
    minSafeTempC: -70,
    maxSafeTempC: 80,
    workEfficiencyBonusPct: 28,
    combatEfficiencyBonusPct: 28,
    immuneToInfection: true,
    ideoligionStance: 'celebrated',
    moraleImpact: 4,
  }));

  if (!state.livingExpansion) state.livingExpansion = {};
  state.livingExpansion.alienAscension = {
    v: 1,
    d: state.day,
    p: JSON.parse(serializeAlienTechAscension(alien)),
  };
}

function attachKnowledgeBooks(
  state: StateWithLivingOffworldTest,
  books: Array<{ id: string; doctrineId: string; title: string }>
): void {
  if (!state.livingExpansion) state.livingExpansion = {};
  state.livingExpansion.norlandCourt = {
    v: 1,
    d: state.day,
    b: books.map((b) => ({
      i: b.id,
      d: b.doctrineId,
      t: b.title,
      c: 2,
      m: [],
      s: 'transcribed',
    })),
  };
}

function utf8Bytes(obj: unknown): number {
  return new TextEncoder().encode(JSON.stringify(obj)).length;
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let cursor = 0;
  while (cursor < source.length) {
    const start = source.indexOf('<button', cursor);
    if (start === -1) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      cursor = start + 7;
      continue;
    }
    let i = start + 7;
    let braceDepth = 0;
    let quote: string | null = null;
    while (i < source.length) {
      const ch = source[i];
      if (quote) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'" || ch === '`') {
          quote = ch;
        } else if (ch === '{') {
          braceDepth += 1;
        } else if (ch === '}') {
          braceDepth = Math.max(0, braceDepth - 1);
        } else if (ch === '>' && braceDepth === 0) {
          tags.push(source.slice(start, i + 1));
          cursor = i + 1;
          break;
        }
      }
      i += 1;
    }
    if (i >= source.length) break;
  }
  return tags;
}

export function runWave50OffworldColoniesUiTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: boolean, label: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 50 Off-World Colonies UI assertion failed: ${label}`);
    }
  };

  // =========================================================================
  // 1. Locked Day 5 State — Pure Zero-Mutation ViewModel + Day 12 Guard
  // =========================================================================
  {
    const s = makeTestColony(500201, 5);
    const beforeVm = JSON.stringify(s);
    const vm = buildWave50OffworldViewModel(s);
    const afterVm = JSON.stringify(s);

    check(
      beforeVm === afterVm,
      'buildWave50OffworldViewModel performs ZERO mutations on Day 5 colony'
    );
    check(vm.isLiveState === false, 'Fresh Day 5 colony reports isLiveState=false');
    check(vm.day === 5 && vm.minFoundDay === 12, 'Day 5 reports exact current day and Day 12 threshold');
    check(
      vm.unlocked === false && vm.daysUntilUnlock === 7,
      'Day 5 reports unlocked=false and daysUntilUnlock=7'
    );
    check(
      Boolean(vm.lockedNotice?.includes('Day 12')) && Boolean(vm.lockedNotice?.includes('7 days')),
      'Day 5 lockedNotice explains Day 12 unlock countdown clearly'
    );
    check(
      vm.activeColonyCount === 0 && vm.maxColonyCount === 3 && vm.daughterColonies.length === 0,
      'Day 5 starts with 0/3 active Daughter Colonies'
    );
    check(vm.canFoundAny === false, 'Day 5 reports canFoundAny=false');
    check(
      vm.foundingOptions.length === DAUGHTER_COLONY_SPECIALIZATIONS.length,
      'View-model exposes all 3 Daughter Colony specializations'
    );
    for (const opt of vm.foundingOptions) {
      check(opt.canFound === false, `Day 5 disables ${opt.specialization} chartering`);
      check(
        Boolean(opt.disabledReason?.includes('Unlocks Day 12')),
        `Day 5 ${opt.specialization} carries Day 12 unlock disabled reason`
      );
      check(
        !FORBIDDEN_RAW_SNAKE_IDS.test(opt.name) && !FORBIDDEN_RAW_SNAKE_IDS.test(opt.summary),
        `Specialization ${opt.specialization} displays clean English name and summary`
      );
    }

    check(vm.exoplanets.length === EXOPLANET_IDS.length, 'View-model exposes all 4 Exoplanets');
    check(
      vm.anyExoplanetReady === false && vm.readyExoplanetCount === 0,
      'Day 5 has 0 launch-ready Exoplanets'
    );
    check(
      vm.vessel.vesselMode === 'none' &&
        vm.vessel.anyVesselReady === false &&
        vm.vessel.modularStarshipReady === false &&
        vm.vessel.xenoDriveGravshipReady === false,
      'Day 5 reports vesselMode=none with neither Starship nor Gravship ready'
    );

    const expectedNames: Record<(typeof EXOPLANET_IDS)[number], string> = {
      verdant_gaia: 'Verdant Gaia-IV',
      crystalline_forge: 'Crystalline Forge-IX',
      archon_relic_world: 'Archon Prime',
      crimson_frontier: 'Crimson Frontier',
    };
    for (const exoId of EXOPLANET_IDS) {
      const card = vm.exoplanets.find((e) => e.id === exoId)!;
      check(card.name === expectedNames[exoId], `Exoplanet ${exoId} exposes display name ${expectedNames[exoId]}`);
      check(card.legacyPrestige === EXOPLANET_CATALOG[exoId].legacyPrestige, `${card.name} matches catalog prestige`);
      check(
        card.launchCost.chemfuel === EXOPLANET_CATALOG[exoId].launchCost.chemfuel &&
          card.launchCost.meal === EXOPLANET_CATALOG[exoId].launchCost.meal,
        `${card.name} displays exact Chemfuel and Meals launch cost`
      );
      check(card.modifierChips.length >= 1, `${card.name} provides readable world modifier chips`);
      check(card.ready === false && Boolean(card.disabledReason), `${card.name} is blocked on Day 5 with disabled reason`);
    }

    const archonDay5 = vm.exoplanets.find((e) => e.id === 'archon_relic_world')!;
    check(
      archonDay5.requiresAlienTech === true &&
        archonDay5.alienTechGateMet === false &&
        Boolean(archonDay5.alienTechGateLabel?.includes('Alien Tech')),
      'Archon Prime shows Alien Tech gate badge cleanly on Day 5'
    );

    // Reject founding before Day 12 with 0 deduction & 0 mutation
    const beforeFound = JSON.stringify(s);
    const earlyFound = executeWave50FoundDaughterColony(s, 'mining_outpost');
    const afterFound = JSON.stringify(s);
    check(earlyFound.ok === false && earlyFound.colony === null, 'Day 5 founding is rejected');
    check(
      earlyFound.persistedBytes === 0 && Object.keys(earlyFound.costPaid).length === 0,
      'Day 5 rejected founding deducts 0 supplies and writes 0 bytes'
    );
    check(beforeFound === afterFound, 'Day 5 rejected founding performs ZERO state mutation');
  }

  // =========================================================================
  // 2. Day 14 Ready-to-Expand, Youth Exclusion, Shortfall Guards, All 3 Specs & Max-3 Cap
  // =========================================================================
  {
    const s = makeTestColony(500210, 14);
    const beforeVm = JSON.stringify(s);
    const vm = buildWave50OffworldViewModel(s);
    check(JSON.stringify(s) === beforeVm, 'Day 14 buildWave50OffworldViewModel performs ZERO mutations');
    check(
      vm.unlocked === true && vm.daysUntilUnlock === 0 && vm.lockedNotice === null,
      'Day 14 unlocks Daughter Colonies with null lockedNotice'
    );
    check(
      vm.canFoundAny === true && vm.availableFounderCount === 5,
      'Day 14 reports canFoundAny=true and 5 adult founders ready'
    );

    for (const opt of vm.foundingOptions) {
      check(opt.canFound === true && opt.disabledReason === null, `Day 14 enables ${opt.name}`);
      check(
        opt.costItems.length >= 4 && opt.tributeScheduleLabel.includes(`Every ${opt.tributeIntervalDays}d`),
        `${opt.name} exposes full resource cost breakdown and tribute schedule`
      );
    }

    // Youth-only colony cannot charter a Daughter Colony
    const youthOnly = makeTestColony(500212, 14);
    for (const p of youthOnly.pawns) {
      p.isYouth = true;
      p.age = 12;
    }
    const youthVm = buildWave50OffworldViewModel(youthOnly);
    check(
      youthVm.availableFounderCount === 0 &&
        youthVm.canFoundAny === false &&
        youthVm.foundingOptions.every((o) => o.disabledReason === 'Need 1 available adult founder'),
      'Youth-only colony excludes children from founders and disables chartering'
    );
    const youthBefore = JSON.stringify(youthOnly);
    const youthRes = executeWave50FoundDaughterColony(youthOnly, 'mining_outpost');
    check(
      youthRes.ok === false && JSON.stringify(youthOnly) === youthBefore,
      'Youth-only founding strictly rejected with 0 deduction and 0 mutation'
    );

    // Shortfall guard when broke -> 0 deduction
    const broke = makeTestColony(500211, 14);
    broke.resources.wood = 20;
    broke.resources.steel = 10;
    broke.resources.meal = 2;
    broke.resources.silver = 15;
    const brokeVm = buildWave50OffworldViewModel(broke);
    check(
      brokeVm.canFoundAny === false &&
        brokeVm.foundingOptions.every(
          (o) => !o.canFound && Boolean(o.disabledReason?.startsWith('Need '))
        ),
      'Broke Day 14 colony disables all 3 charters with exact resource shortfall reason'
    );
    const beforeBroke = JSON.stringify(broke);
    const brokeRes = executeWave50FoundDaughterColony(broke, 'mining_outpost');
    check(
      brokeRes.ok === false &&
        Object.keys(brokeRes.costPaid).length === 0 &&
        JSON.stringify(broke) === beforeBroke,
      'executeWave50FoundDaughterColony rejects shortfall with 0 deduction and 0 state mutation'
    );

    // Charter all 3 specializations with exact deductions & compact < 1.4 KB persistence
    for (let idx = 0; idx < DAUGHTER_COLONY_SPECIALIZATIONS.length; idx += 1) {
      const specId = DAUGHTER_COLONY_SPECIALIZATIONS[idx];
      const cost = DAUGHTER_COLONY_CATALOG[specId].foundingCost;
      const woodBefore = s.resources.wood;
      const steelBefore = s.resources.steel;
      const mealBefore = s.resources.meal;
      const silverBefore = s.resources.silver;

      const res = executeWave50FoundDaughterColony(s, specId);
      check(
        res.ok === true && res.colony !== null && res.colony.specialization === specId,
        `executeWave50FoundDaughterColony(${specId}) charters active Daughter Colony #${idx + 1}`
      );
      check(
        s.resources.wood === woodBefore - (cost.wood ?? 0) &&
          s.resources.steel === steelBefore - (cost.steel ?? 0) &&
          s.resources.meal === mealBefore - (cost.meal ?? 0) &&
          s.resources.silver === silverBefore - (cost.silver ?? 0),
        `${specId} founding deducts exact Wood, Steel, Meals, and Silver`
      );
      const savedBytes = utf8Bytes(s.livingExpansion?.offworld);
      check(
        res.persistedBytes > 0 && res.persistedBytes < 1400 && savedBytes < 1400,
        `Persisted livingExpansion.offworld stays strictly < 1.4 KB after charter #${idx + 1} (${savedBytes} B)`
      );
    }

    // Verify ViewModel reflects all 3 live Daughter Colonies cleanly
    const after3Before = JSON.stringify(s);
    const vm3 = buildWave50OffworldViewModel(s);
    check(JSON.stringify(s) === after3Before, '3-colony buildWave50OffworldViewModel performs ZERO mutation');
    check(
      vm3.isLiveState === true && vm3.activeColonyCount === 3 && vm3.daughterColonies.length === 3,
      'View-model reports isLiveState=true and 3/3 active Daughter Colonies'
    );
    check(
      vm3.canFoundAny === false &&
        vm3.foundingOptions.every((o) => o.disabledReason?.includes('Max 3')),
      'Max-3 cap locks 4th charter with clear Max 3 active outposts message'
    );

    // Reject 4th colony with 0 deduction
    const before4th = JSON.stringify(s.resources);
    const res4th = executeWave50FoundDaughterColony(s, 'mining_outpost');
    check(
      res4th.ok === false && JSON.stringify(s.resources) === before4th,
      '4th Daughter Colony founding strictly rejected with 0 deduction'
    );
  }

  // =========================================================================
  // 3. Tier 1 -> 2 -> 3 Upgrades, Frontier Raid Alert, Damaged Repair & Relief
  // =========================================================================
  {
    const s = makeTestColony(500220, 16);
    const fRes = executeWave50FoundDaughterColony(s, 'mining_outpost');
    check(fRes.ok && Boolean(fRes.colony), 'Chartered mining outpost for upgrade & raid flow');
    const colId = fRes.colony!.id;

    // Non-existent colonyId rejection -> 0 deduction
    const beforeMissingId = JSON.stringify(s.resources);
    const missingUpg = executeWave50UpgradeDaughterColony(s, 'dc-999');
    const missingReinf = executeWave50ReinforceDaughterColony(s, 'dc-999');
    check(
      missingUpg.ok === false &&
        missingReinf.ok === false &&
        JSON.stringify(s.resources) === beforeMissingId,
      'Unknown colonyId rejected on upgrade and reinforce with 0 deduction'
    );

    // Upgrade shortfall guard -> 0 deduction
    const savedWood = s.resources.wood;
    const savedSteel = s.resources.steel;
    const savedMeal = s.resources.meal;
    const savedSilver = s.resources.silver;
    s.resources.silver = 10;
    const shortUpgradeVm = buildWave50OffworldViewModel(s);
    check(
      shortUpgradeVm.daughterColonies[0].upgrade.canUpgrade === false &&
        Boolean(shortUpgradeVm.daughterColonies[0].upgrade.disabledReason?.includes('Silver')),
      'Upgrade button disables with Silver shortfall reason when broke'
    );
    const shortUpgradeRes = executeWave50UpgradeDaughterColony(s, colId);
    check(
      shortUpgradeRes.ok === false && s.resources.silver === 10 && s.resources.steel === savedSteel,
      'executeWave50UpgradeDaughterColony rejects shortfall with 0 deduction'
    );

    // Restore funds & upgrade Tier 1 -> Tier 2 -> Tier 3
    s.resources.wood = savedWood + 400;
    s.resources.steel = savedSteel + 400;
    s.resources.meal = savedMeal + 120;
    s.resources.silver = savedSilver + 900;
    s.resources.component = 20;

    const t2Cost = DAUGHTER_COLONY_CATALOG.mining_outpost.upgradeCosts[2];
    const preT2Steel = s.resources.steel;
    const preT2Silver = s.resources.silver;
    const t2Res = executeWave50UpgradeDaughterColony(s, colId);
    check(
      t2Res.ok === true && t2Res.previousTier === 1 && t2Res.newTier === 2,
      'executeWave50UpgradeDaughterColony advances Tier 1 -> Tier 2'
    );
    check(
      s.resources.steel === preT2Steel - (t2Cost.steel ?? 0) &&
        s.resources.silver === preT2Silver - (t2Cost.silver ?? 0) &&
        t2Res.persistedBytes < 1400,
      'Tier 2 upgrade deducts exact supplies and persists < 1.4 KB'
    );

    const t3Cost = DAUGHTER_COLONY_CATALOG.mining_outpost.upgradeCosts[3];
    const preT3Comp = s.resources.component ?? 0;
    const t3Res = executeWave50UpgradeDaughterColony(s, colId);
    check(
      t3Res.ok === true && t3Res.previousTier === 2 && t3Res.newTier === 3,
      'executeWave50UpgradeDaughterColony advances Tier 2 -> Tier 3'
    );
    check(
      (s.resources.component ?? 0) === preT3Comp - (t3Cost.component ?? 0) &&
        t3Res.persistedBytes < 1400,
      'Tier 3 upgrade deducts exact Components and persists < 1.4 KB'
    );

    const maxTierVm = buildWave50OffworldViewModel(s);
    check(
      maxTierVm.daughterColonies[0].tier === 3 &&
        maxTierVm.daughterColonies[0].upgrade.isMaxTier === true &&
        maxTierVm.daughterColonies[0].upgrade.canUpgrade === false,
      'Tier 3 colony reports isMaxTier=true and disables further upgrades'
    );
    const overMaxRes = executeWave50UpgradeDaughterColony(s, colId);
    check(overMaxRes.ok === false, 'Upgrading past Tier 3 strictly rejected');

    // Active Frontier Raid state + legacy wave50Offworld fallback mirror deduplication
    const raidedColonyState = makeTestColony(500225, 20);
    const off: OffworldMigrationState = createOffworldMigrationState(500225, 16);
    const fDirect = foundDaughterColony(off, {
      day: 16,
      specialization: 'agrarian_breadbasket',
      founders: [{ id: raidedColonyState.pawns[0].id, name: raidedColonyState.pawns[0].name, isAdult: true }],
      supplies: { wood: 500, steel: 500, stone: 200, raw_food: 100, meal: 100, silver: 1000 },
    });
    check(fDirect.ok && Boolean(fDirect.colony), 'Seeded agrarian Daughter Colony for frontier raid test');
    const raidedId = fDirect.colony!.id;
    stepOffworldMigrationDaily(off, { day: 20, forceRaidColonyId: raidedId });
    raidedColonyState.wave50Offworld = {
      v: 1,
      d: 20,
      p: JSON.parse(serializeOffworldMigration(off)),
    };

    const beforeRaidVm = JSON.stringify(raidedColonyState);
    const raidVm = buildWave50OffworldViewModel(raidedColonyState);
    check(JSON.stringify(raidedColonyState) === beforeRaidVm, 'Raided ViewModel performs ZERO mutations');
    check(
      raidVm.isLiveState === true && raidVm.activeRaidCount === 1,
      'Raided ViewModel reads wave50Offworld fallback mirror and flags activeRaidCount=1'
    );
    check(
      raidVm.daughterColonies[0].raidAlert.active === true &&
        raidVm.daughterColonies[0].tributeCountdownLabel === 'Paused (Under Raid)',
      'Raided Daughter Colony pauses tribute countdown cleanly'
    );
    check(
      raidVm.daughterColonies[0].upgrade.canUpgrade === false &&
        raidVm.daughterColonies[0].upgrade.disabledReason === 'Repel frontier raid first',
      'Raided Daughter Colony blocks upgrades with clear reason'
    );
    check(
      raidVm.daughterColonies[0].reinforce.isUrgentRaidRelief === true &&
        raidVm.daughterColonies[0].reinforce.actionLabel === 'Dispatch Frontier Raid Relief',
      'Raided Daughter Colony displays urgent Dispatch Frontier Raid Relief button'
    );

    // Reject upgrade during active raid with 0 deduction
    const beforeBlockedUpg = JSON.stringify(raidedColonyState.resources);
    const blockedUpg = executeWave50UpgradeDaughterColony(raidedColonyState, raidedId);
    check(
      blockedUpg.ok === false && JSON.stringify(raidedColonyState.resources) === beforeBlockedUpg,
      'Upgrading while under frontier raid strictly rejected with 0 deduction'
    );

    // Reject raid relief when broke with 0 deduction
    const savedRaidSilver = raidedColonyState.resources.silver;
    raidedColonyState.resources.silver = 5;
    const poorRelief = executeWave50ReinforceDaughterColony(raidedColonyState, raidedId);
    check(
      poorRelief.ok === false &&
        poorRelief.repelledActiveRaid === false &&
        raidedColonyState.resources.silver === 5,
      'executeWave50ReinforceDaughterColony rejects shortfall with 0 deduction'
    );

    // Funded raid relief clears raid, deducts exact cost, and deduplicates wave50Offworld into livingExpansion.offworld
    raidedColonyState.resources.silver = savedRaidSilver;
    const preReliefSteel = raidedColonyState.resources.steel;
    const preReliefMeal = raidedColonyState.resources.meal;
    const preReliefSilver = raidedColonyState.resources.silver;
    const reliefCost = off.daughterColonies[0].activeRaid!.reinforceCost;

    const reliefRes = executeWave50ReinforceDaughterColony(raidedColonyState, raidedId);
    check(
      reliefRes.ok === true && reliefRes.repelledActiveRaid === true,
      'executeWave50ReinforceDaughterColony repels active frontier raid'
    );
    check(
      raidedColonyState.resources.steel === preReliefSteel - (reliefCost.steel ?? 0) &&
        raidedColonyState.resources.meal === preReliefMeal - (reliefCost.meal ?? 0) &&
        raidedColonyState.resources.silver === preReliefSilver - (reliefCost.silver ?? 0),
      'Raid relief deducts exact Steel, Meals, and Silver'
    );
    check(
      reliefRes.persistedBytes < 1400 &&
        utf8Bytes(raidedColonyState.livingExpansion?.offworld) < 1400 &&
        raidedColonyState.wave50Offworld === undefined,
      'Raid relief persists compact < 1.4 KB livingExpansion.offworld and clears legacy mirror'
    );

    const postReliefVm = buildWave50OffworldViewModel(raidedColonyState);
    check(
      postReliefVm.activeRaidCount === 0 &&
        postReliefVm.daughterColonies[0].raidAlert.active === false &&
        postReliefVm.daughterColonies[0].status === 'active' &&
        postReliefVm.daughterColonies[0].raidsRepelled >= 1,
      'View-model clears Frontier Raid alert and updates raidsRepelled after relief'
    );

    // Proactive garrison reinforcement when calm
    const preProactiveSilver = raidedColonyState.resources.silver;
    const proRes = executeWave50ReinforceDaughterColony(raidedColonyState, raidedId);
    check(
      proRes.ok === true &&
        proRes.repelledActiveRaid === false &&
        raidedColonyState.resources.silver < preProactiveSilver &&
        proRes.persistedBytes < 1400,
      'Proactive garrison reinforcement succeeds when calm with real supply debit'
    );

    // Damaged outpost state -> blocks upgrade until repaired, then paid repair restores active status
    const damagedState = makeTestColony(500229, 22);
    const dmgOff = createOffworldMigrationState(500229, 18);
    const dmgFound = foundDaughterColony(dmgOff, {
      day: 18,
      specialization: 'xeno_research_citadel',
      founders: [{ id: damagedState.pawns[0].id, name: damagedState.pawns[0].name, isAdult: true }],
      supplies: { wood: 500, steel: 500, stone: 200, raw_food: 100, meal: 100, silver: 1000 },
    });
    dmgFound.colony!.integrity = 25;
    dmgFound.colony!.status = 'damaged';
    damagedState.livingExpansion = { offworld: dmgOff };

    const dmgVm = buildWave50OffworldViewModel(damagedState);
    check(
      dmgVm.daughterColonies[0].status === 'damaged' &&
        dmgVm.daughterColonies[0].upgrade.canUpgrade === false &&
        dmgVm.daughterColonies[0].upgrade.disabledReason === 'Repair outpost before upgrading' &&
        dmgVm.daughterColonies[0].reinforce.actionLabel === 'Repair & Reinforce Outpost',
      'Damaged Daughter Colony blocks upgrades and surfaces Repair & Reinforce Outpost action'
    );
    const repairRes = executeWave50ReinforceDaughterColony(damagedState, dmgFound.colony!.id);
    check(
      repairRes.ok === true &&
        repairRes.colony?.status === 'active' &&
        repairRes.newIntegrity >= 50,
      'Paid reinforcement repairs damaged Daughter Colony back to active status'
    );
  }

  // =========================================================================
  // 4. Exoplanet Ascension — Modular Starship vs Xeno-Drive Gravship, Archon Gate,
  //    Fuel Shortfall Guard, Carryover Manifest & Multi-World Legacy Chain
  // =========================================================================
  {
    const s = makeTestColony(500240, 32);
    s.research.unlocked.starship = true;
    buildConnectedModularStarshipOnMap(s, 5);
    attachKnowledgeBooks(s, [
      { id: 'b1', doctrineId: 'frontier_medicine', title: 'Field Surgery Atlas' },
      { id: 'b2', doctrineId: 'alloy_smelting', title: 'High-Furnace Metallurgy' },
    ]);

    // Charter 1 Daughter Colony first so it becomes an Allied Star-Federation Partner on launch
    const charterBeforeLaunch = executeWave50FoundDaughterColony(s, 'xeno_research_citadel');
    check(charterBeforeLaunch.ok, 'Chartered Xeno-Research Outpost prior to starship ascent');

    // A: Modular Starship ready, NO Alien Tech -> 3 exoplanets ready, Archon Prime strictly gated!
    const beforeStarshipVm = JSON.stringify(s);
    const starshipVm = buildWave50OffworldViewModel(s);
    check(JSON.stringify(s) === beforeStarshipVm, 'Starship ViewModel performs ZERO mutation');
    check(
      starshipVm.vessel.modularStarshipReady === true &&
        starshipVm.vessel.xenoDriveGravshipReady === false &&
        starshipVm.vessel.vesselMode === 'modular_starship',
      'Complete Modular Starship reports vesselMode=modular_starship'
    );
    check(
      starshipVm.readyExoplanetCount === 3 && starshipVm.anyExoplanetReady === true,
      'Modular Starship without Alien Tech enables 3 non-Alien exoplanets'
    );
    const archonLocked = starshipVm.exoplanets.find((e) => e.id === 'archon_relic_world')!;
    check(
      archonLocked.requiresAlienTech === true &&
        archonLocked.alienTechGateMet === false &&
        archonLocked.ready === false &&
        Boolean(archonLocked.disabledReason?.includes('Alien Tech')),
      'Archon Prime strictly stays locked without Xeno-Drive Gravship or decoded Alien Tech'
    );
    check(
      starshipVm.carryoverManifest.foundersCount === 5 &&
        starshipVm.carryoverManifest.booksCount === 2 &&
        starshipVm.carryoverManifest.androidsCount === 0 &&
        starshipVm.carryoverManifest.blueprintsCount === 0,
      'Carryover Manifest reports Dynasty Founders and Knowledge Books from norlandCourt'
    );

    // Fallback resources.books support when norlandCourt is absent
    const fallbackBookColony = makeTestColony(500241, 20);
    (fallbackBookColony.resources as unknown as Record<string, number>).books = 4;
    const fbBookVm = buildWave50OffworldViewModel(fallbackBookColony);
    check(
      fbBookVm.carryoverManifest.booksCount === 4 && fbBookVm.carryoverManifest.bookTitles.length === 4,
      'Carryover Manifest falls back cleanly to colony resources.books stockpile'
    );

    // Reject Archon Prime launch without Alien Tech -> 0 Chemfuel/Meals deducted
    const preArchonChemfuel = s.resources.chemfuel ?? 0;
    const preArchonMeal = s.resources.meal;
    const archonReject = executeWave50LaunchPlanetMigration(s, 'archon_relic_world');
    check(
      archonReject.ok === false &&
        archonReject.costPaid.chemfuel === 0 &&
        archonReject.costPaid.meal === 0,
      'Archon Prime launch rejected without Alien Tech with 0 costPaid'
    );
    check(
      (s.resources.chemfuel ?? 0) === preArchonChemfuel && s.resources.meal === preArchonMeal,
      'Archon Prime rejection deducts 0 Chemfuel and 0 Meals from colony resources'
    );

    // B: Chemfuel shortfall guard -> 0 deduction
    s.resources.chemfuel = 25;
    const fuelShortVm = buildWave50OffworldViewModel(s);
    check(
      fuelShortVm.anyExoplanetReady === false &&
        fuelShortVm.exoplanets.every((e) => !e.fuelReady && !e.ready),
      'Chemfuel shortfall disables all 4 Exoplanet launches cleanly'
    );
    const fuelReject = executeWave50LaunchPlanetMigration(s, 'verdant_gaia');
    check(
      fuelReject.ok === false &&
        (s.resources.chemfuel ?? 0) === 25 &&
        s.resources.meal === preArchonMeal,
      'executeWave50LaunchPlanetMigration rejects fuel shortfall with 0 Chemfuel/Meals deducted'
    );

    // C: Funded Modular Starship Launch to Verdant Gaia-IV (World #1 -> #2)
    s.resources.chemfuel = 450;
    s.resources.meal = 180;
    const gaiaCost = EXOPLANET_CATALOG.verdant_gaia.launchCost;
    const gaiaRes = executeWave50LaunchPlanetMigration(s, 'verdant_gaia');
    check(
      gaiaRes.ok === true && gaiaRes.worldNumberAfter === 2 && gaiaRes.worldsAscendedAfter === 1,
      'Modular Starship launch to Verdant Gaia-IV advances World #1 -> #2'
    );
    check(
      (s.resources.chemfuel ?? 0) === 450 - gaiaCost.chemfuel &&
        s.resources.meal === 180 - gaiaCost.meal,
      'Verdant Gaia-IV launch deducts exact 160 Chemfuel and 45 Meals'
    );
    check(
      gaiaRes.totalLegacyPrestigeAfter === EXOPLANET_CATALOG.verdant_gaia.legacyPrestige &&
        gaiaRes.seedManifest !== null &&
        gaiaRes.seedManifest.exoplanetId === 'verdant_gaia' &&
        gaiaRes.seedManifest.knowledgeBooks.length === 2 &&
        gaiaRes.seedManifest.alliedStarFederationPartners === 1,
      'Verdant Gaia-IV launch awards prestige, carries Knowledge Books, and converts outpost to Allied Partner'
    );
    check(
      gaiaRes.persistedBytes < 1400 && utf8Bytes(s.livingExpansion?.offworld) < 1400,
      'World #2 persistence stays strictly < 1.4 KB'
    );

    // D: Xeno-Drive Gravship + Decoded Blueprints + Ascended Xeno-Androids -> unlocks Archon Prime!
    const gravState = makeTestColony(500250, 48);
    gravState.resources.chemfuel = 900;
    gravState.resources.meal = 300;
    gravState.livingExpansion = {
      offworld: s.livingExpansion?.offworld,
    };
    attachAlienAscension(gravState, {
      gravships: 1,
      blueprints: ['xeno_drive_gravship', 'phase_lance_rifle', 'zero_point_generator'],
      androids: [{ id: gravState.pawns[0].id, name: gravState.pawns[0].name }],
    });
    attachKnowledgeBooks(gravState, [
      { id: 'b3', doctrineId: 'xeno_theory', title: 'Monolith Harmonics' },
    ]);

    const gravVm = buildWave50OffworldViewModel(gravState);
    check(
      gravVm.vessel.modularStarshipReady === false &&
        gravVm.vessel.xenoDriveGravshipReady === true &&
        gravVm.vessel.vesselMode === 'xeno_drive_gravship' &&
        gravVm.readyExoplanetCount === 4,
      'Xeno-Drive Gravship alone unlocks all 4 Exoplanets including Archon Prime'
    );
    check(
      gravVm.carryoverManifest.androidsCount === 1 &&
        gravVm.carryoverManifest.blueprintsCount === 3 &&
        gravVm.carryoverManifest.booksCount === 1 &&
        gravVm.carryoverManifest.foundersCount === 4,
      'Gravship Carryover Manifest separates 1 Ascended Xeno-Android from 4 organic Founders and lists 3 Alien Blueprints'
    );
    check(
      gravVm.legacy.worldNumber === 2 && gravVm.legacy.worldsAscended === 1,
      'View-model carries World #2 legacy counter cleanly'
    );

    const archonReady = gravVm.exoplanets.find((e) => e.id === 'archon_relic_world')!;
    check(
      archonReady.alienTechGateMet === true &&
        archonReady.ready === true &&
        archonReady.alienTechGateLabel === 'Alien Tech Gate Verified',
      'Archon Prime reports Alien Tech Gate Verified and ready=true with Xeno-Drive Gravship'
    );

    const archonCost = EXOPLANET_CATALOG.archon_relic_world.launchCost;
    const archonLaunch = executeWave50LaunchPlanetMigration(gravState, 'archon_relic_world');
    check(
      archonLaunch.ok === true &&
        archonLaunch.worldNumberAfter === 3 &&
        archonLaunch.worldsAscendedAfter === 2,
      '1-tap Archon Prime launch via Xeno-Drive Gravship advances World #2 -> #3'
    );
    check(
      (gravState.resources.chemfuel ?? 0) === 900 - archonCost.chemfuel &&
        gravState.resources.meal === 300 - archonCost.meal,
      'Archon Prime launch deducts exact 260 Chemfuel and 60 Meals'
    );
    check(
      archonLaunch.totalLegacyPrestigeAfter ===
        EXOPLANET_CATALOG.verdant_gaia.legacyPrestige +
          EXOPLANET_CATALOG.archon_relic_world.legacyPrestige &&
        archonLaunch.seedManifest?.xenoAndroids.length === 1 &&
        archonLaunch.seedManifest?.decodedAlienBlueprints.length === 3,
      'Archon Prime launch carries Xeno-Androids & Decoded Alien Blueprints into World #3 manifest'
    );
    check(
      archonLaunch.persistedBytes < 1400 && utf8Bytes(gravState.livingExpansion?.offworld) < 1400,
      'World #3 persistence stays strictly < 1.4 KB'
    );

    // E: Dual Fleet + 3rd ascension (Crimson Frontier, World #3 -> #4) under max stress < 1.4 KB
    buildConnectedModularStarshipOnMap(gravState, 5);
    const dualVm = buildWave50OffworldViewModel(gravState);
    check(
      dualVm.vessel.modularStarshipReady === true &&
        dualVm.vessel.xenoDriveGravshipReady === true &&
        dualVm.vessel.vesselMode === 'dual_fleet' &&
        dualVm.vessel.vesselLabel === 'Starship & Gravship Fleet',
      'Dual Fleet readiness recognized when both Starship and Gravship are operational'
    );
    check(dualVm.legacy.recentWorlds.length === 2, 'Legacy Archive exposes 2 previous world ascensions');

    const crimsonCost = EXOPLANET_CATALOG.crimson_frontier.launchCost;
    const preCrimsonFuel = gravState.resources.chemfuel ?? 0;
    const preCrimsonMeal = gravState.resources.meal;
    const crimsonLaunch = executeWave50LaunchPlanetMigration(gravState, 'crimson_frontier');
    check(
      crimsonLaunch.ok === true &&
        crimsonLaunch.worldNumberAfter === 4 &&
        crimsonLaunch.worldsAscendedAfter === 3 &&
        (gravState.resources.chemfuel ?? 0) === preCrimsonFuel - crimsonCost.chemfuel &&
        gravState.resources.meal === preCrimsonMeal - crimsonCost.meal,
      'Crimson Frontier launch advances to World #4 with exact 300 Chemfuel and 75 Meals deducted'
    );
    check(
      crimsonLaunch.persistedBytes < 1400 && utf8Bytes(gravState.livingExpansion?.offworld) < 1400,
      `4-world multi-generation legacy archive stays strictly < 1.4 KB (${crimsonLaunch.persistedBytes} B)`
    );
  }

  // =========================================================================
  // 5. SSR Render via react-dom/server.browser (0 Mutation, 100% English, 0 snake_case)
  // =========================================================================
  {
    // 5A: Locked Day 5 SSR
    const lockedState = makeTestColony(500260, 5);
    const beforeLocked = JSON.stringify(lockedState);
    const lockedHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: lockedState,
        onClose: () => {},
        onMutate: () => {},
        onPlans: () => {},
        onMigrateEcho: () => {},
      })
    );
    const lockedText = stripTags(lockedHtml);
    check(JSON.stringify(lockedState) === beforeLocked, 'Day 5 SSR render performs ZERO state mutation');
    check(
      lockedHtml.includes('data-testid="wave50-offworld-colonies-panel"') &&
        lockedHtml.includes('data-testid="wave50-daughter-locked-notice"'),
      'Day 5 SSR renders wave50-offworld-colonies-panel and locked notice testids'
    );
    check(
      lockedText.includes('Frontier Daughter Colonies unlock on Day 12'),
      'Day 5 SSR visible copy displays Day 12 unlock notice'
    );
    check(
      !lockedText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(lockedText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(lockedText),
      'Day 5 SSR has 0 NaN, 100% English copy, and 0 raw snake_case leaks'
    );

    // 5B: Rich Endgame SSR (Active Raided Daughter Colony + Xeno-Drive Gravship + Legacy Archive)
    const rich = makeTestColony(500270, 44);
    buildConnectedModularStarshipOnMap(rich, 5);
    attachAlienAscension(rich, {
      gravships: 1,
      blueprints: ['xeno_drive_gravship', 'phase_lance_rifle', 'bio_alloy_wall'],
      androids: [{ id: rich.pawns[0].id, name: rich.pawns[0].name }],
    });
    attachKnowledgeBooks(rich, [
      { id: 'b9', doctrineId: 'orbital_navigation', title: 'Starborn Astrogation' },
    ]);

    const asc = executeWave50LaunchPlanetMigration(rich, 'crystalline_forge');
    check(asc.ok, 'Seeded World #2 legacy archive for rich SSR test');

    const offRaw = createOffworldMigrationState(500270, 44);
    offRaw.worldNumber = 2;
    offRaw.currentPlanetName = 'Crystalline Forge-IX';
    offRaw.currentExoplanetId = 'crystalline_forge';
    offRaw.totalMigrationsCompleted = 1;
    offRaw.totalLegacyPrestige = 165;
    offRaw.chartedExoplanets = ['crystalline_forge'];
    offRaw.legacyArchive = [asc.legacyRecord!];
    const seededCol = foundDaughterColony(offRaw, {
      day: 40,
      specialization: 'mining_outpost',
      founders: [{ id: rich.pawns[1].id, name: rich.pawns[1].name, isAdult: true }],
      supplies: { wood: 500, steel: 500, stone: 200, raw_food: 100, meal: 100, silver: 1000 },
    });
    stepOffworldMigrationDaily(offRaw, { day: 44, forceRaidColonyId: seededCol.colony!.id });
    rich.livingExpansion!.offworld = {
      v: 1,
      d: 44,
      p: JSON.parse(serializeOffworldMigration(offRaw)),
    };

    const beforeRich = JSON.stringify(rich);
    const richHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: rich,
        onClose: () => {},
        onMutate: () => {},
        onPlans: () => {},
        onMigrateEcho: () => {},
      })
    );
    const richText = stripTags(richHtml);

    check(
      JSON.stringify(rich) === beforeRich,
      'Endgame SSR render of WorldModal with Wave 50 panel performs ZERO mutations on GameState'
    );
    check(
      richHtml.includes('data-testid="wave50-offworld-colonies-panel"') &&
        richHtml.includes('data-testid="wave50-daughter-count-badge"') &&
        richHtml.includes('data-testid="wave50-legacy-world-badge"') &&
        richHtml.includes('data-testid="wave50-frontier-raid-badge"'),
      'Endgame SSR renders header badges including urgent Frontier Raid badge'
    );
    check(
      richHtml.includes('data-testid="wave50-active-colonies-roster"') &&
        richHtml.includes(`data-testid="wave50-colony-raid-alert-${seededCol.colony!.id}"`) &&
        richHtml.includes(`data-testid="wave50-upgrade-colony-${seededCol.colony!.id}"`) &&
        richHtml.includes(`data-testid="wave50-reinforce-colony-${seededCol.colony!.id}"`),
      'Endgame SSR renders active Daughter Colony roster with raid alert, upgrade, and relief buttons'
    );
    check(
      richHtml.includes('data-testid="wave50-founding-deck"') &&
        richHtml.includes('data-testid="wave50-found-mining_outpost"') &&
        richHtml.includes('data-testid="wave50-found-agrarian_breadbasket"') &&
        richHtml.includes('data-testid="wave50-found-xeno_research_citadel"'),
      'Endgame SSR renders all 3 Daughter Colony founding charter buttons'
    );
    check(
      richHtml.includes('data-testid="wave50-exoplanet-migration-section"') &&
        richHtml.includes('data-testid="wave50-vessel-readiness-badge"') &&
        richHtml.includes('data-testid="wave50-carryover-manifest"') &&
        richHtml.includes('data-testid="wave50-alien-gate-archon_relic_world"') &&
        richHtml.includes('data-testid="wave50-launch-exoplanet-verdant_gaia"') &&
        richHtml.includes('data-testid="wave50-launch-exoplanet-crystalline_forge"') &&
        richHtml.includes('data-testid="wave50-launch-exoplanet-archon_relic_world"') &&
        richHtml.includes('data-testid="wave50-launch-exoplanet-crimson_frontier"') &&
        richHtml.includes('data-testid="wave50-legacy-archive"'),
      'Endgame SSR renders Exoplanet Migration Deck, Carryover Manifest, Alien Tech Gate, 4 Launch buttons & Legacy Archive'
    );
    check(
      richText.includes('Deep-Vein Mining Outpost') &&
        richText.includes('River-Valley Breadbasket') &&
        richText.includes('Xeno-Research Outpost') &&
        richText.includes('Dispatch Frontier Raid Relief'),
      'Endgame SSR visible text includes all 3 Daughter Colony names and urgent Frontier Raid Relief button'
    );
    check(
      richText.includes('Verdant Gaia-IV') &&
        richText.includes('Crystalline Forge-IX') &&
        richText.includes('Archon Prime') &&
        richText.includes('Crimson Frontier') &&
        richText.includes('Alien Tech Gate Verified'),
      'Endgame SSR visible text includes all 4 Exoplanets and Alien Tech Gate Verified badge'
    );
    check(
      richText.includes('Dynasty Founders:') &&
        richText.includes('Xeno-Androids:') &&
        richText.includes('Knowledge Books:') &&
        richText.includes('Decoded Alien Blueprints:') &&
        richText.includes('Interstellar Legacy Archive'),
      'Endgame SSR visible text includes complete Carryover Manifest and Interstellar Legacy Archive'
    );
    check(!richText.includes('NaN'), 'Endgame SSR rendered Wave 50 UI has 0 NaN');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(richText),
      'Endgame SSR rendered Wave 50 UI is 100% English'
    );
    check(
      !FORBIDDEN_RAW_SNAKE_IDS.test(richText),
      'Endgame SSR rendered Wave 50 UI has ZERO raw snake_case IDs'
    );
  }

  // =========================================================================
  // 6. Static Source Audit (Mobile 390x844 / 844x390, >=44px Tap Targets,
  //    disabled:text-slate-400, Direct Pure Imports, 0 liveRuntimeBridge, 0 Math.random)
  // =========================================================================
  {
    const worldModalPath = path.resolve(process.cwd(), 'src/components/WorldModal.tsx');
    const worldSrc = fs.readFileSync(worldModalPath, 'utf8');

    check(
      worldSrc.includes("from '../game/systems/offworldMigration'"),
      'WorldModal.tsx imports pure helpers directly from ../game/systems/offworldMigration'
    );
    check(
      worldSrc.includes("from '../game/systems/alienTechAscension'"),
      'WorldModal.tsx imports pure helpers directly from ../game/systems/alienTechAscension'
    );
    check(
      worldSrc.includes("from '../game/engine'"),
      'WorldModal.tsx imports pure helpers directly from ../game/engine'
    );
    check(
      !worldSrc.includes('liveRuntimeBridge'),
      'WorldModal.tsx has ZERO liveRuntimeBridge imports or references'
    );

    const panelStart = worldSrc.indexOf('data-testid="wave50-offworld-colonies-panel"');
    const panelEnd = worldSrc.indexOf('TAB 1: SECTOR MAP', panelStart);
    check(
      panelStart > 0 && panelEnd > panelStart,
      'Located data-testid="wave50-offworld-colonies-panel" JSX block cleanly'
    );
    const panelBlock = worldSrc.slice(panelStart, panelEnd);

    check(
      panelBlock.includes('flex-col sm:flex-row'),
      'Wave 50 panel enforces flex-col sm:flex-row responsive headers'
    );
    check(
      panelBlock.includes('min-w-0') &&
        panelBlock.includes('break-words') &&
        panelBlock.includes('grid-cols-1'),
      'Wave 50 panel enforces 390x844 & 844x390 zero-overflow responsive grid and wrapping'
    );

    const buttons = extractJsxButtonOpenTags(panelBlock);
    check(
      buttons.length >= 4,
      `Audited all interactive button templates in wave50-offworld-colonies-panel (${buttons.length})`
    );
    for (let i = 0; i < buttons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `wave50-offworld-colonies-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        buttons[i].includes('disabled:text-slate-400') &&
          buttons[i].includes('disabled:bg-slate-800/80') &&
          buttons[i].includes('disabled:border-slate-700/80'),
        `wave50-offworld-colonies-panel button #${i + 1} enforces accessible disabled:text-slate-400 contrast`
      );
    }

    const logicStart = worldSrc.indexOf('Wave 50 Track 2: Mobile Frontier Daughter Colonies');
    const logicEnd = worldSrc.indexOf('export const WorldModal', logicStart);
    const wave50Logic = worldSrc.slice(logicStart, logicEnd);
    check(
      logicStart > 0 &&
        logicEnd > logicStart &&
        !wave50Logic.includes('Math.random(') &&
        !panelBlock.includes('Math.random('),
      'Wave 50 Off-World Colonies logic and JSX contain 0 Math.random() calls'
    );

    // Ensure all existing WorldModal panels are strictly preserved
    check(
      worldSrc.includes('data-testid="wave45-maritime-port-panel"') &&
        worldSrc.includes('data-testid="wave41-siege-command-panel"') &&
        worldSrc.includes('data-testid="wave38-anomaly-odyssey-panel"') &&
        worldSrc.includes('data-testid="wave35-federation-panel"') &&
        worldSrc.includes('data-testid="black-market-nemesis-panel"'),
      'WorldModal.tsx preserves all Wave 33/35/38/41/45 panels intact'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 50 Track 2 Mobile Frontier Daughter Colonies & Off-World Exoplanet Ascension UI verified (${assertions} assertions): pure zero-mutation buildWave50OffworldViewModel across locked Day 5, Day 14 expansion, youth exclusion, raided & damaged Daughter Colonies, and Modular Starship / Xeno-Drive Gravship / Dual Fleet ascension states; all 4 atomic paid UI actions with strict shortfall/Alien Tech gate guards & < 1.4 KB livingExpansion.offworld persistence; SSR via react-dom/server.browser; mobile flex-col sm:flex-row layout, >=44px buttons, disabled:text-slate-400, 100% English, 0 raw snake_case leaks & 0 liveRuntimeBridge imports.`,
  };
}

export const runAllTests = runWave50OffworldColoniesUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave50OffworldColoniesUi.test.ts')
) {
  const res = runWave50OffworldColoniesUiTests();
  console.log(`PASS wave50OffworldColoniesUi (${res.assertions} assertions): ${res.summary}`);
}
