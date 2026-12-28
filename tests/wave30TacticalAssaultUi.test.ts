import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  LOOT_CACHE_KIND_LABELS,
  STRATEGY_LABEL_MAP,
  TACTICAL_STRATEGY_META,
  TacticalAssaultView,
  buildTacticalAssaultUiViewModel,
  type TacticalAssaultUiViewModel,
} from '../src/components/TacticalAssaultView';
import {
  ASSAULT_STRATEGIES,
  TACTICAL_MAP_HEIGHT,
  TACTICAL_MAP_WIDTH,
  commandSquadMoveOrTarget,
  createTacticalAssaultState,
  extractAssaultParty,
  prepareOffensiveRaidParty,
  setAssaultStrategy,
  stepTacticalAssaultMap,
  type AssaultStrategy,
  type ColonyStockpileLike,
  type RaidTargetArchetype,
  type StrikeForceMemberInput,
  type TacticalAssaultState,
  type TargetSettlementSpec,
} from '../src/game/systems/offensiveRaidMap';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|wilayah|peta|perang|sekutu|pasukan|jarah|benteng)\b/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:feudal_kingdom|viking_clan|outlaw_syndicate|spacer_enclave|sacred_citadel|frontal_assault|flank_breach|suppressive_cover|loot_and_extract|emergency_retreat|treasury_silver|armory_weapons|library_books|bionic_vault|prisoner_cage|supply_crates|foot_caravan|horse_cavalry|river_longship|steam_rover|transport_pod|stone_wall|wood_wall|steel_wall|chemfuel_barrel|turret_pad|breach_rubble|stone_floor|wood_floor|steel_floor|gate_ballista|mini_turret|autocannon_turret|charge_rifle|battle_axe|victory_secured|wiped_out|settlement_conquered|settlement_razed|plunder_raid|partial_extraction|mia_captured|rescued_prisoner|captured_defender|foiled_attacker|move_to|focus_target|loot_cache|breach_tile|extract_move|left_arm|right_arm|left_leg|right_leg)\b/i;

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
      fs.existsSync(path.join(dir, 'src', 'components', 'TacticalAssaultView.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function assertNoNaNDeep(value: unknown, trail = 'root'): string | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return `${trail} is non-finite (${String(value)})`;
    return null;
  }
  if (typeof value === 'string') {
    if (/\bNaN\b|\bInfinity\b/.test(value)) {
      return `${trail} contains NaN/Infinity string: ${value}`;
    }
    return null;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const err = assertNoNaNDeep(value[i], `${trail}[${i}]`);
      if (err) return err;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const err = assertNoNaNDeep(v, `${trail}.${k}`);
      if (err) return err;
    }
  }
  return null;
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

function stripHtmlTagsToVisibleText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function collectVisibleViewModelStrings(vm: TacticalAssaultUiViewModel): string[] {
  const out: string[] = [
    vm.archetypeLabel,
    vm.architectureTitle,
    vm.settlementName,
    vm.factionName,
    vm.travelModeLabel,
    vm.statusLabel,
    vm.elapsedLabel,
    vm.flankEntry.sideLabel,
    vm.activeStrategyLabel,
    vm.recommendedStrategyLabel,
    vm.recommendedReason,
    vm.extraction.buttonLabel,
    vm.extraction.statusLabel,
    vm.extraction.hint,
    ...vm.recentLog,
  ];
  for (const c of vm.cells) {
    out.push(c.terrainLabel, c.structureLabel);
  }
  for (const a of vm.attackers) {
    out.push(a.name, a.roleLabel, a.weaponLabel, a.statusLabel, ...a.injuryLabels);
  }
  for (const d of vm.defenders) {
    out.push(d.name, d.roleLabel, d.weaponLabel, d.statusLabel, ...d.injuryLabels);
  }
  for (const t of vm.turrets) {
    out.push(t.kindLabel, t.label, t.statusLabel);
  }
  for (const cache of vm.lootCaches) {
    out.push(cache.kindLabel, cache.label, cache.statusLabel, cache.contentsSummary, ...cache.previewItems);
  }
  for (const ctrl of vm.strategyControls) {
    out.push(ctrl.label, ctrl.shortDescription);
  }
  if (vm.manualOrder) {
    out.push(vm.manualOrder.kindLabel, vm.manualOrder.description);
  }
  out.push(
    ...vm.lootSummary.sack.weaponLabels,
    ...vm.lootSummary.sack.bookTitles,
    ...vm.lootSummary.sack.bionicLabels,
    ...vm.lootSummary.sack.captiveNames
  );
  return out;
}

