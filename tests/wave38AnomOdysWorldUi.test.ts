import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave38AnomalyOdysseyViewModel,
  launchWave38OdysseyExpeditionAction,
  WorldModal,
} from '../src/components/WorldModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ANOMALY_ENTITY_IDS,
  awakenVoidMonolith,
  buildContainmentCell,
  buildDarkStudyBench,
  captureAnomalyEntity,
  createInitialAnomalyOdysseyState,
  GRAVSHIP_MODULE_IDS,
  installCellAttachment,
  installOrUpgradeGravshipModule,
  ODYSSEY_LANDMARK_IDS,
  refuelGravship,
  studyContainedAnomaly,
  type AnomalyOdysseyState,
  type ColonyResourceMap,
} from '../src/game/systems/anomalyOdysseyFrontier';
import type { GameState } from '../src/game/types';

type StateWithLivingAnomalyOdyssey = GameState & {
  livingExpansion?: {
    anomalyOdyssey?: AnomalyOdysseyState;
    [key: string]: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:sightstealer|shambler_pack|metalhorror|obelisk_shard|containment_cell|bioferrite_harvester|electric_inhibitor|dark_study_bench|bioferrite_shaping|containment_reinforcement|void_provocation|grav_void_shielding|gravcore|chemfuel_tank|crew_cabins|sunken_mech_vault|glacial_reliquary|volcanic_bioferrite_vent|sky_dock_derelict|archon_observatory|rough_return|aborted_damaged|escape_breach|power_loss_alarm)\b/;

function makeTestColony(
  seed = 380201,
  day = 18,
  opts?: { powered?: boolean }
): StateWithLivingAnomalyOdyssey {
  const s = runWithClock({ rng: seed, sequence: 3802, remainder: 0 }, () =>
    createInitialGameState(
      'Obsidian Watch',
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
  ) as StateWithLivingAnomalyOdyssey;
  s.day = day;
  s.hour = 12;
  s.gameTime = day * SECONDS_PER_DAY;
  s.weather = { type: 'clear', endsAt: (day + 2) * SECONDS_PER_DAY };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  while (s.pawns.length < 5 && s.pawns.length > 0) {
    const base = s.pawns[0];
    s.pawns.push({
      ...base,
      id: `colonist-extra-${s.pawns.length + 1}`,
      name: `Voyager ${s.pawns.length + 1}`,
      skills: { ...base.skills },
      needs: { ...base.needs },
    });
  }
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp || 100;
    p.skills.shooting = Math.max(9, p.skills.shooting);
    p.skills.melee = Math.max(8, p.skills.melee);
    p.skills.intellectual = Math.max(8, p.skills.intellectual);
  }
  Object.assign(s.resources, {
    wood: 400,
    stone: 400,
    steel: 600,
    raw_food: 80,
    meal: 220,
    medicine: 40,
    silver: 1200,
    component: 30,
    chemfuel: 600,
  });
  (s.resources as unknown as Record<string, number>).bioferrite = 48;
  (s.resources as unknown as Record<string, number>).plasteel = 180;

  if (opts?.powered !== false && Array.isArray(s.tiles) && s.tiles.length > 0) {
    let placed = false;
    for (let y = 2; y < s.tiles.length && !placed; y += 1) {
      const row = s.tiles[y];
      if (!Array.isArray(row)) continue;
      for (let x = 2; x < row.length && !placed; x += 1) {
        const tile = row[x];
        if (tile && !tile.structure && tile.terrain !== 'water') {
          tile.structure = {
            type: 'wood_generator',
            hp: 200,
            maxHp: 200,
            built: true,
            workLeft: 0,
            fuelLevel: 1,
          };
          placed = true;
        }
      }
    }
  }
  markGridDirty(s);
  return s;
}

function makeRichAnomalyOdysseyState(seed = 380255, day = 18): AnomalyOdysseyState {
  let st = createInitialAnomalyOdysseyState({ seed, day });
  let res: ColonyResourceMap = {
    wood: 1000,
    stone: 1000,
    steel: 4000,
    plasteel: 1200,
    component: 120,
    chemfuel: 1500,
    bioferrite: 400,
    meal: 300,
    medicine: 80,
    silver: 2000,
  };
  const techs = ['electricity', 'fabrication', 'transport_pods'] as const;

  // Awaken Monolith 0 -> 1
  const aw1 = awakenVoidMonolith(st, { resources: res, researcherName: 'Dr. Vance' });
  if (aw1.ok) {
    st = aw1.state;
    res = aw1.resources;
  }

  // Build Dark Study Bench + 4 Containment Cells
  const bench = buildDarkStudyBench(st, { resources: res, unlockedTechs: techs });
  if (bench.ok) {
    st = bench.state;
    res = bench.resources;
  }

  const cellUids: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    const cellRes = buildContainmentCell(st, {
      x: 10 + i * 2,
      y: 12,
      resources: res,
      unlockedTechs: techs,
    });
    if (cellRes.ok && cellRes.cellUid) {
      st = cellRes.state;
      res = cellRes.resources;
      cellUids.push(cellRes.cellUid);
      const inh = installCellAttachment(st, {
        cellUid: cellRes.cellUid,
        attachment: 'electric_inhibitor',
        resources: res,
        unlockedTechs: techs,
      });
      if (inh.ok) {
        st = inh.state;
        res = inh.resources;
      }
      const harv = installCellAttachment(st, {
        cellUid: cellRes.cellUid,
        attachment: 'bioferrite_harvester',
        resources: res,
        unlockedTechs: techs,
      });
      if (harv.ok) {
        st = harv.state;
        res = harv.resources;
      }
    }
  }

  // Capture Tier 1 entities and study to reach Monolith Level 2
  const cap1 = captureAnomalyEntity(st, {
    cellUid: cellUids[0],
    entityId: 'sightstealer',
    resources: res,
  });
  if (cap1.ok) {
    st = cap1.state;
    res = cap1.resources;
  }
  const cap2 = captureAnomalyEntity(st, {
    cellUid: cellUids[1],
    entityId: 'shambler_pack',
    resources: res,
  });
  if (cap2.ok) {
    st = cap2.state;
    res = cap2.resources;
  }

  // Study across 3 days to unlock Level 2
  for (let sIdx = 0; sIdx < 3; sIdx += 1) {
    st = { ...st, day: day - 3 + sIdx };
    const stRes = studyContainedAnomaly(st, {
      cellUid: cellUids[0],
      researcherName: 'Dr. Vance',
      researcherSkill: 14,
      gridPowered: true,
    });
    if (stRes.ok) st = stRes.state;
  }
  st = { ...st, day };

  const aw2 = awakenVoidMonolith(st, { resources: res, researcherName: 'Dr. Vance' });
  if (aw2.ok) {
    st = aw2.state;
    res = aw2.resources;
  }

  // Capture Tier 2 entities (metalhorror & obelisk_shard)
  const cap3 = captureAnomalyEntity(st, {
    cellUid: cellUids[2],
    entityId: 'metalhorror',
    resources: res,
  });
  if (cap3.ok) {
    st = cap3.state;
    res = cap3.resources;
  }
  const cap4 = captureAnomalyEntity(st, {
    cellUid: cellUids[3],
    entityId: 'obelisk_shard',
    resources: res,
  });
  if (cap4.ok) {
    st = cap4.state;
    res = cap4.resources;
  }

  // Upgrade all 4 Gravship modules to Tier 3 so all 5 Landmarks are reachable
  for (const modId of GRAVSHIP_MODULE_IDS) {
    for (let tier = 1; tier <= 3; tier += 1) {
      const modRes = installOrUpgradeGravshipModule(st, {
        moduleId: modId,
        resources: res,
        unlockedTechs: techs,
      });
      if (modRes.ok) {
        st = modRes.state;
        res = modRes.resources;
      }
    }
  }

  // Refuel tank to 550 Chemfuel
  const fuelRes = refuelGravship(st, { amountChemfuel: 550, resources: res });
  if (fuelRes.ok) {
    st = fuelRes.state;
    res = fuelRes.resources;
  }

  return st;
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
        braceDepth += 1;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos += 1;
        break;
      }
      pos += 1;
    }
    idx = pos;
  }
  return tags;
}

