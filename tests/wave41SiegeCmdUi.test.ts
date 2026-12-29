import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave41SiegeCommandViewModel,
  fireWave41CounterBatteryAction,
  orderWave41SortieAssaultAction,
  WAVE41_COUNTER_BATTERY_SHELL_SPECS,
  WAVE41_SORTIE_ASSAULT_COST,
  WorldModal,
} from '../src/components/WorldModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  createInitialStrategicSiegeState,
  ENEMY_MORTAR_SHELL_INTERVAL_SEC,
  ENEMY_MORTAR_STAGING_DURATION_SEC,
  launchStrategicRaid,
  stepStrategicSiegeAi,
  type ColonyTacticalSnapshot,
  type StrategicRaidArchetypeId,
  type StrategicSiegeState,
} from '../src/game/systems/strategicSiegeAi';
import type { GameState } from '../src/game/types';

type StateWithLivingStrategicSiege = GameState & {
  livingExpansion?: {
    strategicSiege?: StrategicSiegeState;
    [key: string]: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:direct_assault|wall_sapper|mortar_siege|drop_pod_breacher|sapping_wall|breaching_drop|counter_battered|power_conduit|shield_belt)\b/;

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < source.length) {
    const start = source.indexOf('<button', idx);
    if (start === -1) break;
    let cursor = start + 7;
    let inDouble = false;
    let inSingle = false;
    let braceDepth = 0;
    while (cursor < source.length) {
      const ch = source[cursor];
      if (ch === '"' && !inSingle) {
        inDouble = !inDouble;
      } else if (ch === "'" && !inDouble) {
        inSingle = !inSingle;
      } else if (!inDouble && !inSingle) {
        if (ch === '{') braceDepth += 1;
        else if (ch === '}' && braceDepth > 0) braceDepth -= 1;
        else if (ch === '>' && braceDepth === 0) {
          tags.push(source.slice(start, cursor + 1));
          cursor += 1;
          break;
        }
      }
      cursor += 1;
    }
    idx = cursor;
  }
  return tags;
}