function makeEliteStrikeRoster(): StrikeForceMemberInput[] {
  return [
    {
      id: 'raider-1',
      name: 'Kira Vance',
      hp: 120,
      maxHp: 120,
      shootingSkill: 16,
      meleeSkill: 11,
      medicalSkill: 9,
      weapon: 'charge_rifle',
      armorPct: 58,
      shieldBeltHp: 60,
      carryCapacityKg: 65,
    },
    {
      id: 'raider-2',
      name: 'Bram Holt',
      hp: 120,
      maxHp: 120,
      shootingSkill: 15,
      meleeSkill: 13,
      medicalSkill: 7,
      weapon: 'charge_rifle',
      armorPct: 55,
      shieldBeltHp: 55,
      carryCapacityKg: 65,
    },
    {
      id: 'raider-3',
      name: 'Sera Lin',
      hp: 115,
      maxHp: 115,
      shootingSkill: 15,
      meleeSkill: 10,
      medicalSkill: 14,
      weapon: 'rifle',
      armorPct: 52,
      shieldBeltHp: 50,
      carryCapacityKg: 60,
    },
    {
      id: 'raider-4',
      name: 'Doran Pike',
      hp: 125,
      maxHp: 125,
      shootingSkill: 12,
      meleeSkill: 16,
      medicalSkill: 6,
      weapon: 'battle_axe',
      armorPct: 60,
      shieldBeltHp: 65,
      carryCapacityKg: 70,
    },
    {
      id: 'raider-5',
      name: 'Mina Rook',
      hp: 118,
      maxHp: 118,
      shootingSkill: 16,
      meleeSkill: 9,
      medicalSkill: 10,
      weapon: 'charge_rifle',
      armorPct: 54,
      shieldBeltHp: 55,
      carryCapacityKg: 60,
    },
  ];
}

function makeArchetypeTargets(): Record<
  Exclude<RaidTargetArchetype, 'sacred_citadel'>,
  TargetSettlementSpec
> {
  return {
    feudal_kingdom: {
      id: 'ironcrown-castle',
      name: 'Ironcrown Castle',
      factionId: 'ironcrown_kingdom',
      factionName: 'Ironcrown Kingdom',
      archetype: 'feudal_kingdom',
      x: 11,
      y: 4,
      distanceTiles: 4,
      defenseRating: 55,
      wealthTier: 3,
      hasWaterAccess: false,
      goodwill: 25,
    },
    viking_clan: {
      id: 'skaldfjord-hold',
      name: 'Skaldfjord Stronghold',
      factionId: 'frostfjord_clans',
      factionName: 'Frostfjord Longships',
      archetype: 'viking_clan',
      x: 4,
      y: 2,
      distanceTiles: 5,
      defenseRating: 52,
      wealthTier: 3,
      hasWaterAccess: true,
      goodwill: -20,
    },
    outlaw_syndicate: {
      id: 'redrock-fort',
      name: 'Redrock Canyon Fort',
      factionId: 'redrock_cartel',
      factionName: 'Redrock Syndicate',
      archetype: 'outlaw_syndicate',
      x: 12,
      y: 9,
      distanceTiles: 4,
      defenseRating: 48,
      wealthTier: 3,
      hasWaterAccess: false,
      goodwill: -65,
    },
    spacer_enclave: {
      id: 'meridian-citadel',
      name: 'Meridian Orbital Citadel',
      factionId: 'meridian_enclave',
      factionName: 'Meridian Enclave',
      archetype: 'spacer_enclave',
      x: 14,
      y: 6,
      distanceTiles: 5,
      defenseRating: 65,
      wealthTier: 4,
      hasWaterAccess: false,
      goodwill: 5,
    },
  };
}

function buildLiveAssaultForTarget(
  target: TargetSettlementSpec,
  seed: number,
  travelMode: 'foot_caravan' | 'river_longship' | 'steam_rover' = 'steam_rover'
): TacticalAssaultState {
  const roster = makeEliteStrikeRoster();
  const stock: ColonyStockpileLike = { meal: 120, medicine: 30, chemfuel: 180 };
  const prep = prepareOffensiveRaidParty({
    partyIds: roster.map((r) => r.id),
    roster,
    targetSettlement: target,
    travelMode,
    provisions: {
      meal: 40,
      medicine: 10,
      chemfuel: travelMode === 'steam_rover' ? 40 : 0,
    },
    colonyStockpile: stock,
    availableTravelCapabilities: {
      hasRiverAccess: true,
      hasLongshipOrBoat: true,
      hasSteamRover: true,
    },
    currentDay: 18,
    seed,
  });
  if (!prep.ok || !prep.party) {
    throw new Error(`Failed to prepare assault for ${target.name}: ${prep.reason ?? prep.errors.join('; ')}`);
  }
  return createTacticalAssaultState(prep.party, 'frontal_assault');
}

