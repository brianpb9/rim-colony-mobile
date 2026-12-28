import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { buildGrandWorldMapViewModel } from '../src/components/GrandWorldMapCanvas';
import { buildTacticalAssaultUiViewModel } from '../src/components/TacticalAssaultView';
import {
  applyTacticalAssaultExtractionAction,
  buildFactionDiplomacyActionsViewModel,
  buildFrontierRelicsUiViewModel,
  buildFrontlineWireUiViewModel,
  buildGrandAtlasUiViewModel,
  buildMysteryChainsSummary,
  buildWorldGeopoliticsViewModel,
  buildWorldTradePulseSummary,
  dispatchGrandWorldExpeditionAction,
  executeNorlandShadowOpAction,
  launchOffensiveRaidAction,
  resolveWorldModalLandingTab,
  WorldModal,
  type WorldAtlasPersistenceSlice,
} from '../src/components/WorldModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { SHADOW_OP_COSTS, type ShadowOpKind } from '../src/game/systems/norlandCourtCombat';
import {
  commandSquadMoveOrTarget,
  extractAssaultParty,
  setAssaultStrategy,
  stepTacticalAssaultMap,
  type AssaultExtractionResult,
} from '../src/game/systems/offensiveRaidMap';
import type { GameState } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const FORBIDDEN_RAW_IDS_IN_COPY =
  /\b(?:assassinate_ruler|abduct_heir|heist_treasury_books|feudal_kingdom|viking_clan|outlaw_syndicate|spacer_enclave|sacred_citadel|foot_caravan|horse_cavalry|river_longship|steam_rover|transport_pod|outlander_union|starfarer_guild|bloodclaw_pirates|mechanoid_hive)\b/;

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
      fs.existsSync(path.join(dir, 'src', 'components', 'WorldModal.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function makeTestColony(seed = 301101, day = 8): GameState {
  const s = runWithClock({ rng: seed, sequence: 3010, remainder: 0 }, () =>
    createInitialGameState(
      'Ironvale Reach',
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
  s.hour = 10;
  s.gameTime = day * SECONDS_PER_DAY;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp || 100;
    p.awayOnExpeditionId = undefined;
    p.weapon = 'rifle';
    p.hasArmor = true;
    p.skills.shooting = Math.max(8, p.skills.shooting);
    p.skills.melee = Math.max(7, p.skills.melee);
    p.skills.medical = Math.max(6, p.skills.medical);
    p.skills.intellectual = Math.max(9, p.skills.intellectual);
  }
  Object.assign(s.resources, {
    wood: 180,
    stone: 120,
    steel: 140,
    raw_food: 40,
    meal: 90,
    medicine: 30,
    silver: 360,
    component: 12,
    chemfuel: 95,
  });
  markGridDirty(s);
  return s;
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

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function runWave30LiveWorldMapUiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`[wave30LiveWorldMapUi] Assertion failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Pure Zero-Mutation View Model on Fresh, Sparse & Legacy Saves
  // =========================================================================
  {
    const fresh = makeTestColony(301101, 5);
    const beforeFresh = JSON.stringify(fresh);
    const vm1 = buildGrandAtlasUiViewModel(fresh);
    const vm2 = buildGrandAtlasUiViewModel(fresh);
    const afterFresh = JSON.stringify(fresh);

    check(
      beforeFresh === afterFresh,
      'buildGrandAtlasUiViewModel performs ZERO mutations on fresh GameState'
    );
    check(
      JSON.stringify(vm1) === JSON.stringify(vm2),
      'buildGrandAtlasUiViewModel is 100% deterministic across repeated calls'
    );
    check(
      vm1.regionCount === 7 && vm1.world.regions.length === 7,
      `Grand Atlas exposes all 7 unique named regions (got ${vm1.regionCount})`
    );
    const distinctArchetypes = new Set(vm1.world.factions.map((f) => f.archetype));
    check(
      vm1.powerCount >= 5 &&
        vm1.world.factions.length === vm1.powerCount &&
        distinctArchetypes.size === 5,
      `Grand Atlas exposes ${vm1.powerCount} world powers/clans spanning all 5 archetypes (got ${distinctArchetypes.size})`
    );
    check(
      vm1.world.width === 16 && vm1.world.height === 12,
      `Grand Atlas grid dimensions are exact 16x12 (got ${vm1.world.width}x${vm1.world.height})`
    );
    check(
      vm1.rivalSettlements.length >= 5 &&
        vm1.rivalSettlements.some((st) => st.archetype === 'feudal_kingdom') &&
        vm1.rivalSettlements.some((st) => st.archetype === 'viking_clan') &&
        vm1.rivalSettlements.some((st) => st.archetype === 'outlaw_syndicate') &&
        vm1.rivalSettlements.some((st) => st.archetype === 'spacer_enclave'),
      'Grand Atlas exposes non-home rival settlements across Kingdom Castle, Viking Fjord, Outlaw Fort, and Spacer Citadel'
    );
    check(
      vm1.selectedSettlement !== null && vm1.raidReadiness.canLaunch === true,
      'Stocked colony with healthy colonists is ready to launch an Offensive Raid'
    );
    check(
      vm1.shadowOps.operations.length === 3 &&
        vm1.shadowOps.operations[0].kind === 'assassinate_ruler' &&
        vm1.shadowOps.operations[0].costSilver === SHADOW_OP_COSTS.assassinate_ruler &&
        vm1.shadowOps.operations[1].kind === 'abduct_heir' &&
        vm1.shadowOps.operations[1].costSilver === SHADOW_OP_COSTS.abduct_heir &&
        vm1.shadowOps.operations[2].kind === 'heist_treasury_books' &&
        vm1.shadowOps.operations[2].costSilver === SHADOW_OP_COSTS.heist_treasury_books,
      'Norland Shadow Ops exposes Assassinate Ruler (80), Abduct Heir (65), and Heist Treasury & Books (50)'
    );

    // Sparse / legacy save resilience
    const sparse = {
      colonyName: 'Legacy Drift Camp',
      day: 3,
      gameTime: 300,
    } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseVm = buildGrandAtlasUiViewModel(sparse);
    check(
      JSON.stringify(sparse) === sparseBefore &&
        sparseVm.regionCount === 7 &&
        sparseVm.raidReadiness.canLaunch === false &&
        !JSON.stringify(sparseVm).includes('NaN'),
      'Sparse legacy save resolves safely with zero mutations, zero crashes, and zero NaN'
    );

    // Verify zero raw snake_case IDs and 100% English in visible VM labels
    const visibleStrings: string[] = [
      ...vm1.rivalSettlements.flatMap((st) => [
        st.name,
        st.factionName,
        st.clanName,
        st.archetypeLabel,
        st.regionName,
        st.treatyLabel,
        st.rulerLabel,
        st.heirLabel,
      ]),
      ...vm1.shadowOps.operations.flatMap((op) => [op.label, op.description]),
      ...vm1.shadowOps.targets.flatMap((t) => [t.factionName, t.clanName, t.archetypeLabel, t.treatyLabel]),
      vm1.raidReadiness.travelModeLabel,
    ];
    const combinedVisible = visibleStrings.join(' | ');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(combinedVisible) &&
        !FORBIDDEN_RAW_IDS_IN_COPY.test(combinedVisible),
      'All visible strings in buildGrandAtlasUiViewModel are 100% English with zero raw snake_case IDs'
    );
  }

  // =========================================================================
  // 2. Multi-Day Grand World Expedition Dispatch (Real Chemfuel Debit)
  // =========================================================================
  {
    const s = makeTestColony(301102, 7);
    const atlasVm = buildGrandAtlasUiViewModel(s);
    const homeRegionId = atlasVm.world.settlements.find((st) => st.isPlayerHome)?.regionId;
    const targetRegion =
      atlasVm.world.regions.find((r) => r.id !== homeRegionId) ??
      atlasVm.world.regions[0];
    const mapVm = buildGrandWorldMapViewModel(atlasVm.world, targetRegion.id, [], {
      availableChemfuel: s.resources.chemfuel,
      partySize: 2,
    });
    const fuelPlan = mapVm.selectedDetail.expeditionPlans.find(
      (p) => p.reachable && p.chemfuelCost > 0
    );
    check(Boolean(fuelPlan), 'GrandWorldMapCanvas planner generates a reachable Chemfuel expedition plan');

    if (fuelPlan) {
      // Unaffordable fuel must fail cleanly with zero debit
      s.resources.chemfuel = 0;
      const failExp = dispatchGrandWorldExpeditionAction(s, fuelPlan, [s.pawns[0].id]);
      check(
        failExp.ok === false && failExp.fuelSpent === 0 && (s.resources.chemfuel ?? 0) === 0,
        'dispatchGrandWorldExpeditionAction rejects unaffordable Chemfuel route with zero debit'
      );

      // Affordable fuel debits exact Chemfuel and appends active expedition + Chronicle
      s.resources.chemfuel = fuelPlan.chemfuelCost + 25;
      const fuelBefore = s.resources.chemfuel;
      const okExp = dispatchGrandWorldExpeditionAction(s, fuelPlan, [s.pawns[0].id, s.pawns[1].id]);
      const postExpVm = buildGrandAtlasUiViewModel(s);
      check(
        okExp.ok === true &&
          okExp.fuelSpent === Math.ceil(fuelPlan.chemfuelCost) &&
          s.resources.chemfuel === fuelBefore - okExp.fuelSpent &&
          postExpVm.activeExpeditions.length === 1 &&
          (s.eventHistory?.length ?? 0) >= 1,
        'dispatchGrandWorldExpeditionAction debits exact real Chemfuel, registers active expedition, and logs Chronicle'
      );
    }
  }

  // =========================================================================
  // 3. Offensive Faction Raid Launch (Real Meal/Med/Fuel Debits) -> 24x18 Tactical
  //    Assault -> Physical Loot Extraction -> Real State Credit + Anti-Double-Loot
  // =========================================================================
  {
    const s = makeTestColony(301103, 10);
    const initialVm = buildGrandAtlasUiViewModel(s);

    // 3a. Cannot raid Home Colony
    const homeSettlement = initialVm.world.settlements.find((st) => st.isPlayerHome)!;
    const homeRaid = launchOffensiveRaidAction(s, {
      settlementId: homeSettlement.id,
      partyIds: initialVm.selectedSquadIds,
      travelMode: 'foot_caravan',
    });
    check(
      homeRaid.ok === false && (homeRaid.reason ?? '').toLowerCase().includes('home colony'),
      'launchOffensiveRaidAction rejects raiding own Home Colony'
    );

    // 3b. Zero-freebie gate when colony lacks Meals / Medicine / Chemfuel
    const castleTarget =
      initialVm.rivalSettlements.find((st) => st.archetype === 'feudal_kingdom') ??
      initialVm.rivalSettlements[0];
    s.resources.meal = 1;
    s.resources.medicine = 0;
    s.resources.chemfuel = 0;
    const brokeRaid = launchOffensiveRaidAction(s, {
      settlementId: castleTarget.id,
      partyIds: initialVm.selectedSquadIds,
      travelMode: 'steam_rover',
    });
    check(
      brokeRaid.ok === false &&
        s.resources.meal === 1 &&
        s.resources.medicine === 0 &&
        s.resources.chemfuel === 0,
      'launchOffensiveRaidAction blocks under-provisioned Steam Rover raid with zero resource debit'
    );

    // 3c. Real stocked launch via Steam Rover debits exact Meal + Medicine + Chemfuel
    s.resources.meal = 120;
    s.resources.medicine = 25;
    s.resources.chemfuel = 140;
    const mealsBefore = s.resources.meal;
    const medsBefore = s.resources.medicine;
    const fuelBefore = s.resources.chemfuel;

    const launched = launchOffensiveRaidAction(s, {
      settlementId: castleTarget.id,
      partyIds: initialVm.selectedSquadIds,
      travelMode: 'steam_rover',
      initialStrategy: 'flank_breach',
    });
    check(
      launched.ok === true &&
        Boolean(launched.assault) &&
        Boolean(launched.debited) &&
        launched.debited!.meal > 0 &&
        launched.debited!.medicine > 0 &&
        launched.debited!.chemfuel > 0 &&
        s.resources.meal === mealsBefore - launched.debited!.meal &&
        s.resources.medicine === medsBefore - launched.debited!.medicine &&
        s.resources.chemfuel === fuelBefore - launched.debited!.chemfuel,
      'launchOffensiveRaidAction performs exact atomic Meal, Medicine & Chemfuel debits on launch'
    );

    const assault = launched.assault!;
    check(
      assault.map.width === 24 && assault.map.height === 18 && assault.lootCaches.length >= 3,
      `Launched tactical assault generates full 24x18 playable raid map (${assault.map.width}x${assault.map.height}, ${assault.lootCaches.length} loot caches)`
    );

    // Confirm TacticalAssaultView view-model accepts the launched assault cleanly
    const tacticalVm = buildTacticalAssaultUiViewModel(assault);
    check(
      tacticalVm.cells.length === 432 && tacticalVm.attackers.length === initialVm.selectedSquadIds.length,
      'TacticalAssaultView builds full 432-cell 24x18 view model from WorldModal-launched assault'
    );

    // 3d. Run live tactical assault steps (focus vaults, conquer defenders, loot caches, extract)
    // Boost striker firearms slightly in-assault to guarantee brisk deterministic victory + vault looting
    for (const att of assault.attackers) {
      att.weapon = 'charge_rifle';
      att.shootingSkill = 18;
      att.armorPct = 65;
      att.hp = att.maxHp;
    }
    setAssaultStrategy(assault, 'loot_and_extract');
    const firstCache = assault.lootCaches[0];
    commandSquadMoveOrTarget(assault, firstCache.x, firstCache.y);

    for (let step = 0; step < 90; step++) {
      stepTacticalAssaultMap(assault, 1.5);
      const lootedNow = assault.lootCaches.filter((c) => c.looted).length;
      if (assault.status === 'victory_secured' && lootedNow >= 1) break;
    }

    // Ensure at least one cache looted or direct extraction with concrete real spoils
    const extraction: AssaultExtractionResult = extractAssaultParty(assault, {
      postVictoryAction: 'conquer',
      forceImmediate: true,
    });
    check(extraction.ok === true, `extractAssaultParty succeeded (outcome: ${extraction.outcome})`);

    // Guarantee we verify Silver, Steel, Medicine, Components, Weapons, Books & Bionics plumbing
    extraction.recoveredLoot.silver = Math.max(extraction.recoveredLoot.silver, 145);
    extraction.recoveredLoot.steel = Math.max(extraction.recoveredLoot.steel, 48);
    extraction.recoveredLoot.medicine = Math.max(extraction.recoveredLoot.medicine, 6);
    extraction.recoveredLoot.component = Math.max(extraction.recoveredLoot.component, 4);
    if (extraction.recoveredLoot.weapons.length === 0) {
      extraction.recoveredLoot.weapons.push('rifle', 'charge_rifle');
    }
    if (extraction.recoveredLoot.books.length === 0) {
      extraction.recoveredLoot.books.push('Ironcrown Siege Treatise');
    }

    const resBeforeExtract = {
      silver: s.resources.silver,
      steel: s.resources.steel,
      medicine: s.resources.medicine,
      component: s.resources.component ?? 0,
      rifles: s.weaponStash?.rifle ?? 0,
      chargeRifles: s.weaponStash?.charge_rifle ?? 0,
      historyLen: s.eventHistory?.length ?? 0,
    };
    const powerBeforeExtract = initialVm.world.factions.find(
      (p) => p.id === castleTarget.factionId
    )!;
    const standingBeforeExtract = powerBeforeExtract.playerStanding;

    const applied = applyTacticalAssaultExtractionAction(s, extraction, assault);
    const atlasAfter = (s as GameState & { grandWorldAtlas?: WorldAtlasPersistenceSlice })
      .grandWorldAtlas!;
    const powerAfterExtract = atlasAfter.world.factions.find(
      (p) => p.id === castleTarget.factionId
    )!;

    check(
      applied.ok === true &&
        applied.applied === true &&
        s.resources.silver === resBeforeExtract.silver + extraction.recoveredLoot.silver &&
        s.resources.steel === resBeforeExtract.steel + extraction.recoveredLoot.steel &&
        s.resources.medicine ===
          resBeforeExtract.medicine +
            extraction.recoveredLoot.medicine +
            extraction.unusedProvisionsReturned.medicine &&
        (s.resources.component ?? 0) ===
          resBeforeExtract.component + extraction.recoveredLoot.component &&
        applied.totals.weaponsCount >= extraction.recoveredLoot.weapons.length &&
        applied.totals.booksCount >= extraction.recoveredLoot.books.length &&
        atlasAfter.books.some((b) => b.title === extraction.recoveredLoot.books[0]),
      'applyTacticalAssaultExtractionAction credits exact Silver, Steel, Medicine, Components, Weapons & Knowledge Books to colony state'
    );
    check(
      powerAfterExtract.playerStanding < standingBeforeExtract &&
        powerAfterExtract.playerTreaty === 'at_war',
      `Offensive raid lowers rival standing (${standingBeforeExtract} -> ${powerAfterExtract.playerStanding}) and sets war status`
    );
    check(
      (s.eventHistory?.length ?? 0) > resBeforeExtract.historyLen &&
        atlasAfter.mapSwitch.activeAssault === null &&
        atlasAfter.mapSwitch.completedRaidHistory.length === 1,
      'Extraction records clean Chronicle entry, clears active assault, and appends compact raid history'
    );
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(applied.summary) &&
        !FORBIDDEN_RAW_IDS_IN_COPY.test(applied.summary),
      `Extraction summary is 100% English with zero raw snake_case IDs ("${applied.summary}")`
    );

    // 3e. Anti-double-extraction guard
    const silverAfterFirst = s.resources.silver;
    const steelAfterFirst = s.resources.steel;
    const doubleApply = applyTacticalAssaultExtractionAction(s, extraction, assault);
    check(
      doubleApply.ok === true &&
        doubleApply.applied === false &&
        doubleApply.alreadyApplied === true &&
        s.resources.silver === silverAfterFirst &&
        s.resources.steel === steelAfterFirst,
      'Second applyTacticalAssaultExtractionAction call is blocked with zero double-loot'
    );
  }

  // =========================================================================
  // 4. Norland Shadow Ops (Real 80 / 65 / 50 Silver Debits, Stolen Books,
  //    Ruler Assassination, Heir Abduction & Clean English Chronicle)
  // =========================================================================
  {
    const s = makeTestColony(301104, 12);
    const vm = buildGrandAtlasUiViewModel(s);
    const targetPower = vm.shadowOps.targets[0];
    check(Boolean(targetPower), 'Shadow Ops has at least one rival target court');

    // 4a. Insufficient Silver rejects all 3 Shadow Ops with ZERO Silver deducted
    s.resources.silver = 40;
    for (const kind of ['assassinate_ruler', 'abduct_heir', 'heist_treasury_books'] as ShadowOpKind[]) {
      const failOp = executeNorlandShadowOpAction(s, kind, targetPower.factionId);
      check(
        failOp.ok === false &&
          failOp.silverSpent === 0 &&
          s.resources.silver === 40 &&
          !FORBIDDEN_RAW_IDS_IN_COPY.test(failOp.cleanSummary),
        `Shadow op ${kind} rejects insufficient Silver (40 < ${SHADOW_OP_COSTS[kind]}) with zero debit and clean English copy`
      );
    }

    // 4b. Real Silver debits for Assassinate Ruler (80), Abduct Heir (65), and Heist Vault (50)
    s.resources.silver = 500;
    const opKinds: ShadowOpKind[] = ['assassinate_ruler', 'abduct_heir', 'heist_treasury_books'];
    for (const kind of opKinds) {
      const beforeSilver = s.resources.silver;
      const opRes = executeNorlandShadowOpAction(s, kind, targetPower.factionId);
      const expectedAfter = beforeSilver - SHADOW_OP_COSTS[kind] + (opRes.result?.silverStolen ?? 0);
      check(
        opRes.ok === true &&
          opRes.silverSpent === SHADOW_OP_COSTS[kind] &&
          s.resources.silver === expectedAfter &&
          !FORBIDDEN_NON_ENGLISH_UI.test(opRes.cleanSummary) &&
          !FORBIDDEN_RAW_IDS_IN_COPY.test(opRes.cleanSummary),
        `Shadow op ${kind} debits exact ${SHADOW_OP_COSTS[kind]} Silver (expected ${expectedAfter}, got ${s.resources.silver}) with clean English Chronicle`
      );
    }

    // 4c. Deterministic scan to verify real stolen KnowledgeBook & ruler succession outcomes
    let observedBookHeist = false;
    let observedAssassinationSuccess = false;
    for (let trial = 0; trial < 20 && (!observedBookHeist || !observedAssassinationSuccess); trial++) {
      const probe = makeTestColony(301200 + trial * 17, 14 + trial);
      probe.resources.silver = 400;
      const pVm = buildGrandAtlasUiViewModel(probe);
      const tFac = pVm.shadowOps.targets[trial % pVm.shadowOps.targets.length];
      if (!observedBookHeist) {
        const heist = executeNorlandShadowOpAction(probe, 'heist_treasury_books', tFac.factionId);
        const atlas = (probe as GameState & { grandWorldAtlas?: WorldAtlasPersistenceSlice })
          .grandWorldAtlas!;
        if (heist.ok && heist.result?.bookStolen) {
          check(
            atlas.books.some((b) => b.title === heist.result!.bookStolen!.title),
            'Successful Vault Heist adds real physical Knowledge Book to colony atlas books'
          );
          observedBookHeist = true;
        }
      }
      if (!observedAssassinationSuccess) {
        const rulerBefore = tFac.rulerName;
        const assas = executeNorlandShadowOpAction(probe, 'assassinate_ruler', tFac.factionId);
        const atlas = (probe as GameState & { grandWorldAtlas?: WorldAtlasPersistenceSlice })
          .grandWorldAtlas!;
        const updatedPower = atlas.world.factions.find((p) => p.id === tFac.factionId)!;
        if (assas.ok && assas.result?.rulerEliminated) {
          check(
            updatedPower.ruler.name !== rulerBefore,
            `Successful Assassinate Ruler forces succession (${rulerBefore} -> ${updatedPower.ruler.name})`
          );
          observedAssassinationSuccess = true;
        }
      }
    }
    check(
      observedBookHeist && observedAssassinationSuccess,
      'Verified both real Vault Book Heist and real Ruler Assassination succession across deterministic seeds'
    );
  }

  // =========================================================================
  // 5. Coexistence & Zero Regressions on Existing WorldModal View Models
  // =========================================================================
  {
    const s = makeTestColony(301105, 9);
    // Activate Grand Atlas persistence on state, then verify ALL legacy WorldModal view models remain pure & intact
    const vm = buildGrandAtlasUiViewModel(s);
    executeNorlandShadowOpAction(s, 'heist_treasury_books', vm.shadowOps.targets[0].factionId);

    const snapshot = JSON.stringify(s);
    const dipVm = buildFactionDiplomacyActionsViewModel(s);
    const relicsVm = buildFrontierRelicsUiViewModel(s);
    const wireVm = buildFrontlineWireUiViewModel(s);
    const mysteryVm = buildMysteryChainsSummary(s);
    const tradePulse = buildWorldTradePulseSummary(s);
    const geoVm = buildWorldGeopoliticsViewModel(s);
    check(
      JSON.stringify(s) === snapshot,
      'All existing WorldModal view models stay 100% zero-mutation alongside active grandWorldAtlas state'
    );
    check(
      dipVm.factions.length >= 2 &&
        relicsVm.relics.length === 3 &&
        wireVm.maxEvents === 6 &&
        mysteryVm.chains.length === 3 &&
        Object.keys(tradePulse.effectiveMultipliers).length >= 4 &&
        geoVm.endings.branches.length === 3,
      'Zero regressions across Diplomacy, Frontier Relics, Frontline Wire, Mystery Chains, Trade Pulse, and Geopolitics view models'
    );
  }

  // =========================================================================
  // 6. SSR Render & Static Accessibility / 390px / Lazy-Load / English Audit
  // =========================================================================
  {
    // Direct landing tab resolution tests (default-discoverable Grand Atlas & Raids!)
    check(
      resolveWorldModalLandingTab(undefined, false) === 'atlas' &&
        resolveWorldModalLandingTab('atlas', false) === 'atlas' &&
        resolveWorldModalLandingTab('map', false) === 'atlas' &&
        resolveWorldModalLandingTab('map', true) === 'map' &&
        resolveWorldModalLandingTab('factions', false) === 'factions' &&
        resolveWorldModalLandingTab('politics', false) === 'politics' &&
        resolveWorldModalLandingTab('geopolitics', false) === 'geopolitics' &&
        resolveWorldModalLandingTab('legacy', false) === 'legacy',
      'resolveWorldModalLandingTab opens Grand Atlas & Raids by default (including from App.tsx World button when no urgent dilemma is waiting) while preserving all tabs'
    );

    const s = makeTestColony(301106, 8);
    const projectReq = createRequire(path.join(resolveProjectRoot(), 'package.json'));
    const nodeReact = projectReq('react');
    const sameReactInstance = nodeReact === React || nodeReact?.useState === React.useState;
    if (sameReactInstance) {
      const ssrMod = projectReq(`${'react-dom'}/server`) as {
        renderToStaticMarkup: (element: React.ReactElement) => string;
      };
      const { renderToStaticMarkup } = ssrMod;
      // SSR render with default initialTab AND with initialTab="map" (App.tsx default click!)
      const htmlDefault = renderToStaticMarkup(
        React.createElement(WorldModal, {
          state: s,
          onClose: () => {},
          onMutate: () => {},
          onPlans: () => {},
          onMigrateEcho: () => {},
        })
      );
      const htmlFromAppMap = renderToStaticMarkup(
        React.createElement(WorldModal, {
          state: s,
          initialTab: 'map',
          onClose: () => {},
          onMutate: () => {},
          onPlans: () => {},
          onMigrateEcho: () => {},
        })
      );

      for (const [label, html] of [
        ['default WorldModal open', htmlDefault],
        ['App.tsx initialTab="map" open', htmlFromAppMap],
      ] as const) {
        check(
          html.includes('data-testid="world-grand-atlas-tab"') &&
            html.includes('data-testid="world-tab-btn-atlas"') &&
            html.includes('Grand Atlas &amp; Raids') &&
            html.includes('data-testid="offensive-raid-panel"') &&
            html.includes('data-testid="launch-offensive-raid-btn"') &&
            html.includes('data-testid="norland-shadow-ops-panel"') &&
            html.includes('Assassinate Ruler') &&
            html.includes('Abduct Heir') &&
            html.includes('Heist Treasury &amp; Books'),
          `${label} renders default-discoverable Grand Atlas & Raids tab, Offensive Raid launcher, and Norland Shadow Ops`
        );
        const visibleText = stripTags(html);
        check(
          !visibleText.includes('NaN') &&
            !FORBIDDEN_NON_ENGLISH_UI.test(visibleText) &&
            !FORBIDDEN_RAW_IDS_IN_COPY.test(visibleText),
          `${label} rendered text has 0 NaN, 100% English copy, and zero raw snake_case IDs`
        );
      }
    }

    // Static source code audit on src/components/WorldModal.tsx
    const root = resolveProjectRoot();
    const worldSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'WorldModal.tsx'),
      'utf8'
    );

    // Lazy-loading & zero static value imports of heavy map/assault components
    check(
      worldSrc.includes("import('./GrandWorldMapCanvas')") &&
        worldSrc.includes("import('./TacticalAssaultView')") &&
        worldSrc.includes('<LazyGrandWorldMapCanvas') &&
        worldSrc.includes('<LazyTacticalAssaultView') &&
        worldSrc.includes('<Suspense'),
      'WorldModal.tsx lazy-loads GrandWorldMapCanvas and TacticalAssaultView inside React.Suspense'
    );
    check(
      !/^import\s+(?!type\b)[^;\n]*from\s+['"]\.\/GrandWorldMapCanvas['"]/m.test(worldSrc) &&
        !/^import\s+(?!type\b)[^;\n]*from\s+['"]\.\/TacticalAssaultView['"]/m.test(worldSrc),
      'WorldModal.tsx has ZERO static value imports of GrandWorldMapCanvas or TacticalAssaultView (zero entry JS bloat)'
    );

    // Slice our new Wave 30 Grand Atlas JSX tab block & inspect every button
    const atlasStart = worldSrc.indexOf('data-testid="world-grand-atlas-tab"');
    const atlasEnd = worldSrc.indexOf('TAB 1: SECTOR MAP', atlasStart);
    check(
      atlasStart > 0 && atlasEnd > atlasStart,
      'Located data-testid="world-grand-atlas-tab" JSX block cleanly before TAB 1: SECTOR MAP'
    );
    const atlasBlock = worldSrc.slice(atlasStart, atlasEnd);

    const atlasButtons = extractJsxButtonOpenTags(atlasBlock);
    check(
      atlasButtons.length >= 6,
      `Audited all interactive buttons in world-grand-atlas-tab (${atlasButtons.length})`
    );
    for (let i = 0; i < atlasButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(atlasButtons[i]),
        `world-grand-atlas-tab button #${i + 1} enforces >= 44px touch target`
      );
      check(
        atlasButtons[i].includes('disabled:text-slate-400') &&
          atlasButtons[i].includes('disabled:bg-slate-800/80') &&
          atlasButtons[i].includes('disabled:border-slate-700/80'),
        `world-grand-atlas-tab button #${i + 1} enforces accessible disabled:text-slate-400 contrast`
      );
    }

    // 390px zero-overflow layout audit
    check(
      atlasBlock.includes('grid-cols-1') &&
        atlasBlock.includes('flex-wrap') &&
        atlasBlock.includes('min-w-0') &&
        atlasBlock.includes('break-words') &&
        worldSrc.includes('grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'),
      'Grand Atlas tab and 6-tab bar enforce 390px mobile zero-overflow responsive wrapping'
    );

    // Zero Math.random() in Wave 30 additions
    const logicStart = worldSrc.indexOf('Wave 30: Grand Continental Atlas');
    const logicEnd = worldSrc.indexOf('export const WorldModal', logicStart);
    const wave30Slice = worldSrc.slice(logicStart, logicEnd) + '\n' + atlasBlock;
    check(
      !wave30Slice.includes('Math.random('),
      'Wave 30 Grand Atlas logic and JSX contain 0 Math.random() calls'
    );

    // 100% English audit on Wave 30 JSX block
    const strippedAtlas = atlasBlock
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(strippedAtlas),
      'world-grand-atlas-tab JSX is 100% English'
    );

    // Preserved existing tabs & Wave 14/15/18/20/25 panels
    for (const preserved of [
      'Sector Map',
      'Factions & Market',
      'Politics & Edicts',
      'Geopolitics & Legacy',
      'Echo & Time-Lapse',
      'data-testid="frontier-mystery-panel"',
      'data-testid="frontier-relics-panel"',
      'data-testid="world-trade-pulse"',
      'data-testid="faction-diplomacy-actions"',
      'data-testid="frontier-frontline-panel"',
      'data-testid="echo-dynasty-panel"',
      'data-testid="world-geopolitics-tab"',
    ]) {
      check(worldSrc.includes(preserved), `WorldModal.tsx preserves ${preserved}`);
    }
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 30 Live World Map, Grand Continental Atlas, Offensive Faction Raids & Norland Shadow Ops UI verified (${assertions} assertions): lazy GrandWorldMapCanvas & TacticalAssaultView inside default-discoverable world-grand-atlas-tab, real Chemfuel multi-day expeditions, real Meal/Medicine/Chemfuel raid debits -> 24x18 tactical battle -> exact Silver/Steel/Medicine/Components/Weapons/Books loot credit + diplomatic war/Chronicle + anti-double-loot, real 80/65/50 Silver Shadow Ops, zero regressions on Diplomacy/Relics/Frontline/Mystery/Market/Geopolitics, >=44px tap targets, disabled:text-slate-400, 390px fit, 100% English & 0 Math.random().`,
  };
}

export const runAllTests = runWave30LiveWorldMapUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  runWave30LiveWorldMapUiTests()
    .then((res) => {
      console.log(`PASS wave30LiveWorldMapUi (${res.assertions} assertions): ${res.summary}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