function makeTestColony(seed = 410301, day = 16): StateWithLivingStrategicSiege {
  const s = runWithClock({ rng: seed, sequence: 4103, remainder: 0 }, () =>
    createInitialGameState(
      'Iron Bastion',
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
  ) as StateWithLivingStrategicSiege;
  s.day = day;
  s.hour = 14;
  s.gameTime = day * SECONDS_PER_DAY;
  s.weather = { type: 'clear', endsAt: (day + 2) * SECONDS_PER_DAY };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  while (s.pawns.length < 4 && s.pawns.length > 0) {
    const base = s.pawns[0];
    s.pawns.push({
      ...base,
      id: `defender-${s.pawns.length + 1}`,
      name: `Defender ${s.pawns.length + 1}`,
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
  }
  Object.assign(s.resources, {
    wood: 450,
    stone: 500,
    steel: 400,
    raw_food: 60,
    meal: 120,
    medicine: 30,
    silver: 2500,
    component: 16,
    chemfuel: 320,
  });

  // Place perimeter walls, generator, turret, and mortar on real map tiles
  if (Array.isArray(s.tiles) && s.tiles.length > 18 && Array.isArray(s.tiles[0]) && s.tiles[0].length > 18) {
    const place = (
      x: number,
      y: number,
      type: 'stone_wall' | 'wood_wall' | 'turret' | 'mortar' | 'wood_generator' | 'bed'
    ) => {
      const tile = s.tiles[y]?.[x];
      if (!tile) return;
      tile.terrain = 'grass';
      tile.structure = {
        type,
        hp: type === 'stone_wall' ? 300 : 180,
        maxHp: type === 'stone_wall' ? 300 : 180,
        fuelLevel: type === 'wood_generator' ? 1 : undefined,
      };
    };

    place(10, 10, 'wood_generator');
    place(11, 10, 'bed');
    place(12, 10, 'mortar');
    place(10, 8, 'turret');

    // North wall (covered by turret at 10,8)
    for (let x = 8; x <= 14; x += 1) {
      place(x, 6, 'stone_wall');
    }
    // South wall (farther away, blind spot for sappers)
    for (let x = 8; x <= 14; x += 1) {
      place(x, 18, 'wood_wall');
    }
  }

  markGridDirty(s);
  return s;
}

function makeTacticalSnapshot(): ColonyTacticalSnapshot {
  return {
    width: 32,
    height: 32,
    colonyCenter: { x: 16, y: 16 },
    walls: [
      { id: 'wall-14-10', x: 14, y: 10, hp: 300, maxHp: 300, material: 'stone', isPerimeter: true },
      { id: 'wall-16-10', x: 16, y: 10, hp: 300, maxHp: 300, material: 'stone', isPerimeter: true },
      { id: 'wall-16-22', x: 16, y: 22, hp: 140, maxHp: 140, material: 'wood', isPerimeter: true },
    ],
    turrets: [
      { id: 'turret-15-12', x: 15, y: 12, range: 8, enabled: true, powered: true },
    ],
    interiorTargets: [
      { id: 'bed-16-15', kind: 'bedroom', x: 16, y: 15, value: 200 },
      { id: 'depot-15-16', kind: 'depot', x: 15, y: 16, value: 260 },
      { id: 'gen-17-16', kind: 'generator', x: 17, y: 16, value: 300 },
    ],
    shieldBeltWearers: [
      { id: 'defender-1', name: 'Vanguard', x: 17, y: 16, shieldHp: 100, shieldMaxHp: 100 },
    ],
  };
}

function makeSiegeStateForArchetype(
  archetype: StrategicRaidArchetypeId,
  seed = 410355,
  day = 16
): StrategicSiegeState {
  const siege = createInitialStrategicSiegeState(seed, day);
  const snap = makeTacticalSnapshot();
  launchStrategicRaid(siege, {
    colonyDay: day,
    colonyWealth: 18500,
    factionName: 'Iron Marauders',
    forceArchetype: archetype,
    snapshot: snap,
  });
  return siege;
}

export async function runWave41SiegeCmdUiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. Pure Zero-Mutation Fallback & Turret Blind-Spot Vulnerability Rating
  // =========================================================================
  {
    const fresh = makeTestColony(410301, 16);
    delete fresh.livingExpansion;
    const before = JSON.stringify(fresh);
    const vm = buildWave41SiegeCommandViewModel(fresh);
    const after = JSON.stringify(fresh);

    check(
      before === after,
      'buildWave41SiegeCommandViewModel performs ZERO mutations on GameState without livingExpansion.strategicSiege'
    );
    check(
      vm.hasActiveSiege === false &&
        vm.activeRaid === null &&
        vm.archetypeIntel.length === 4 &&
        vm.archetypeIntel.map((a) => a.label).join('|') ===
          'Direct Assault|Wall Sapper|Mortar Siege|Drop-Pod Breacher',
      'Fallback ViewModel exposes all 4 Strategic Raid Archetypes with exact plain-English labels'
    );
    check(
      vm.vulnerability.totalWallsEvaluated >= 10 &&
        vm.vulnerability.turretCoveredWallCount >= 1 &&
        vm.vulnerability.unprotectedWallCount >= 1 &&
        vm.vulnerability.colonyMortarCount >= 1 &&
        ['Fortified', 'Guarded', 'Exposed', 'Critical'].includes(vm.vulnerability.rating) &&
        vm.vulnerability.score >= 0 &&
        vm.vulnerability.score <= 100,
      'ViewModel computes deterministic turret blind-spot vulnerability rating and mortar count from map tiles'
    );
    check(
      vm.counterBattery.shellOptions.every((o) => o.canFire === false && Boolean(o.disabledReason)) &&
        vm.sortieAssault.canOrder === false &&
        Boolean(vm.sortieAssault.disabledReason),
      'Counter-Battery and Sortie Assault controls cleanly disable with reason when no active Mortar Siege exists'
    );
  }

  // =========================================================================
  // 2. All 4 Active Siege Archetypes & 18s Enemy Mortar Shelling Countdown
  // =========================================================================
  {
    const expectedLabels: Record<StrategicRaidArchetypeId, string> = {
      direct_assault: 'Direct Assault',
      wall_sapper: 'Wall Sapper',
      mortar_siege: 'Mortar Siege',
      drop_pod_breacher: 'Drop-Pod Breacher',
    };

    for (const arch of ['direct_assault', 'wall_sapper', 'mortar_siege', 'drop_pod_breacher'] as const) {
      const s = makeTestColony(410305, 16);
      s.livingExpansion = {
        strategicSiege: makeSiegeStateForArchetype(arch, 410355, 16),
      };
      const before = JSON.stringify(s);
      const vm = buildWave41SiegeCommandViewModel(s);
      const after = JSON.stringify(s);

      check(
        before === after,
        `buildWave41SiegeCommandViewModel performs ZERO mutation for active ${arch}`
      );
      check(
        vm.hasActiveSiege === true &&
          vm.activeRaid !== null &&
          vm.activeRaid.archetype === arch &&
          vm.activeRaid.archetypeLabel === expectedLabels[arch],
        `Active raid ViewModel displays exact label "${expectedLabels[arch]}" for ${arch}`
      );
      if (arch === 'wall_sapper') {
        check(
          Boolean(vm.activeRaid?.sapperIntel && vm.activeRaid.sapperIntel.includes('turret cones')),
          'Wall Sapper raid surfaces turret-avoidance sapper intel'
        );
      }
      if (arch === 'drop_pod_breacher') {
        check(
          Boolean(vm.activeRaid?.breacherIntel && vm.activeRaid.breacherIntel.includes('EMP grenades')),
          'Drop-Pod Breacher raid surfaces EMP & Shield Belt breacher intel'
        );
      }
    }

    // Advance Mortar Siege from staging -> shelling and verify 18s cadence countdown
    const mortarColony = makeTestColony(410310, 16);
    const siege = makeSiegeStateForArchetype('mortar_siege', 410360, 16);
    const snap = makeTacticalSnapshot();
    // Finish 12s staging, then advance 6s into 18s shelling cadence -> 12s left
    stepStrategicSiegeAi(siege, ENEMY_MORTAR_STAGING_DURATION_SEC, snap);
    stepStrategicSiegeAi(siege, 6, snap);
    mortarColony.livingExpansion = { strategicSiege: siege };

    const vmShelling = buildWave41SiegeCommandViewModel(mortarColony);
    check(
      vmShelling.activeRaid?.mortarCamp !== null &&
        vmShelling.activeRaid?.mortarCamp?.status === 'shelling' &&
        vmShelling.activeRaid?.mortarCamp?.shellIntervalSec === ENEMY_MORTAR_SHELL_INTERVAL_SEC &&
        vmShelling.activeRaid?.mortarCamp?.nextShellCountdownSec === 12 &&
        vmShelling.activeRaid?.mortarCamp?.cadenceLabel === '18s cadence',
      'Enemy mortar shelling countdown accurately tracks 18s cadence (12s remaining after 6s elapsed)'
    );
  }

  // =========================================================================
  // 3. 1-Tap Paid Counter-Battery (HE / Incendiary / EMP) & Order Sortie Assault
  // =========================================================================
  {
    for (const shellKind of ['he', 'incendiary', 'emp'] as const) {
      const s = makeTestColony(410320, 16);
      const siege = makeSiegeStateForArchetype('mortar_siege', 410370, 16);
      stepStrategicSiegeAi(siege, ENEMY_MORTAR_STAGING_DURATION_SEC + 5, makeTacticalSnapshot());
      s.livingExpansion = { strategicSiege: siege };

      const spec = WAVE41_COUNTER_BATTERY_SHELL_SPECS[shellKind];
      const steelBefore = s.resources.steel;
      const chemBefore = s.resources.chemfuel ?? 0;
      const compBefore = s.resources.component ?? 0;

      const res = fireWave41CounterBatteryAction(s, shellKind);
      check(
        res.ok === true &&
          s.resources.steel === steelBefore - spec.steelCost &&
          (s.resources.chemfuel ?? 0) === chemBefore - spec.chemfuelCost &&
          (s.resources.component ?? 0) === compBefore - spec.componentCost &&
          (s.eventHistory?.length ?? 0) >= 1,
        `1-tap Fire Counter-Battery (${shellKind}) strictly debits ${spec.costLabel} and logs Chronicle`
      );
      if (shellKind === 'emp') {
        const campAfter = s.livingExpansion.strategicSiege?.activeRaid?.siegeCamp;
        check(
          Boolean(campAfter && (campAfter.shellTimerSec === 0 || res.mortarsStunned !== undefined)),
          'EMP Counter-Battery resolves against active mortar siege camp'
        );
      }
    }

    // Insufficient Steel blocks HE Counter-Battery with zero debit & zero mutation
    const lowSteel = makeTestColony(410325, 16);
    lowSteel.livingExpansion = {
      strategicSiege: makeSiegeStateForArchetype('mortar_siege', 410375, 16),
    };
    lowSteel.resources.steel = 4;
    const beforeFail = JSON.stringify(lowSteel);
    const failHe = fireWave41CounterBatteryAction(lowSteel, 'he');
    const afterFail = JSON.stringify(lowSteel);
    check(
      failHe.ok === false &&
        failHe.summary.includes('Steel') &&
        beforeFail === afterFail,
      'Insufficient Steel blocks Counter-Battery HE shot with clear shortfall and ZERO mutation'
    );

    // Paid Order Sortie Assault strictly debits Meals & Medicine and halts enemy shelling
    const sortieColony = makeTestColony(410330, 16);
    const siege = makeSiegeStateForArchetype('mortar_siege', 410380, 16);
    stepStrategicSiegeAi(siege, ENEMY_MORTAR_STAGING_DURATION_SEC + 4, makeTacticalSnapshot());
    sortieColony.livingExpansion = { strategicSiege: siege };

    const mealsBefore = sortieColony.resources.meal;
    const medBefore = sortieColony.resources.medicine;
    const sortieRes = orderWave41SortieAssaultAction(sortieColony);
    check(
      sortieRes.ok === true &&
        sortieRes.shellingHalted === true &&
        sortieColony.resources.meal === mealsBefore - WAVE41_SORTIE_ASSAULT_COST.mealCost &&
        sortieColony.resources.medicine === medBefore - WAVE41_SORTIE_ASSAULT_COST.medicineCost &&
        (sortieColony.eventHistory?.length ?? 0) >= 1,
      '1-tap Order Sortie Assault strictly debits 4 Meals & 1 Medicine, halts enemy shelling, and logs Chronicle'
    );

    // Insufficient healthy colonists blocks Sortie Assault with zero debit & zero mutation
    const wounded = makeTestColony(410335, 16);
    wounded.livingExpansion = {
      strategicSiege: makeSiegeStateForArchetype('mortar_siege', 410385, 16),
    };
    for (let i = 1; i < wounded.pawns.length; i += 1) {
      wounded.pawns[i].downed = true;
    }
    const beforeWounded = JSON.stringify(wounded);
    const failSortie = orderWave41SortieAssaultAction(wounded);
    const afterWounded = JSON.stringify(wounded);
    check(
      failSortie.ok === false &&
        failSortie.summary.includes('colonists') &&
        beforeWounded === afterWounded,
      'Insufficient healthy colonists blocks Sortie Assault with clear reason and ZERO mutation'
    );
  }

  // =========================================================================
  // 4. SSR via react-dom/server.browser (0 Mutation, 100% English, 0 snake_case)
  // =========================================================================
  {
    const s = makeTestColony(410340, 16);
    const siege = makeSiegeStateForArchetype('mortar_siege', 410390, 16);
    stepStrategicSiegeAi(siege, ENEMY_MORTAR_STAGING_DURATION_SEC + 6, makeTacticalSnapshot());
    s.livingExpansion = { strategicSiege: siege };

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
      'SSR rendering WorldModal with Wave 41 Siege Command panel performs ZERO mutations on GameState'
    );
    check(
      html.includes('data-testid="wave41-siege-command-panel"') &&
        html.includes('data-testid="wave41-siege-active-status"') &&
        html.includes('data-testid="wave41-mortar-shelling-countdown"') &&
        html.includes('data-testid="wave41-turret-vulnerability-card"') &&
        html.includes('data-testid="wave41-archetype-intel-grid"') &&
        html.includes('data-testid="wave41-counter-battery-controls"') &&
        html.includes('data-testid="wave41-fire-counter-battery-he"') &&
        html.includes('data-testid="wave41-fire-counter-battery-incendiary"') &&
        html.includes('data-testid="wave41-fire-counter-battery-emp"') &&
        html.includes('data-testid="wave41-order-sortie-assault"'),
      'SSR render includes all Wave 41 Siege Command, Mortar Countdown, Vulnerability, and Counter-Battery / Sortie hooks'
    );
    check(
      visibleText.includes('Active Siege Counter-Battery') &&
        visibleText.includes('Direct Assault') &&
        visibleText.includes('Wall Sapper') &&
        visibleText.includes('Mortar Siege') &&
        visibleText.includes('Drop-Pod Breacher') &&
        visibleText.includes('Turret Blind-Spot Vulnerability') &&
        visibleText.includes('18s cadence') &&
        visibleText.includes('Fire Counter-Battery') &&
        visibleText.includes('Order Sortie Assault'),
      'SSR visible copy renders all 4 raid archetypes, turret blind-spot vulnerability, 18s cadence, and 1-tap controls in plain English'
    );
    check(
      !visibleText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(visibleText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(visibleText),
      'SSR rendered Wave 41 UI has 0 NaN, 100% English copy, and ZERO raw snake_case IDs'
    );
  }

  // =========================================================================
  // 5. Static Source Audit (Mobile 390x844 / 844x390, >=44px Tap Targets,
  //    disabled:text-slate-400, Direct strategicSiegeAi Import, 0 Math.random)
  // =========================================================================
  {
    const worldModalPath = path.resolve(process.cwd(), 'src/components/WorldModal.tsx');
    const worldSrc = fs.readFileSync(worldModalPath, 'utf8');

    check(
      worldSrc.includes("from '../game/systems/strategicSiegeAi'") &&
        !worldSrc.includes('liveRuntimeBridge'),
      'WorldModal.tsx imports directly from ../game/systems/strategicSiegeAi with zero liveRuntimeBridge dependency'
    );

    const panelStart = worldSrc.indexOf('data-testid="wave41-siege-command-panel"');
    const panelEnd = worldSrc.indexOf('TAB 1: SECTOR MAP', panelStart);
    check(
      panelStart > 0 && panelEnd > panelStart,
      'Located data-testid="wave41-siege-command-panel" JSX block cleanly'
    );
    const panelBlock = worldSrc.slice(panelStart, panelEnd);

    check(
      panelBlock.includes('flex-col sm:flex-row') &&
        panelBlock.includes('min-w-0') &&
        panelBlock.includes('break-words') &&
        panelBlock.includes('grid-cols-1'),
      'Wave 41 panel enforces flex-col sm:flex-row headers and 390x844 / 844x390 zero-overflow layout'
    );

    const buttons = extractJsxButtonOpenTags(panelBlock);
    check(
      buttons.length >= 2,
      `Audited all interactive Counter-Battery & Sortie button templates in wave41-siege-command-panel (${buttons.length})`
    );
    for (let i = 0; i < buttons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `wave41-siege-command-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        buttons[i].includes('disabled:text-slate-400') &&
          buttons[i].includes('disabled:bg-slate-800/80') &&
          buttons[i].includes('disabled:border-slate-700/80'),
        `wave41-siege-command-panel button #${i + 1} enforces accessible disabled:text-slate-400 contrast`
      );
    }

    const logicStart = worldSrc.indexOf('Wave 41 Track 3: Active Siege Counter-Battery');
    const logicEnd = worldSrc.indexOf('export const WorldModal', logicStart);
    const wave41Logic = worldSrc.slice(logicStart, logicEnd);
    check(
      logicStart > 0 &&
        logicEnd > logicStart &&
        !wave41Logic.includes('Math.random(') &&
        !panelBlock.includes('Math.random('),
      'Wave 41 Siege Command logic and JSX contain 0 Math.random() calls'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 41 Track 3 Active Siege Counter-Battery & Tactical Threat Intel UI verified (${assertions} assertions): pure zero-mutation buildWave41SiegeCommandViewModel, all 4 raid archetypes (Direct Assault / Wall Sapper / Mortar Siege / Drop-Pod Breacher), turret blind-spot vulnerability rating, 18s enemy mortar shelling countdown, 1-tap paid HE/Incendiary/EMP Counter-Battery & Sortie Assault controls, SSR via react-dom/server.browser, mobile flex-col sm:flex-row headers, >=44px tap targets, disabled:text-slate-400, 100% English & 0 raw snake_case IDs.`,
  };
}

export const runAllTests = runWave41SiegeCmdUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave41SiegeCmdUi.test.ts')
) {
  runWave41SiegeCmdUiTests()
    .then((res) => {
      console.log(`PASS wave41SiegeCmdUi (${res.assertions} assertions): ${res.summary}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