export async function runWave30TacticalAssaultUiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`[wave30TacticalAssaultUi] Assertion failed: ${msg}`);
    }
  };

  const targets = makeArchetypeTargets();

  // =========================================================================
  // 1. All 4 Faction Architectures: View Model Parity, Zero Mutation, Zero NaN,
  //    Grid Features, Attacker Squad, Defenders/Turrets, Physical Loot Caches
  // =========================================================================
  const archSpecs: Array<{
    key: Exclude<RaidTargetArchetype, 'sacred_citadel'>;
    label: string;
    seed: number;
    travelMode: 'river_longship' | 'steam_rover';
  }> = [
    { key: 'feudal_kingdom', label: 'Feudal Kingdom Castle', seed: 30101, travelMode: 'steam_rover' },
    { key: 'viking_clan', label: 'Viking Longship Fjord', seed: 30202, travelMode: 'river_longship' },
    { key: 'outlaw_syndicate', label: 'Outlaw Canyon Fort', seed: 30303, travelMode: 'steam_rover' },
    { key: 'spacer_enclave', label: 'High-Tech Spacer Citadel', seed: 30404, travelMode: 'steam_rover' },
  ];

  const initialAssaults: Record<string, TacticalAssaultState> = {};

  for (const spec of archSpecs) {
    const assault = buildLiveAssaultForTarget(targets[spec.key], spec.seed, spec.travelMode);
    initialAssaults[spec.key] = assault;

    const snapshotBefore = JSON.stringify(assault);
    const vm1 = buildTacticalAssaultUiViewModel(assault);
    const vm2 = buildTacticalAssaultUiViewModel(assault);
    const snapshotAfter = JSON.stringify(assault);

    check(
      snapshotBefore === snapshotAfter,
      `${spec.label}: buildTacticalAssaultUiViewModel performs ZERO mutations on TacticalAssaultState`
    );
    check(
      JSON.stringify(vm1) === JSON.stringify(vm2),
      `${spec.label}: deterministic parity across identical view model builds`
    );

    const nanErr = assertNoNaNDeep(vm1, `vm(${spec.key})`);
    check(nanErr === null, `${spec.label}: zero NaN/Infinity in view model (${nanErr ?? 'ok'})`);

    check(
      vm1.width === TACTICAL_MAP_WIDTH &&
        vm1.height === TACTICAL_MAP_HEIGHT &&
        vm1.cells.length === TACTICAL_MAP_WIDTH * TACTICAL_MAP_HEIGHT &&
        vm1.cells.length === 432,
      `${spec.label}: renders complete 24x18 tactical grid (432 cells)`
    );
    check(
      vm1.architectureTitle === spec.label && vm1.settlementName === targets[spec.key].name,
      `${spec.label}: preserves exact architecture title and settlement name`
    );
    check(
      vm1.attackers.length === 5 &&
        vm1.squadSummary.conscious === 5 &&
        vm1.attackers.every((a) => a.hp > 0 && a.hpPct === 100 && a.weaponLabel.length > 2 && a.statusLabel === 'Combat Ready'),
      `${spec.label}: attacker squad exposes HP, human weapon labels, and Combat Ready status`
    );
    check(
      vm1.defenders.length >= 5 &&
        vm1.enemySummary.defendersRemaining === vm1.defenders.length &&
        vm1.enemySummary.allNeutralized === false,
      `${spec.label}: enemy defenders remaining tracked accurately (${vm1.enemySummary.defendersRemaining})`
    );
    check(
      vm1.lootCaches.length >= 4 &&
        vm1.lootCaches.every((c) => c.looted === false && c.statusLabel === 'Unlooted' && c.previewItems.length > 0),
      `${spec.label}: physical loot caches start Unlooted with real item previews`
    );
    check(
      vm1.lootSummary.carriedWeightKg === 0 &&
        vm1.lootSummary.maxCarryKg > 200 &&
        vm1.lootSummary.cargoPct === 0,
      `${spec.label}: carried loot weight vs cargo cap starts at 0 / ${vm1.lootSummary.maxCarryKg} kg`
    );
    check(
      vm1.strategyControls.length === 5 &&
        vm1.activeStrategy === 'frontal_assault' &&
        vm1.activeStrategyLabel === 'Frontal Assault',
      `${spec.label}: exposes all 5 strategy controls with active Frontal Assault`
    );

    // Architecture-specific landmarks, structures & physical loot vaults
    if (spec.key === 'feudal_kingdom') {
      check(
        vm1.cellSummary.stoneWalls >= 50 &&
          vm1.cellSummary.gates >= 2 &&
          vm1.turrets.some((t) => t.kind === 'gate_ballista') &&
          vm1.lootCaches.some((c) => c.kind === 'treasury_silver' && c.kindLabel === 'Treasury Silver') &&
          vm1.lootCaches.some((c) => c.kind === 'library_books' && c.kindLabel === 'Knowledge Library') &&
          vm1.lootCaches.some((c) => c.kind === 'armory_weapons' && c.kindLabel === 'Armory Weapons') &&
          vm1.lootCaches.some((c) => c.kind === 'prisoner_cage' && c.kindLabel === 'Prisoner Cage'),
        'Feudal Kingdom Castle exposes stone curtain walls, gates, Gatehouse Ballista, Treasury Silver, Knowledge Library, Armory Weapons & Prisoner Cage'
      );
    } else if (spec.key === 'viking_clan') {
      check(
        vm1.cellSummary.woodWalls >= 40 &&
          vm1.cellSummary.piers >= 10 &&
          vm1.cellSummary.waterTiles >= 40 &&
          vm1.lootCaches.some((c) => c.kind === 'treasury_silver' && c.kindLabel === 'Treasury Silver') &&
          vm1.lootCaches.some((c) => c.kind === 'armory_weapons' && c.kindLabel === 'Armory Weapons') &&
          vm1.lootCaches.some((c) => c.kind === 'prisoner_cage' && c.kindLabel === 'Prisoner Cage'),
        'Viking Longship Fjord exposes timber palisades, fjord water, walkable timber piers, Silver Hoard, Armory & Thrall Cage'
      );
    } else if (spec.key === 'outlaw_syndicate') {
      check(
        vm1.cellSummary.canyonRocks >= 40 &&
          vm1.cellSummary.sandbags >= 12 &&
          vm1.cellSummary.chemfuelBarrels >= 3 &&
          vm1.turrets.some((t) => t.kind === 'mini_turret') &&
          vm1.lootCaches.some((c) => c.kind === 'armory_weapons' && c.kindLabel === 'Armory Weapons') &&
          vm1.lootCaches.some((c) => c.kind === 'prisoner_cage' && c.kindLabel === 'Prisoner Cage'),
        'Outlaw Canyon Fort exposes canyon rocks, sandbag trenches, explosive Chemfuel Barrels, Mini-Turret, Weapon Stash & Ransom Cage'
      );
    } else if (spec.key === 'spacer_enclave') {
      check(
        vm1.cellSummary.steelWalls >= 50 &&
          vm1.turrets.filter((t) => t.kind === 'autocannon_turret').length >= 2 &&
          vm1.enemySummary.turretsRemaining >= 2 &&
          vm1.lootCaches.some((c) => c.kind === 'bionic_vault' && c.kindLabel === 'Bionic Vault') &&
          vm1.lootCaches.some((c) => c.kind === 'library_books' && c.kindLabel === 'Knowledge Library') &&
          vm1.defenders.every((d) => d.maxShieldHp >= 40 && d.shieldPct === 100),
        'Spacer Citadel exposes steel bulkheads, >=2 Autocannon Turrets, Bionic Vault, Knowledge Library & Shield-Belt Mercs'
      );
    }

    // 100% English & zero raw snake_case IDs across all view model text
    const visibleText = collectVisibleViewModelStrings(vm1).join(' | ');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(visibleText) && !FORBIDDEN_RAW_SNAKE_IDS.test(visibleText),
      `${spec.label}: view model strings are 100% English with zero raw snake_case IDs`
    );
  }

  // =========================================================================
  // 2. 5 Strategy Controls & Interactive Tile Tap Commands
  // =========================================================================
  {
    const spacerAssault = buildLiveAssaultForTarget(targets.spacer_enclave, 30555, 'steam_rover');
    const expectedStrategyLabels: Record<AssaultStrategy, string> = {
      frontal_assault: 'Frontal Assault',
      flank_breach: 'Flank & Breach',
      suppressive_cover: 'Suppressive Cover',
      loot_and_extract: 'Loot & Extract',
      emergency_retreat: 'Emergency Retreat',
    };

    check(
      TACTICAL_STRATEGY_META.length === 5 &&
        ASSAULT_STRATEGIES.every((s) => STRATEGY_LABEL_MAP[s] === expectedStrategyLabels[s]),
      'All 5 required 1-tap strategy controls carry exact English labels'
    );

    for (const strategy of ASSAULT_STRATEGIES) {
      const res = setAssaultStrategy(spacerAssault, strategy);
      check(res.ok && res.strategy === strategy, `setAssaultStrategy switches cleanly to ${strategy}`);
      const before = JSON.stringify(spacerAssault);
      const vm = buildTacticalAssaultUiViewModel(spacerAssault);
      check(before === JSON.stringify(spacerAssault), `Zero mutation after strategy switch to ${strategy}`);
      check(
        vm.activeStrategy === strategy &&
          vm.activeStrategyLabel === expectedStrategyLabels[strategy] &&
          vm.strategyControls.filter((c) => c.isActive).length === 1 &&
          vm.strategyControls.find((c) => c.id === strategy)?.isActive === true,
        `View model highlights active strategy "${expectedStrategyLabels[strategy]}"`
      );
    }

    // Tile tap commands: turret focus, wall breach, vault raid, extraction move, tactical flank
    setAssaultStrategy(spacerAssault, 'flank_breach');

    const autocannon = spacerAssault.turrets[0];
    const tapTurret = commandSquadMoveOrTarget(spacerAssault, autocannon.x, autocannon.y);
    check(tapTurret.ok && tapTurret.order?.kind === 'focus_target', 'Tapping turret tile issues focus_target order');
    const vmTurret = buildTacticalAssaultUiViewModel(spacerAssault);
    check(
      vmTurret.manualOrder?.kind === 'focus_target' &&
        vmTurret.manualOrder.kindLabel === 'Focus Fire' &&
        vmTurret.manualOrder.description.includes(autocannon.label) &&
        vmTurret.cells.some((c) => c.x === autocannon.x && c.y === autocannon.y && c.isManualTarget),
      'View model displays Focus Fire manual reticle on targeted Autocannon Turret'
    );

    const bionicVault = spacerAssault.lootCaches.find((c) => c.kind === 'bionic_vault')!;
    const tapVault = commandSquadMoveOrTarget(spacerAssault, bionicVault.x, bionicVault.y);
    check(tapVault.ok && tapVault.order?.kind === 'loot_cache', 'Tapping Bionic Vault tile issues loot_cache order');
    const vmVault = buildTacticalAssaultUiViewModel(spacerAssault);
    check(
      vmVault.manualOrder?.kind === 'loot_cache' &&
        vmVault.manualOrder.kindLabel === 'Raid Loot Vault' &&
        vmVault.manualOrder.description.includes(bionicVault.label),
      'View model displays Raid Loot Vault manual reticle on Bionic Lab Vault'
    );

    const gate = spacerAssault.map.mainGate;
    const tapGate = commandSquadMoveOrTarget(spacerAssault, gate.x, gate.y);
    check(tapGate.ok && tapGate.order?.kind === 'breach_tile', 'Tapping gate tile issues breach_tile order');
    const vmGate = buildTacticalAssaultUiViewModel(spacerAssault);
    check(
      vmGate.manualOrder?.kind === 'breach_tile' && vmGate.manualOrder.kindLabel === 'Breach Structure',
      'View model displays Breach Structure manual reticle on Fortified Gate'
    );

    const tapExtract = commandSquadMoveOrTarget(spacerAssault, 0, 8);
    check(tapExtract.ok && tapExtract.order?.kind === 'extract_move', 'Tapping west extraction edge issues extract_move order');
    const vmExt = buildTacticalAssaultUiViewModel(spacerAssault);
    check(
      vmExt.manualOrder?.kind === 'extract_move' && vmExt.manualOrder.kindLabel === 'Move to Extract',
      'View model displays Move to Extract order on west perimeter'
    );

    // Switching to emergency_retreat clears manualOrder cleanly
    setAssaultStrategy(spacerAssault, 'emergency_retreat');
    const vmRetreat = buildTacticalAssaultUiViewModel(spacerAssault);
    check(vmRetreat.manualOrder === null, 'Emergency Retreat clears stale manual order in view model');
  }

  // =========================================================================
  // 3. Live Battle Step -> Physical Loot Pickup -> Extraction Result (Kingdom & Spacer)
  // =========================================================================
  {
    // 3a. Feudal Kingdom Castle full battle -> physical loot -> Conquer extraction
    const kingdomAssault = buildLiveAssaultForTarget(targets.feudal_kingdom, 30777, 'steam_rover');
    setAssaultStrategy(kingdomAssault, 'flank_breach');

    let totalShots = 0;
    let totalLootedEvents = 0;
    for (let i = 0; i < 45; i++) {
      const stepRes = stepTacticalAssaultMap(kingdomAssault, 2.0);
      totalShots += stepRes.shotsFired;
      totalLootedEvents += stepRes.cachesLooted;
      if (kingdomAssault.status === 'victory_secured') {
        setAssaultStrategy(kingdomAssault, 'loot_and_extract');
        const nextVault = kingdomAssault.lootCaches.find((c) => !c.looted);
        if (nextVault) {
          commandSquadMoveOrTarget(kingdomAssault, nextVault.x, nextVault.y);
        } else {
          break;
        }
      }
      if (kingdomAssault.status === 'wiped_out') break;
    }

    const beforePreExtractVm = JSON.stringify(kingdomAssault);
    const vmPreExtract = buildTacticalAssaultUiViewModel(kingdomAssault);
    check(
      beforePreExtractVm === JSON.stringify(kingdomAssault),
      'Zero mutation on stepped mid/post-battle Kingdom Castle assault'
    );
    check(
      totalShots > 15 && vmPreExtract.elapsedSec >= 6 && vmPreExtract.tickCount > 10,
      `Kingdom Castle live battle progressed (${vmPreExtract.elapsedLabel}, ${totalShots} shots fired)`
    );
    check(
      vmPreExtract.enemySummary.allNeutralized &&
        vmPreExtract.status === 'victory_secured' &&
        vmPreExtract.extraction.isVictorySecured &&
        vmPreExtract.extraction.canExtractNow,
      'Kingdom Castle defenders & turrets neutralized -> Victory Secured & ready to extract'
    );
    check(
      totalLootedEvents >= 1 &&
        vmPreExtract.lootSummary.lootedCaches >= 1 &&
        vmPreExtract.lootCaches.some((c) => c.looted && c.statusLabel === 'Looted') &&
        vmPreExtract.lootSummary.carriedWeightKg > 0 &&
        vmPreExtract.lootSummary.cargoPct > 0 &&
        vmPreExtract.lootSummary.sack.silver > 0 &&
        vmPreExtract.lootSummary.sack.booksCount >= 1,
      `Kingdom Castle physical loot pickup populated sack (${vmPreExtract.lootSummary.sack.silver} Silver, ${vmPreExtract.lootSummary.sack.booksCount} Books, ${vmPreExtract.lootSummary.carriedWeightKg} kg)`
    );

    const extractRes = extractAssaultParty(kingdomAssault, { postVictoryAction: 'conquer' });
    check(
      extractRes.ok &&
        extractRes.outcome === 'settlement_conquered' &&
        extractRes.settlementConquered === true &&
        extractRes.recoveredLoot.silver === vmPreExtract.lootSummary.sack.silver &&
        extractRes.recoveredLoot.books.length === vmPreExtract.lootSummary.sack.booksCount &&
        extractRes.survivors.length >= 1,
      `Kingdom Castle extraction returned home cleanly (${extractRes.outcome}, ${extractRes.recoveredLoot.silver} Silver, ${extractRes.survivors.length} survivors)`
    );

    const vmPostExtract = buildTacticalAssaultUiViewModel(kingdomAssault);
    check(
      vmPostExtract.status === 'extracted' &&
        vmPostExtract.extraction.isExtracted === true &&
        vmPostExtract.extraction.canExtractNow === false &&
        assertNoNaNDeep(vmPostExtract, 'vmPostExtract') === null,
      'Post-extraction view model marks assault Extracted, disables re-extract, and has 0 NaN'
    );

    // 3b. Spacer Citadel tactical assault -> focus turrets -> Bionic Vault & Prisoner Cage loot -> Extract
    const eliteEight: StrikeForceMemberInput[] = [
      ...makeEliteStrikeRoster(),
      {
        id: 'raider-6',
        name: 'Talia Cross',
        hp: 125,
        maxHp: 125,
        shootingSkill: 17,
        meleeSkill: 11,
        medicalSkill: 9,
        weapon: 'charge_rifle',
        armorPct: 65,
        shieldBeltHp: 75,
        carryCapacityKg: 68,
      },
      {
        id: 'raider-7',
        name: 'Vex Mercer',
        hp: 125,
        maxHp: 125,
        shootingSkill: 17,
        meleeSkill: 12,
        medicalSkill: 8,
        weapon: 'charge_rifle',
        armorPct: 65,
        shieldBeltHp: 75,
        carryCapacityKg: 68,
      },
      {
        id: 'raider-8',
        name: 'Orion Vale',
        hp: 125,
        maxHp: 125,
        shootingSkill: 16,
        meleeSkill: 12,
        medicalSkill: 12,
        weapon: 'charge_rifle',
        armorPct: 65,
        shieldBeltHp: 75,
        carryCapacityKg: 68,
      },
    ];
    const spacerStock: ColonyStockpileLike = { meal: 200, medicine: 40, chemfuel: 180 };
    const spacerPrep = prepareOffensiveRaidParty({
      partyIds: eliteEight.map((r) => r.id),
      roster: eliteEight,
      targetSettlement: { ...targets.spacer_enclave, defenseRating: 50 },
      travelMode: 'steam_rover',
      provisions: { meal: 60, medicine: 18, chemfuel: 40 },
      colonyStockpile: spacerStock,
      availableTravelCapabilities: { hasSteamRover: true },
      currentDay: 18,
      seed: 30888,
    });
    check(spacerPrep.ok && Boolean(spacerPrep.party), '8-raider Spacer Citadel strike force prepared cleanly');
    const spacerBattle = createTacticalAssaultState(spacerPrep.party!, 'suppressive_cover');
    for (let i = 0; i < 70; i++) {
      if (spacerBattle.status === 'victory_secured') {
        setAssaultStrategy(spacerBattle, 'loot_and_extract');
        const nextTargetCache =
          spacerBattle.lootCaches.find((c) => c.kind === 'bionic_vault' && !c.looted) ??
          spacerBattle.lootCaches.find((c) => c.kind === 'prisoner_cage' && !c.looted);
        if (nextTargetCache) {
          commandSquadMoveOrTarget(spacerBattle, nextTargetCache.x, nextTargetCache.y);
        } else {
          break;
        }
      } else {
        const liveTurret = spacerBattle.turrets.find((t) => !t.destroyed);
        if (liveTurret && !spacerBattle.manualOrder) {
          commandSquadMoveOrTarget(spacerBattle, liveTurret.x, liveTurret.y);
        }
      }
      stepTacticalAssaultMap(spacerBattle, 2.0);
      if (spacerBattle.status === 'wiped_out') break;
    }
    const vmSpacerLooted = buildTacticalAssaultUiViewModel(spacerBattle);
    check(
      vmSpacerLooted.lootSummary.sack.bionicsCount >= 1 &&
        vmSpacerLooted.lootSummary.sack.captivesCount >= 1 &&
        vmSpacerLooted.lootCaches.some((c) => c.kind === 'bionic_vault' && c.looted && c.statusLabel === 'Looted') &&
        vmSpacerLooted.lootCaches.some((c) => c.kind === 'prisoner_cage' && c.looted && c.statusLabel === 'Looted'),
      `Spacer Citadel assault physically looted Bionic Vault (${vmSpacerLooted.lootSummary.sack.bionicLabels.join(', ')}) and Prisoner Cage (${vmSpacerLooted.lootSummary.sack.captiveNames.join(', ')})`
    );
    const spacerExtract = extractAssaultParty(spacerBattle, { postVictoryAction: 'plunder_only' });
    check(
      spacerExtract.ok &&
        spacerExtract.recoveredLoot.bionics.length >= 1 &&
        spacerExtract.captivesRecovered.length >= 1 &&
        spacerExtract.turretsDestroyed >= 2,
      `Spacer Citadel extraction recovered ${spacerExtract.recoveredLoot.bionics.length} bionic(s) & ${spacerExtract.captivesRecovered.length} captive(s) after destroying ${spacerExtract.turretsDestroyed} turrets`
    );

    // 3d. Wiped-out combat loss state renders cleanly in view model & SSR
    const doomedAssault = buildLiveAssaultForTarget(targets.spacer_enclave, 30888, 'steam_rover');
    setAssaultStrategy(doomedAssault, 'flank_breach');
    for (let i = 0; i < 40; i++) {
      stepTacticalAssaultMap(doomedAssault, 2.0);
      if (doomedAssault.status === 'wiped_out') break;
    }
    const vmWiped = buildTacticalAssaultUiViewModel(doomedAssault);
    check(
      vmWiped.status === 'wiped_out' &&
        vmWiped.extraction.isWipedOut === true &&
        vmWiped.extraction.canExtractNow === true &&
        vmWiped.extraction.buttonLabel === 'Resolve Assault Loss' &&
        assertNoNaNDeep(vmWiped, 'vmWiped') === null,
      'Wiped-out assault state exposes Resolve Assault Loss button and 0 NaN'
    );

    // 3c. Outlaw Canyon Fort emergency retreat extraction from west edge
    const outlawRetreat = buildLiveAssaultForTarget(targets.outlaw_syndicate, 30999, 'steam_rover');
    setAssaultStrategy(outlawRetreat, 'suppressive_cover');
    stepTacticalAssaultMap(outlawRetreat, 4.0);
    setAssaultStrategy(outlawRetreat, 'emergency_retreat');
    for (let i = 0; i < 12; i++) {
      stepTacticalAssaultMap(outlawRetreat, 1.5);
      if (outlawRetreat.readyToExtract) break;
    }
    const vmRetreatReady = buildTacticalAssaultUiViewModel(outlawRetreat);
    check(
      vmRetreatReady.activeStrategy === 'emergency_retreat' &&
        vmRetreatReady.extraction.canExtractNow === true &&
        vmRetreatReady.extraction.attackersAtEdge >= 1,
      'Emergency Retreat moves raiders to west extraction edge and enables Extract to Home Colony'
    );
    const retreatRes = extractAssaultParty(outlawRetreat);
    check(
      retreatRes.ok && retreatRes.outcome === 'retreated' && retreatRes.survivors.length >= 1,
      `Outlaw Fort Emergency Retreat extracted cleanly (${retreatRes.survivors.length} survivors)`
    );
  }

  // =========================================================================
  // 4. Real SSR Render Verification Across All 4 Faction Architectures
  // =========================================================================
  {
    const requiredCacheLabels = [
      LOOT_CACHE_KIND_LABELS.treasury_silver,
      LOOT_CACHE_KIND_LABELS.armory_weapons,
      LOOT_CACHE_KIND_LABELS.library_books,
      LOOT_CACHE_KIND_LABELS.bionic_vault,
      LOOT_CACHE_KIND_LABELS.prisoner_cage,
    ];
    const seenCacheLabels = new Set<string>();

    for (const spec of archSpecs) {
      const assault = initialAssaults[spec.key];
      const html = renderToStaticMarkup(
        React.createElement(TacticalAssaultView, {
          assault,
          onReturnToHomeColony: () => {},
        })
      );

      check(
        html.includes('data-testid="tactical-assault-view"') &&
          html.includes('data-testid="tactical-assault-map"') &&
          html.includes('data-testid="tactical-strategy-controls"') &&
          html.includes('data-testid="tactical-battle-controls"') &&
          html.includes('data-testid="tactical-loot-sack"') &&
          html.includes('data-testid="tactical-loot-caches"') &&
          html.includes('data-testid="tactical-attacker-squad"') &&
          html.includes('data-testid="tactical-enemy-forces"'),
        `SSR (${spec.label}): renders tactical-assault-map and all core command panels`
      );

      check(
        html.includes('data-testid="tactical-tile-0-0"') &&
          html.includes('data-testid="tactical-tile-23-17"'),
        `SSR (${spec.label}): renders full 24x18 interactive tile grid from (0,0) to (23,17)`
      );

      // Verify all 5 1-tap strategy buttons render
      for (const meta of TACTICAL_STRATEGY_META) {
        const escaped = meta.label.replace('&', '&amp;');
        check(
          html.includes(`data-testid="strategy-btn-${meta.id}"`) &&
            (html.includes(meta.label) || html.includes(escaped)),
          `SSR (${spec.label}): renders 1-tap strategy button "${meta.label}"`
        );
      }

      // Verify Advance Battle, Auto-Fight, Extract to Home Colony, and Live Loot Sack labels
      check(
        html.includes('Advance Battle') &&
          html.includes('Auto-Fight') &&
          html.includes('Extract to Home Colony') &&
          html.includes('Silver') &&
          html.includes('Steel') &&
          html.includes('Books') &&
          html.includes('Bionics') &&
          html.includes('Captives') &&
          html.includes('Unlooted'),
        `SSR (${spec.label}): renders Advance Battle, Auto-Fight, Extract to Home Colony, Loot Sack & Unlooted cache status`
      );

      for (const lbl of requiredCacheLabels) {
        if (html.includes(lbl)) seenCacheLabels.add(lbl);
      }

      check(
        !/\bNaN\b|\bInfinity\b/.test(html),
        `SSR (${spec.label}): zero NaN/Infinity in rendered SVG/HTML`
      );

      const visibleRenderedText = stripHtmlTagsToVisibleText(html);
      check(
        !FORBIDDEN_NON_ENGLISH_UI.test(visibleRenderedText),
        `SSR (${spec.label}): rendered visible text is 100% English`
      );
      check(
        !FORBIDDEN_RAW_SNAKE_IDS.test(visibleRenderedText),
        `SSR (${spec.label}): rendered visible text contains zero raw snake_case IDs`
      );
    }

    for (const lbl of requiredCacheLabels) {
      check(
        seenCacheLabels.has(lbl),
        `SSR across 4 architectures renders physical loot cache kind "${lbl}"`
      );
    }

    // 4b. SSR render of a live post-loot Victory Secured state (verifies Looted badge, Victory Fate buttons, 0 raw IDs)
    const victoryAssault = buildLiveAssaultForTarget(targets.feudal_kingdom, 30777, 'steam_rover');
    setAssaultStrategy(victoryAssault, 'flank_breach');
    for (let i = 0; i < 45; i++) {
      stepTacticalAssaultMap(victoryAssault, 2.0);
      if (victoryAssault.status === 'victory_secured') {
        setAssaultStrategy(victoryAssault, 'loot_and_extract');
        const nextVault = victoryAssault.lootCaches.find((c) => !c.looted);
        if (nextVault) commandSquadMoveOrTarget(victoryAssault, nextVault.x, nextVault.y);
        else break;
      }
      if (victoryAssault.status === 'wiped_out') break;
    }
    const victoryHtml = renderToStaticMarkup(
      React.createElement(TacticalAssaultView, { assault: victoryAssault })
    );
    check(
      victoryHtml.includes('Victory Secured') &&
        victoryHtml.includes('Conquer Settlement') &&
        victoryHtml.includes('Plunder Only') &&
        victoryHtml.includes('Raze Stronghold') &&
        victoryHtml.includes('Looted') &&
        !/\bNaN\b|\bInfinity\b/.test(victoryHtml),
      'SSR (Victory Secured post-loot): renders Victory Secured badge, Victory Fate options, Looted cache state & 0 NaN'
    );
    const victoryVisibleText = stripHtmlTagsToVisibleText(victoryHtml);
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(victoryVisibleText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(victoryVisibleText),
      'SSR (Victory Secured post-loot): visible text is 100% English with zero raw snake_case IDs'
    );
  }

  // =========================================================================
  // 5. Static Source Audit: >=44px Tap Targets, disabled:text-slate-400,
  //    390px Fit, 100% English, 0 non-seeded RNG
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const viewPath = path.join(root, 'src', 'components', 'TacticalAssaultView.tsx');
    const testPath = path.join(root, 'tests', 'wave30TacticalAssaultUi.test.ts');
    const viewSrc = fs.readFileSync(viewPath, 'utf8');
    const testSrc = fs.readFileSync(testPath, 'utf8');

    const forbiddenRandomPattern = new RegExp(`\\b${'Math'}\\.${'random'}\\s*\\(`);
    check(
      !forbiddenRandomPattern.test(viewSrc),
      'Zero Math.random calls in TacticalAssaultView.tsx'
    );
    check(
      !forbiddenRandomPattern.test(testSrc),
      'Zero Math.random calls in wave30TacticalAssaultUi.test.ts'
    );

    const buttons = extractJsxButtonOpenTags(viewSrc);
    check(
      buttons.length >= 8,
      `Audited all ${buttons.length} interactive <button> controls in TacticalAssaultView.tsx`
    );
    for (let i = 0; i < buttons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `TacticalAssaultView button #${i + 1} enforces >= 44px minimum touch target`
      );
      check(
        buttons[i].includes('disabled:text-slate-400') &&
          buttons[i].includes('disabled:bg-slate-800/80') &&
          buttons[i].includes('disabled:border-slate-700/80'),
        `TacticalAssaultView button #${i + 1} enforces accessible disabled:text-slate-400 slate contrast`
      );
    }

    // 390px zero-overflow & responsive layout invariants
    check(
      viewSrc.includes('overflow-x-hidden') &&
        viewSrc.includes('max-w-full') &&
        viewSrc.includes('min-w-0') &&
        viewSrc.includes('flex-wrap') &&
        viewSrc.includes('break-words') &&
        viewSrc.includes('rf-sector-layout') &&
        viewSrc.includes('grid-cols-1 lg:grid-cols-[1.35fr_1fr]'),
      'TacticalAssaultView enforces 390px zero-overflow flex-wrap & landscape responsive split layout'
    );

    // Wired directly to all required offensiveRaidMap engine calls
    check(
      viewSrc.includes('commandSquadMoveOrTarget(') &&
        viewSrc.includes('setAssaultStrategy(') &&
        viewSrc.includes('stepTacticalAssaultMap(') &&
        viewSrc.includes('extractAssaultParty('),
      'TacticalAssaultView wires commandSquadMoveOrTarget, setAssaultStrategy, stepTacticalAssaultMap & extractAssaultParty'
    );

    const strippedSrc = viewSrc
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(strippedSrc),
      'TacticalAssaultView.tsx source is 100% English'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 30 Tactical Assault Map UI verified (${assertions} assertions): zero-mutation buildTacticalAssaultUiViewModel across all 4 faction architectures (Feudal Kingdom Castle, Viking Longship Fjord, Outlaw Canyon Fort, High-Tech Spacer Citadel), 432-cell 24x18 interactive SVG map, all 5 1-tap strategy controls, tile tap orders (focus turret / raid vault / breach gate / extract), live battle step -> physical loot pickup (Silver/Steel/Books/Bionics/Captives) -> extraction result, SSR render audit, >=44px tap targets, disabled:text-slate-400, 390px wrap-safe zero-overflow, 100% English, 0 raw snake_case IDs, 0 Math.random calls.`,
  };
}

export const runAllTests = runWave30TacticalAssaultUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  runWave30TacticalAssaultUiTests().then((res) => {
    console.log(res);
    if (!res.passed) process.exit(1);
  });
}