export async function runWave38AnomOdysWorldUiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`[wave38AnomOdysWorldUi] Assertion failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Pure Zero-Mutation & Deterministic View Model (Fresh + Sparse Saves)
  // =========================================================================
  {
    const fresh = makeTestColony(380201, 14, { powered: true });
    const beforeFresh = JSON.stringify(fresh);
    const vm1 = buildWave38AnomalyOdysseyViewModel(fresh);
    const vm2 = buildWave38AnomalyOdysseyViewModel(fresh);
    const afterFresh = JSON.stringify(fresh);

    check(
      beforeFresh === afterFresh,
      'buildWave38AnomalyOdysseyViewModel performs ZERO mutations on fresh GameState'
    );
    check(
      JSON.stringify(vm1) === JSON.stringify(vm2),
      'buildWave38AnomalyOdysseyViewModel is 100% deterministic across repeated calls'
    );
    check(
      vm1.monolith.level === 0 &&
        vm1.monolith.maxLevel === 3 &&
        vm1.entityRoster.length === ANOMALY_ENTITY_IDS.length &&
        vm1.gravship.modules.length === GRAVSHIP_MODULE_IDS.length &&
        vm1.landmarks.length === ODYSSEY_LANDMARK_IDS.length &&
        vm1.gravship.launchReady === false &&
        vm1.landmarks.every((l) => l.canLaunch === false && Boolean(l.disabledReason)),
      'Fresh save defaults to Dormant Monolith Level 0/3, all 4 Anomaly specs, all 4 Gravship modules, and all 5 Landmarks gated cleanly'
    );

    // Sparse / legacy save resilience
    const sparse = {
      colonyName: 'Legacy Outpost',
      day: 7,
      gameTime: 700,
    } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseVm = buildWave38AnomalyOdysseyViewModel(sparse);
    check(
      JSON.stringify(sparse) === sparseBefore &&
        sparseVm.landmarks.length === 5 &&
        sparseVm.gravship.modules.length === 4 &&
        !JSON.stringify(sparseVm).includes('NaN'),
      'Sparse legacy save resolves safely with zero mutations and zero NaN'
    );
  }

  // =========================================================================
  // 2. Populated Anomaly Containment, Void Monolith & Blackout Warning Spike
  // =========================================================================
  {
    const poweredColony = makeTestColony(380202, 18, { powered: true });
    poweredColony.livingExpansion = {
      anomalyOdyssey: makeRichAnomalyOdysseyState(380255, 18),
    };
    const beforeRich = JSON.stringify(poweredColony);
    const poweredVm = buildWave38AnomalyOdysseyViewModel(poweredColony);
    check(
      JSON.stringify(poweredColony) === beforeRich,
      'buildWave38AnomalyOdysseyViewModel performs ZERO mutations on populated Anomaly/Odyssey state'
    );
    check(
      poweredVm.monolith.level === 2 &&
        poweredVm.containedCount === 4 &&
        poweredVm.gridPowered === true &&
        poweredVm.blackoutWarning === false &&
        poweredVm.blackoutBannerText === null &&
        poweredVm.totals.bioferriteStock === 48 &&
        poweredVm.totals.expectedBioferritePerDay > 0 &&
        poweredVm.totals.totalDarkResearchEarned > 0 &&
        poweredVm.cells.every((c) => c.effectiveContainmentStrength > 0 && !c.powerLossSpiked),
      'Powered Anomaly Containment reports Monolith Level 2, all 4 contained Anomalies, Bioferrite & Dark Research totals, and zero blackout spike'
    );

    const containedIds = new Set(poweredVm.cells.map((c) => c.entityId));
    for (const id of ANOMALY_ENTITY_IDS) {
      check(
        containedIds.has(id),
        `Contained cell roster includes canonical Anomaly entity ${id}`
      );
    }

    // Trigger Solar Flare Blackout and confirm Containment drop + Escape Risk spike
    const blackoutColony = makeTestColony(380202, 18, { powered: true });
    blackoutColony.livingExpansion = {
      anomalyOdyssey: makeRichAnomalyOdysseyState(380255, 18),
    };
    blackoutColony.weather = { type: 'solar_flare', endsAt: 19 * SECONDS_PER_DAY };
    const blackoutVm = buildWave38AnomalyOdysseyViewModel(blackoutColony);

    check(
      blackoutVm.gridPowered === false &&
        blackoutVm.blackoutWarning === true &&
        typeof blackoutVm.blackoutBannerText === 'string' &&
        blackoutVm.blackoutBannerText.includes('Power Blackout Active') &&
        blackoutVm.cells.every((c) => c.powerLossSpiked === true) &&
        blackoutVm.cells[0].effectiveContainmentStrength <
          poweredVm.cells[0].effectiveContainmentStrength &&
        blackoutVm.cells[0].dailyEscapeRiskPct > poweredVm.cells[0].dailyEscapeRiskPct,
      'Blackout triggers high-contrast Blackout Warning, slashes Containment Strength, and spikes daily Escape Risk'
    );
  }

  // =========================================================================
  // 3. Modular Gravship Readiness & 1-Tap Paid Launch for all 5 Landmarks
  // =========================================================================
  {
    // Unbuilt Gravship blocks launch with zero mutation
    const unbuilt = makeTestColony(380203, 18, { powered: true });
    const unbuiltBefore = JSON.stringify(unbuilt);
    const blockedRes = launchWave38OdysseyExpeditionAction(unbuilt, 'sunken_mech_vault');
    check(
      blockedRes.ok === false && JSON.stringify(unbuilt) === unbuiltBefore,
      'Unbuilt Gravship blocks launch with zero state or resource mutation'
    );

    // Fully upgraded Tier 3 Gravship can launch to all 5 Odyssey Landmarks with exact paid debits
    for (const landmarkId of ODYSSEY_LANDMARK_IDS) {
      const s = makeTestColony(380210, 18, { powered: true });
      s.livingExpansion = {
        anomalyOdyssey: makeRichAnomalyOdysseyState(380255, 18),
      };
      const vmBefore = buildWave38AnomalyOdysseyViewModel(s);
      const lmVm = vmBefore.landmarks.find((l) => l.id === landmarkId)!;
      check(
        vmBefore.gravship.launchReady === true &&
          vmBefore.gravship.modules.every((m) => m.tier === 3 && m.ready) &&
          lmVm.canLaunch === true,
        `Tier 3 Gravship is ready to launch 1-tap paid expedition to ${landmarkId}`
      );

      const fuelBefore = s.livingExpansion.anomalyOdyssey!.gravship.fuelChemfuel;
      const mealsBefore = s.resources.meal;
      const medBefore = s.resources.medicine;

      const launchRes = launchWave38OdysseyExpeditionAction(s, landmarkId);
      const vmAfter = buildWave38AnomalyOdysseyViewModel(s);
      const fuelAfter = s.livingExpansion.anomalyOdyssey!.gravship.fuelChemfuel;

      check(
        launchRes.ok === true &&
          vmAfter.gravship.activeExpedition !== null &&
          vmAfter.gravship.activeExpedition.landmarkId === landmarkId &&
          Math.abs(fuelBefore - fuelAfter - lmVm.chemfuelCost) < 0.05 &&
          s.resources.meal === mealsBefore - lmVm.mealsCost &&
          s.resources.medicine === medBefore - lmVm.medicineCost &&
          (s.eventHistory?.length ?? 0) >= 1 &&
          vmAfter.landmarks.every((l) => l.canLaunch === false),
        `1-tap launch to ${landmarkId} strictly deducts Chemfuel, Meals, and Medicine, logs Chronicle, and locks duplicate launches`
      );
    }

    // Insufficient Meals blocks paid launch with clear shortfall and zero debit
    const hungry = makeTestColony(380220, 18, { powered: true });
    hungry.livingExpansion = {
      anomalyOdyssey: makeRichAnomalyOdysseyState(380255, 18),
    };
    hungry.resources.meal = 2;
    const hungryVm = buildWave38AnomalyOdysseyViewModel(hungry);
    const vaultLm = hungryVm.landmarks.find((l) => l.id === 'sunken_mech_vault')!;
    const failHungry = launchWave38OdysseyExpeditionAction(hungry, 'sunken_mech_vault');
    check(
      vaultLm.canLaunch === false &&
        Boolean(vaultLm.disabledReason?.includes('Meals')) &&
        failHungry.ok === false &&
        hungry.resources.meal === 2,
      'Insufficient Meals disables paid Gravship launch with clear shortfall reason and zero debit'
    );
  }

  // =========================================================================
  // 4. SSR Render via react-dom/server.browser (0 Mutation, 100% English, 0 snake_case)
  // =========================================================================
  {
    const s = makeTestColony(380230, 18, { powered: true });
    s.livingExpansion = {
      anomalyOdyssey: makeRichAnomalyOdysseyState(380255, 18),
    };
    s.weather = { type: 'solar_flare', endsAt: 19 * SECONDS_PER_DAY };

    const beforeRender = JSON.stringify(s);
    const html = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: s,
        onClose: () => {},
        onMutate: () => {},
        onPlans: () => {},
        onMigrateEcho: () => {},
      })
    );
    const afterRender = JSON.stringify(s);
    const visibleText = stripTags(html);

    check(
      beforeRender === afterRender,
      'SSR rendering WorldModal with Wave 38 Anomaly & Odyssey panel performs ZERO mutations on GameState'
    );
    check(
      html.includes('data-testid="wave38-anomaly-odyssey-panel"') &&
        html.includes('data-testid="wave38-monolith-status"') &&
        html.includes('data-testid="wave38-blackout-warning"') &&
        html.includes('data-testid="wave38-bioferrite-dark-totals"') &&
        html.includes('data-testid="wave38-containment-section"') &&
        html.includes('data-testid="wave38-anomaly-roster"') &&
        html.includes('data-testid="wave38-gravship-section"') &&
        html.includes('data-testid="wave38-landmarks-section"') &&
        html.includes('data-testid="wave38-gravship-module-gravcore"') &&
        html.includes('data-testid="wave38-gravship-module-thrusters"') &&
        html.includes('data-testid="wave38-gravship-module-chemfuel_tank"') &&
        html.includes('data-testid="wave38-gravship-module-crew_cabins"') &&
        html.includes('data-testid="wave38-launch-landmark-sunken_mech_vault"') &&
        html.includes('data-testid="wave38-launch-landmark-glacial_reliquary"') &&
        html.includes('data-testid="wave38-launch-landmark-volcanic_bioferrite_vent"') &&
        html.includes('data-testid="wave38-launch-landmark-sky_dock_derelict"') &&
        html.includes('data-testid="wave38-launch-landmark-archon_observatory"'),
      'SSR render includes all Wave 38 Anomaly Containment, Blackout Warning, Modular Gravship, and 5 Odyssey Landmark hooks'
    );
    check(
      visibleText.includes('Odyssey Gravship Expeditions') &&
        visibleText.includes('Void Monolith Level 2/3') &&
        visibleText.includes('Power Blackout Active') &&
        visibleText.includes('Sightstealer') &&
        visibleText.includes('Shambler Pack') &&
        visibleText.includes('Metalhorror') &&
        visibleText.includes('Obelisk Shard') &&
        visibleText.includes('Gravcore Drive') &&
        visibleText.includes('Grav-Thruster Array') &&
        visibleText.includes('Pressurized Chemfuel Tank') &&
        visibleText.includes('Pressurized Crew Cabins') &&
        visibleText.includes('Sunken Mech Vault') &&
        visibleText.includes('Glacial Reliquary') &&
        visibleText.includes('Volcanic Bioferrite Vent') &&
        visibleText.includes('Sky-Dock Derelict') &&
        visibleText.includes('Archon Observatory'),
      'SSR visible copy displays all 4 Anomalies, 4 Gravship Modules, 5 Odyssey Landmarks, Monolith Level, and Blackout Warning in plain English'
    );
    check(
      !visibleText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(visibleText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(visibleText),
      'SSR rendered Wave 38 UI has 0 NaN, 100% English copy, and ZERO raw snake_case IDs'
    );
  }

  // =========================================================================
  // 5. Static Source Audit (Mobile 390x844 / 844x390, >=44px Tap Targets,
  //    disabled:text-slate-400, Direct anomalyOdysseyFrontier Import, 0 Math.random)
  // =========================================================================
  {
    const worldModalPath = path.resolve(process.cwd(), 'src/components/WorldModal.tsx');
    const worldSrc = fs.readFileSync(worldModalPath, 'utf8');

    check(
      worldSrc.includes("from '../game/systems/anomalyOdysseyFrontier'") &&
        !worldSrc.includes('liveRuntimeBridge'),
      'WorldModal.tsx imports pure helpers directly from ../game/systems/anomalyOdysseyFrontier without liveRuntimeBridge dependency'
    );

    const panelStart = worldSrc.indexOf('data-testid="wave38-anomaly-odyssey-panel"');
    const panelEnd = worldSrc.indexOf('TAB 1: SECTOR MAP', panelStart);
    check(
      panelStart > 0 && panelEnd > panelStart,
      'Located data-testid="wave38-anomaly-odyssey-panel" JSX block cleanly'
    );
    const panelBlock = worldSrc.slice(panelStart, panelEnd);

    check(
      panelBlock.includes('flex-col sm:flex-row') &&
        panelBlock.includes('min-w-0') &&
        panelBlock.includes('break-words') &&
        panelBlock.includes('grid-cols-1'),
      'Wave 38 panel enforces flex-col sm:flex-row headers and 390x844 / 844x390 zero-overflow layout'
    );

    const buttons = extractJsxButtonOpenTags(panelBlock);
    check(
      buttons.length >= 1,
      `Audited all interactive buttons in wave38-anomaly-odyssey-panel (${buttons.length})`
    );
    for (let i = 0; i < buttons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `wave38-anomaly-odyssey-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        buttons[i].includes('disabled:text-slate-400') &&
          buttons[i].includes('disabled:bg-slate-800/80') &&
          buttons[i].includes('disabled:border-slate-700/80'),
        `wave38-anomaly-odyssey-panel button #${i + 1} enforces accessible disabled:text-slate-400 contrast`
      );
    }

    const logicStart = worldSrc.indexOf('Wave 38 Track 2: Odyssey Gravship Expeditions');
    const logicEnd = worldSrc.indexOf('export const WorldModal', logicStart);
    const wave38Logic = worldSrc.slice(logicStart, logicEnd);
    check(
      logicStart > 0 &&
        logicEnd > logicStart &&
        !wave38Logic.includes('Math.random(') &&
        !panelBlock.includes('Math.random('),
      'Wave 38 Anomaly & Odyssey logic and JSX contain 0 Math.random() calls'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 38 Track 2 Odyssey Gravship Expeditions & Anomaly Containment UI verified (${assertions} assertions): pure zero-mutation buildWave38AnomalyOdysseyViewModel, Void Monolith 0->3, all 4 Anomalies with Containment Strength vs Escape Risk + Blackout warning spike, Bioferrite & Dark Research totals, 4-module Gravship tier readiness, 1-tap paid Launch actions for all 5 Odyssey Landmarks, SSR via react-dom/server.browser, mobile flex-col sm:flex-row headers, >=44px tap targets, disabled:text-slate-400, 100% English & 0 raw snake_case IDs.`,
  };
}

export const runAllTests = runWave38AnomOdysWorldUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave38AnomOdysWorldUi.test.ts')
) {
  runWave38AnomOdysWorldUiTests()
    .then((res) => {
      console.log(`PASS wave38AnomOdysWorldUi (${res.assertions} assertions): ${res.summary}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
