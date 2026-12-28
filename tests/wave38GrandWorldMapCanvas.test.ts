import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildGrandWorldMapViewModel,
  DEFAULT_GRAND_WORLD_LAYERS,
  GRAND_WORLD_LAYER_CONTROLS,
  GrandWorldMapCanvas,
  type DiplomacySymbolKind,
  type GrandWorldMapViewModel,
} from '../src/components/GrandWorldMapCanvas';
import {
  advanceWorldExpedition,
  createActiveWorldExpedition,
  generateGrandWorldMap,
  stepGrandWorldTurn,
  type ActiveWorldExpedition,
  type DiplomaticTreatyStatus,
  type GrandWorldMapState,
  type SettlementIconKind,
  type TravelMode,
} from '../src/game/systems/grandWorldMap';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|wilayah|peta|perang|sekutu)\b/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:feudal_kingdom|viking_clan|outlaw_syndicate|spacer_enclave|sacred_citadel|player_colony|home_colony|longship_fjord|canyon_fort|spacer_citadel|sacred_spire|foot_caravan|horse_cavalry|river_longship|steam_rover|transport_pod|trade_pact|at_war|en_route|frostfjord_coast|ironcrown_highlands|whispering_river_delta|sunken_vault_archipelago|sunscorch_badlands|golden_sun_plains|meridian_spire_plateau|archotech_vault|sunken_longship|bionic_lab|lost_library|ancient_barrow|raw_food)\b/i;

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
      fs.existsSync(path.join(dir, 'src', 'components', 'GrandWorldMapCanvas.tsx'))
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
    if (/\bNaN\b|\bInfinity\b/.test(value)) return `${trail} contains NaN/Infinity string: ${value}`;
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

function collectVisibleViewModelStrings(vm: GrandWorldMapViewModel): string[] {
  const out: string[] = [];
  for (const c of vm.terrainCells) out.push(c.terrainLabel);
  for (const r of vm.regions) {
    out.push(
      r.name,
      r.climateLabel,
      r.description,
      r.dominantTerrainLabel,
      r.localHazard,
      r.tradeBonusCommodityLabel,
      r.tradeBonusSummary,
      r.controllingFactionName,
      r.controllingClanName,
      ...r.landmarks,
      ...r.specialtyBadges.map((b) => b.label)
    );
  }
  for (const clan of vm.clanTerritories) {
    out.push(
      clan.name,
      clan.clanName,
      clan.archetypeLabel,
      clan.bannerMotto,
      clan.rulerLabel,
      clan.rulerTrait,
      clan.heirLabel,
      clan.heirTrait,
      clan.playerTreatyLabel
    );
    if (clan.vassalOfName) out.push(clan.vassalOfName);
  }
  for (const s of vm.settlements) {
    out.push(
      s.name,
      s.factionName,
      s.clanName,
      s.archetypeLabel,
      s.iconLabel,
      s.regionName,
      ...s.goodsSold,
      ...s.goodsDemanded
    );
  }
  for (const p of vm.pois) {
    out.push(p.name, p.kindLabel, p.regionName, p.loreBlurb, ...p.rewardPreview);
  }
  for (const e of vm.expeditionRoutes) {
    out.push(
      e.label,
      e.purposeLabel,
      e.modeLabel,
      e.modeShortLabel,
      e.statusLabel,
      e.origin.label,
      e.destination.label,
      e.etaLabel
    );
    for (const wp of e.waypoints) {
      out.push(wp.regionName, wp.headline, wp.encounterLabel);
    }
  }
  for (const l of vm.geopoliticsLinks) {
    out.push(l.factionAName, l.factionAClan, l.factionBName, l.factionBClan, l.statusLabel);
    if (l.marriageNote) out.push(l.marriageNote);
  }
  for (const t of vm.selectedDetail.activeTreaties) {
    out.push(t.counterpartyName, t.counterpartyClan, t.statusLabel, t.detailLine);
  }
  for (const plan of vm.selectedDetail.expeditionPlans) {
    out.push(plan.label, plan.shortLabel, plan.travelDaysLabel, plan.fuelLabel, plan.targetLabel);
    if (plan.disabledReason) out.push(plan.disabledReason);
  }
  return out;
}

export async function runWave38GrandWorldMapCanvasTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`[wave38GrandWorldMapCanvas] Assertion failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Multi-Seed View Model Parity, Zero Mutation, Zero NaN, Organic Terrain
  // =========================================================================
  const testSeeds = [42, 1337, 90210, 777777, 20261228];
  const expectedSettlementIconKinds: SettlementIconKind[] = [
    'home_colony',
    'castle',
    'longship_fjord',
    'canyon_fort',
    'spacer_citadel',
    'sacred_spire',
  ];

  for (const seed of testSeeds) {
    const world = generateGrandWorldMap(seed);
    const snapshotBefore = JSON.stringify(world);

    const vm1 = buildGrandWorldMapViewModel(world, null, []);
    const vm2 = buildGrandWorldMapViewModel(world, null, []);
    const snapshotAfter = JSON.stringify(world);

    check(
      snapshotBefore === snapshotAfter,
      `Seed ${seed}: buildGrandWorldMapViewModel performs ZERO mutations on GrandWorldMapState`
    );
    check(
      JSON.stringify(vm1) === JSON.stringify(vm2),
      `Seed ${seed}: deterministic parity across identical calls (0 non-seeded randomness)`
    );

    const nanErr = assertNoNaNDeep(vm1, `vm(seed=${seed})`);
    check(nanErr === null, `Seed ${seed}: zero NaN/Infinity anywhere in view model (${nanErr ?? 'ok'})`);

    // 16x12 structured organic terrain polygons
    check(
      vm1.terrainCells.length === world.width * world.height && vm1.terrainCells.length === 192,
      `Seed ${seed}: produces all 192 structured organic terrain cells`
    );
    check(
      vm1.terrainCells.every((c) => c.polygonPoints.split(' ').length === 8),
      `Seed ${seed}: every terrain cell has an 8-vertex organic cartographic polygon`
    );
    check(
      vm1.coastlineSegments.length >= 12 &&
        vm1.riverPaths.length >= 4 &&
        vm1.seaLanePaths.length >= 6 &&
        vm1.tradeRoadPaths.length >= 8,
      `Seed ${seed}: generates coastal bathymetry contours (${vm1.coastlineSegments.length}), rivers (${vm1.riverPaths.length}), sea lanes (${vm1.seaLanePaths.length}) & trade roads (${vm1.tradeRoadPaths.length})`
    );

    const featureKinds = new Set(vm1.terrainCells.map((c) => c.landFeatureKind));
    for (const neededFeature of [
      'mountain_peaks',
      'pine_forest',
      'desert_dunes',
      'tundra_frost',
      'ancient_ruins',
    ] as const) {
      check(
        featureKinds.has(neededFeature),
        `Seed ${seed}: terrain illustrations include ${neededFeature}`
      );
    }

    // All unique named regions with specialty badges & borders
    const regionIds = new Set(vm1.regions.map((r) => r.id));
    const regionNames = new Set(vm1.regions.map((r) => r.name));
    check(
      vm1.regions.length >= 6 &&
        regionIds.size === vm1.regions.length &&
        regionNames.size === vm1.regions.length,
      `Seed ${seed}: exposes ${vm1.regions.length} unique named regions with distinct IDs and names`
    );
    for (const reg of vm1.regions) {
      check(
        reg.specialtyBadges.length >= 3 &&
          reg.specialtyBadges.some((b) => b.isPrimary) &&
          reg.borderSegments.length >= 4 &&
          reg.labelPos.x > 0 &&
          reg.labelPos.x < vm1.svgWidth &&
          reg.labelPos.y > 0 &&
          reg.labelPos.y < vm1.svgHeight,
        `Seed ${seed}: region "${reg.name}" has specialty badges, border segments & in-bounds label position`
      );
    }

    // Distinct architectural settlement icon kinds (NO plain generic dots!)
    const presentIconKinds = new Set(vm1.settlements.map((s) => s.iconKind));
    for (const kind of expectedSettlementIconKinds) {
      check(
        presentIconKinds.has(kind),
        `Seed ${seed}: settlements include distinct architectural iconKind "${kind}"`
      );
    }

    for (const s of vm1.settlements) {
      if (s.isPlayerHome) {
        check(s.iconKind === 'home_colony', `Seed ${seed}: home colony uses iconKind "home_colony"`);
      } else if (s.archetype === 'feudal_kingdom') {
        check(s.iconKind === 'castle', `Seed ${seed}: feudal kingdom "${s.name}" uses iconKind "castle"`);
      } else if (s.archetype === 'viking_clan') {
        check(
          s.iconKind === 'longship_fjord',
          `Seed ${seed}: viking clan "${s.name}" uses iconKind "longship_fjord"`
        );
      } else if (s.archetype === 'outlaw_syndicate') {
        check(
          s.iconKind === 'canyon_fort',
          `Seed ${seed}: outlaw syndicate "${s.name}" uses iconKind "canyon_fort"`
        );
      } else if (s.archetype === 'spacer_enclave') {
        check(
          s.iconKind === 'spacer_citadel',
          `Seed ${seed}: spacer enclave "${s.name}" uses iconKind "spacer_citadel"`
        );
      } else if (s.archetype === 'sacred_citadel') {
        check(
          s.iconKind === 'sacred_spire',
          `Seed ${seed}: sacred citadel "${s.name}" uses iconKind "sacred_spire"`
        );
      }
    }

    // Clan territory borders & dynastic leaders
    check(
      vm1.clanTerritories.length === world.factions.length + 1,
      `Seed ${seed}: clanTerritories tracks Player Colony plus all ${world.factions.length} World Powers`
    );
    const clansWithBorders = vm1.clanTerritories.filter((c) => c.borderSegments.length > 0);
    check(
      clansWithBorders.length >= 6,
      `Seed ${seed}: at least 6 clans/kingdoms have explicit outer territory border segments (${clansWithBorders.length})`
    );
    for (const clan of vm1.clanTerritories) {
      check(
        clan.rulerLabel.length > 4 && clan.heirLabel.length > 4 && clan.clanName.length > 2,
        `Seed ${seed}: clan "${clan.name}" carries named Ruler, Heir, and Clan/House identity`
      );
    }

    // Visible copy audit across every seed
    const visibleText = collectVisibleViewModelStrings(vm1).join(' | ');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(visibleText) && !FORBIDDEN_RAW_SNAKE_IDS.test(visibleText),
      `Seed ${seed}: 100% English view model text with zero raw snake_case IDs`
    );
  }

  // =========================================================================
  // 2. Clan & Geopolitics Diplomacy Links (War Swords, Alliance Banners,
  //    Trade Pacts, Embargoes, Vassalage) + Living World Step Parity
  // =========================================================================
  {
    const baseWorld = generateGrandWorldMap(42);
    const stepped = stepGrandWorldTurn(baseWorld, 36, 42);
    const steppedWorld = stepped.world;
    const beforeStepVm = JSON.stringify(steppedWorld);
    const vmStepped = buildGrandWorldMapViewModel(steppedWorld, 'ironcrown_highlands', []);
    check(
      beforeStepVm === JSON.stringify(steppedWorld),
      'buildGrandWorldMapViewModel performs ZERO mutation on stepped Day 36 world'
    );
    check(
      vmStepped.geopoliticsLinks.length === steppedWorld.treaties.length &&
        vmStepped.geopoliticsLinks.length >= 10,
      `Day 36 world exposes all ${vmStepped.geopoliticsLinks.length} Geopolitics diplomacy links`
    );
    check(
      vmStepped.geopoliticsLinks.some((l) => l.isActiveTreaty),
      'Day 36 world contains active diplomatic treaty links'
    );

    // Verify exact symbolKind mapping for EVERY diplomatic treaty status
    const clonedWorld: GrandWorldMapState = JSON.parse(JSON.stringify(steppedWorld));
    const requiredStatuses: Array<{ status: DiplomaticTreatyStatus; symbol: DiplomacySymbolKind }> = [
      { status: 'at_war', symbol: 'war_swords' },
      { status: 'allied', symbol: 'alliance_banner' },
      { status: 'trade_pact', symbol: 'trade_pact' },
      { status: 'embargo', symbol: 'embargo_lock' },
      { status: 'vassal', symbol: 'vassal_crown' },
    ];
    for (let i = 0; i < requiredStatuses.length && i < clonedWorld.treaties.length; i++) {
      clonedWorld.treaties[i].status = requiredStatuses[i].status;
      clonedWorld.treaties[i].dynasticMarriage = i === 1;
    }

    const beforeGeo = JSON.stringify(clonedWorld);
    const vmGeo = buildGrandWorldMapViewModel(clonedWorld, 'ironcrown_highlands', []);
    check(beforeGeo === JSON.stringify(clonedWorld), 'Zero mutation on full-spectrum diplomacy world');

    for (const req of requiredStatuses) {
      const match = vmGeo.geopoliticsLinks.find((l) => l.status === req.status);
      check(
        Boolean(match) &&
          match!.symbolKind === req.symbol &&
          match!.isActiveTreaty === true &&
          match!.arcPathD.startsWith('M ') &&
          match!.arcPathD.includes(' Q '),
        `Geopolitics link status "${req.status}" maps to symbolKind "${req.symbol}" with valid curved Bezier arc`
      );
    }

    check(
      vmGeo.selectedDetail.region.id === 'ironcrown_highlands' &&
        vmGeo.selectedDetail.controllingClan !== null &&
        vmGeo.selectedDetail.activeTreaties.length >= 2,
      'Selected Ironcrown Highlands drawer lists controlling Clan, Ruler/Heir & active treaties'
    );
  }

  // =========================================================================
  // 3. Active Multi-Day Expedition Routes (Origin -> Waypoints -> Destination,
  //    Travel Mode Icons, Progress %, ETA Days, Stale/NaN Resilience)
  // =========================================================================
  {
    const world = generateGrandWorldMap(42);
    const coastalTarget = world.settlements.find((s) => s.iconKind === 'longship_fjord')!;
    const kingdomTarget = world.settlements.find((s) => s.iconKind === 'castle')!;
    const spacerTarget = world.settlements.find((s) => s.iconKind === 'spacer_citadel')!;
    const outlawTarget = world.settlements.find((s) => s.iconKind === 'canyon_fort')!;

    const longshipExp0 = createActiveWorldExpedition(world, {
      id: 'exp_longship_1',
      label: 'Skaldfjord Fur Trade',
      purpose: 'trade',
      partyIds: ['p1', 'p2', 'p3'],
      from: world.homeColonySettlementId,
      to: coastalTarget.id,
      mode: 'river_longship',
      departedDay: 4,
      availableChemfuel: 80,
      seed: 4201,
    });
    const longshipHalf = advanceWorldExpedition(
      longshipExp0,
      Math.max(0.5, longshipExp0.route.travelDays * 0.45)
    );

    const horseExp0 = createActiveWorldExpedition(world, {
      id: 'exp_horse_1',
      label: 'Ironcrown Envoy Ride',
      purpose: 'diplomacy',
      partyIds: ['p4', 'p5'],
      from: world.homeColonySettlementId,
      to: kingdomTarget.id,
      mode: 'horse_cavalry',
      departedDay: 5,
      availableChemfuel: 80,
      seed: 4202,
    });
    const horseMid = advanceWorldExpedition(horseExp0, Math.max(0.5, horseExp0.route.travelDays * 0.6));

    const podExp0 = createActiveWorldExpedition(world, {
      id: 'exp_pod_1',
      label: 'Meridian Bionic Drop',
      purpose: 'trade',
      partyIds: ['p6', 'p7'],
      from: world.homeColonySettlementId,
      to: spacerTarget.id,
      mode: 'transport_pod',
      departedDay: 6,
      availableChemfuel: 200,
      seed: 4203,
    });
    const podArrived = advanceWorldExpedition(podExp0, podExp0.route.travelDays + 2);

    const roverExp0 = createActiveWorldExpedition(world, {
      id: 'exp_rover_1',
      label: 'Redrock Chemfuel Haul',
      purpose: 'explore',
      partyIds: ['p8', 'p9', 'p10'],
      from: world.homeColonySettlementId,
      to: outlawTarget.id,
      mode: 'steam_rover',
      departedDay: 6,
      availableChemfuel: 200,
      seed: 4204,
    });
    // Simulate caller mutating elapsedDays only (leaving progressPct/etaDaysRemaining stale)
    const staleRoverExp: ActiveWorldExpedition = {
      ...roverExp0,
      elapsedDays: Math.round(roverExp0.route.travelDays * 5) / 10,
      progressPct: 0,
      etaDaysRemaining: roverExp0.route.travelDays,
    };

    const expeditions: ActiveWorldExpedition[] = [longshipHalf, horseMid, podArrived, staleRoverExp];
    const worldBefore = JSON.stringify(world);
    const expsBefore = JSON.stringify(expeditions);

    const vmExp = buildGrandWorldMapViewModel(world, coastalTarget.regionId, expeditions, {
      availableChemfuel: 80,
      selectedSettlementId: coastalTarget.id,
    });

    check(
      worldBefore === JSON.stringify(world) && expsBefore === JSON.stringify(expeditions),
      'Zero mutation on world and activeExpeditions during multi-expedition view model build'
    );
    check(vmExp.expeditionRoutes.length === 4, 'View model renders all 4 active expedition routes');

    const longshipView = vmExp.expeditionRoutes.find((r) => r.id === 'exp_longship_1')!;
    check(
      longshipView.mode === 'river_longship' &&
        longshipView.modeIconKind === 'longship' &&
        longshipView.progressPct >= 35 &&
        longshipView.progressPct <= 55 &&
        longshipView.etaDaysRemaining > 0 &&
        longshipView.etaLabel.endsWith('d ETA') &&
        longshipView.svgPathD.startsWith('M ') &&
        longshipView.completedSvgPathD.startsWith('M ') &&
        longshipView.usesSeaLanes === true &&
        longshipView.waypoints.length >= 1,
      `River Longship route shows sea lane path, waypoints (${longshipView.waypoints.length}), ${longshipView.progressPct}% progress & ${longshipView.etaLabel}`
    );

    const horseView = vmExp.expeditionRoutes.find((r) => r.id === 'exp_horse_1')!;
    check(
      horseView.mode === 'horse_cavalry' &&
        horseView.modeIconKind === 'horse' &&
        horseView.progressPct >= 50 &&
        horseView.progressPct <= 70 &&
        horseView.etaDaysRemaining > 0,
      `Horse Cavalry route shows ${horseView.progressPct}% progress & ${horseView.etaLabel}`
    );

    const podView = vmExp.expeditionRoutes.find((r) => r.id === 'exp_pod_1')!;
    check(
      podView.mode === 'transport_pod' &&
        podView.modeIconKind === 'pod' &&
        podView.status === 'arrived' &&
        podView.progressPct === 100 &&
        podView.etaDaysRemaining === 0 &&
        podView.etaLabel === 'Arrived',
      'Arrived Transport Pod route reports exact 100% progress, 0 ETA days, and "Arrived" label'
    );

    const roverView = vmExp.expeditionRoutes.find((r) => r.id === 'exp_rover_1')!;
    check(
      roverView.mode === 'steam_rover' &&
        roverView.modeIconKind === 'rover' &&
        roverView.progressPct >= 45 &&
        roverView.progressPct <= 55 &&
        roverView.etaDaysRemaining < roverView.totalDays,
      `Stale-progress Steam Rover safely derives ${roverView.progressPct}% and ${roverView.etaDaysRemaining}d ETA from elapsedDays`
    );

    const nanExpErr = assertNoNaNDeep(vmExp, 'vmExp');
    check(nanExpErr === null, `Zero NaN across active multi-day expedition routes (${nanExpErr ?? 'ok'})`);
  }

  // =========================================================================
  // 4. Selected Region Detail Drawer & 1-Tap Plan Multi-Day Expedition (5 Modes)
  // =========================================================================
  {
    const world = generateGrandWorldMap(42);
    const allModes: TravelMode[] = [
      'foot_caravan',
      'horse_cavalry',
      'river_longship',
      'steam_rover',
      'transport_pod',
    ];

    // 4a. Coastal Frostfjord Coast with plenty of Chemfuel -> all 5 modes reachable with real days & fuel
    const vmFjord = buildGrandWorldMapViewModel(world, 'frostfjord_coast', [], {
      availableChemfuel: 250,
    });
    check(
      vmFjord.selectedDetail.expeditionPlans.length === 5 &&
        allModes.every((m) => vmFjord.selectedDetail.expeditionPlans.some((p) => p.mode === m)),
      'Detail drawer exposes all 5 Plan Multi-Day Expedition modes (Foot, Horse, Longship, Steam Rover, Transport Pod)'
    );

    const fjordFoot = vmFjord.selectedDetail.expeditionPlans.find((p) => p.mode === 'foot_caravan')!;
    const fjordHorse = vmFjord.selectedDetail.expeditionPlans.find((p) => p.mode === 'horse_cavalry')!;
    const fjordLongship = vmFjord.selectedDetail.expeditionPlans.find((p) => p.mode === 'river_longship')!;
    const fjordRover = vmFjord.selectedDetail.expeditionPlans.find((p) => p.mode === 'steam_rover')!;
    const fjordPod = vmFjord.selectedDetail.expeditionPlans.find((p) => p.mode === 'transport_pod')!;

    check(
      fjordFoot.reachable &&
        fjordFoot.chemfuelCost === 0 &&
        fjordFoot.travelDays >= 2.0 &&
        fjordHorse.reachable &&
        fjordHorse.travelDays < fjordFoot.travelDays &&
        fjordLongship.reachable &&
        fjordLongship.usesSeaLanes &&
        fjordLongship.chemfuelCost === 0 &&
        fjordRover.reachable &&
        fjordRover.chemfuelCost > 0 &&
        fjordPod.reachable &&
        fjordPod.chemfuelCost > fjordRover.chemfuelCost &&
        fjordPod.travelDays < fjordHorse.travelDays,
      `Frostfjord Coast travel pacing & real fuel: Foot ${fjordFoot.travelDays}d (0 fuel) > Horse ${fjordHorse.travelDays}d, Longship ${fjordLongship.travelDays}d sea lane, Rover ${fjordRover.travelDays}d (${fjordRover.chemfuelCost} fuel), Pod ${fjordPod.travelDays}d (${fjordPod.chemfuelCost} fuel)`
    );

    // 4b. Low Chemfuel (5 units) cleanly disables Steam Rover & Transport Pod with clear English reason
    const vmLowFuel = buildGrandWorldMapViewModel(world, 'frostfjord_coast', [], {
      availableChemfuel: 5,
    });
    const lowRover = vmLowFuel.selectedDetail.expeditionPlans.find((p) => p.mode === 'steam_rover')!;
    const lowPod = vmLowFuel.selectedDetail.expeditionPlans.find((p) => p.mode === 'transport_pod')!;
    const lowLongship = vmLowFuel.selectedDetail.expeditionPlans.find((p) => p.mode === 'river_longship')!;
    check(
      lowRover.disabled === true &&
        lowRover.canAffordFuel === false &&
        Boolean(lowRover.disabledReason?.includes('Chemfuel')) &&
        lowPod.disabled === true &&
        lowPod.canAffordFuel === false &&
        lowLongship.disabled === false,
      'Low Chemfuel (5) disables Steam Rover & Transport Pod with clear Chemfuel notice while keeping zero-fuel Longship enabled'
    );

    // 4c. Home Colony selection cleanly disables expedition launch
    const home = world.settlements.find((s) => s.isPlayerHome)!;
    const vmHome = buildGrandWorldMapViewModel(world, home.regionId, [], {
      selectedSettlementId: home.id,
      availableChemfuel: 200,
    });
    check(
      vmHome.selectedDetail.isPlayerHomeRegion === true &&
        vmHome.selectedDetail.expeditionPlans.every((p) => p.disabled && p.travelDaysLabel === 'Home'),
      'Selecting Player Home Colony cleanly marks plans as Home and disables launch buttons'
    );
  }

  // =========================================================================
  // 5. Real SSR Render Verification (ReactDOMServer) — Zero Plain Circles,
  //    All Layer Controls, All Architectural Icons, 100% English, Zero Raw IDs
  // =========================================================================
  {
    const world = generateGrandWorldMap(42);
    const coastalTarget = world.settlements.find((s) => s.iconKind === 'longship_fjord')!;
    const activeExp = advanceWorldExpedition(
      createActiveWorldExpedition(world, {
        id: 'exp_ssr_1',
        label: 'Northern Longship Envoy',
        purpose: 'diplomacy',
        partyIds: ['c1', 'c2', 'c3'],
        from: world.homeColonySettlementId,
        to: coastalTarget.id,
        mode: 'river_longship',
        departedDay: 2,
        availableChemfuel: 100,
        seed: 99,
      }),
      1.6
    );

    const html = renderToStaticMarkup(
      React.createElement(GrandWorldMapCanvas, {
        world,
        activeExpeditions: [activeExp],
        selectedRegionId: 'ironcrown_highlands',
        availableChemfuel: 120,
      })
    );

    check(
      html.includes('data-testid="grand-world-map-canvas"') &&
        html.includes('data-testid="grand-world-svg"') &&
        html.includes('data-testid="grand-world-layer-controls"') &&
        html.includes('data-testid="grand-world-detail-drawer"') &&
        html.includes('data-testid="grand-world-expedition-planner"'),
      'SSR markup renders grand-world-map-canvas, SVG map, layer controls, detail drawer & expedition planner'
    );

    // Extract the illustrated continental map SVG itself and assert ZERO plain <circle> dots inside it!
    const svgMatch = html.match(/<svg[^>]*data-testid="grand-world-svg"[\s\S]*?<\/svg>/i);
    check(Boolean(svgMatch), 'SSR markup extracts full <svg data-testid="grand-world-svg"> map element');
    check(
      Boolean(svgMatch) && !/<circle\b/i.test(svgMatch![0]),
      'Illustrated Grand World Map SVG renders ZERO plain generic <circle> dots (custom architectural & heraldic vectors only)'
    );

    // All 4 required layer toggle labels rendered
    for (const ctrl of GRAND_WORLD_LAYER_CONTROLS) {
      check(
        html.includes(ctrl.label.replace('&', '&amp;')) || html.includes(ctrl.label),
        `SSR markup includes interactive layer control "${ctrl.label}"`
      );
    }
    check(
      DEFAULT_GRAND_WORLD_LAYERS.terrainRegions &&
        DEFAULT_GRAND_WORLD_LAYERS.clansBorders &&
        DEFAULT_GRAND_WORLD_LAYERS.geopoliticsWars &&
        DEFAULT_GRAND_WORLD_LAYERS.seaTradeLanes,
      'All 4 map layers default to active'
    );

    // All 6 distinct architectural settlement icon kinds rendered in SVG
    for (const kind of expectedSettlementIconKinds) {
      check(
        html.includes(`data-icon-kind="${kind}"`),
        `SSR SVG renders architectural settlement icon marker with data-icon-kind="${kind}"`
      );
    }

    // All 7 unique region names, Ruler & Heir, Active Treaties, Plan Multi-Day Expedition & active route progress rendered
    for (const reg of world.regions) {
      check(html.includes(reg.name), `SSR markup displays unique named region "${reg.name}"`);
    }
    check(
      html.includes('Plan Multi-Day Expedition') &&
        html.includes('Ruler') &&
        html.includes('Heir') &&
        html.includes('Active Treaties') &&
        html.includes('Unique Specialty Resources') &&
        html.includes('Northern Longship Envoy') &&
        html.includes('d ETA'),
      'SSR drawer & map display Ruler, Heir, Active Treaties, Unique Specialty Resources, Plan Multi-Day Expedition & live ETA'
    );

    check(!/\bNaN\b|\bInfinity\b/.test(html), 'Zero NaN or Infinity anywhere in rendered SVG/HTML markup');

    const visibleRenderedText = stripHtmlTagsToVisibleText(html);
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(visibleRenderedText),
      'Rendered HTML/SVG text is 100% English (zero non-English UI copy)'
    );
    check(
      !FORBIDDEN_RAW_SNAKE_IDS.test(visibleRenderedText),
      'Rendered HTML/SVG visible text contains zero raw snake_case IDs'
    );
  }

  // =========================================================================
  // 6. Static Source Audit: >=44px Touch Targets, disabled:text-slate-400,
  //    390px Wrap-Safe Fit, 100% English, 0 non-seeded RNG
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const canvasPath = path.join(root, 'src', 'components', 'GrandWorldMapCanvas.tsx');
    const canvasSrc = fs.readFileSync(canvasPath, 'utf8');
    const testSrc = fs.readFileSync(
      path.join(root, 'tests', 'wave38GrandWorldMapCanvas.test.ts'),
      'utf8'
    );

    // Zero non-seeded RNG calls in component source
    const forbiddenRandomPattern = new RegExp(`\\b${'Math'}\\.${'random'}\\s*\\(`);
    check(
      !forbiddenRandomPattern.test(canvasSrc),
      'Zero Math.random calls in GrandWorldMapCanvas.tsx'
    );
    check(
      !forbiddenRandomPattern.test(testSrc),
      'Zero Math.random calls in wave38GrandWorldMapCanvas.test.ts'
    );

    // Every <button> enforces >= 44px touch target and accessible disabled:text-slate-400 slate contrast
    const buttons = extractJsxButtonOpenTags(canvasSrc);
    check(buttons.length >= 4, `Audited all ${buttons.length} interactive <button> controls in GrandWorldMapCanvas.tsx`);
    for (let i = 0; i < buttons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `GrandWorldMapCanvas button #${i + 1} enforces >= 44px minimum touch target`
      );
      check(
        buttons[i].includes('disabled:text-slate-400') &&
          buttons[i].includes('disabled:bg-slate-800/80') &&
          buttons[i].includes('disabled:border-slate-700/80'),
        `GrandWorldMapCanvas button #${i + 1} enforces accessible disabled:text-slate-400 slate contrast`
      );
    }

    // 390px Portrait & 844x390 Landscape wrap-safe layout invariants
    check(
      canvasSrc.includes('overflow-x-hidden') &&
        canvasSrc.includes('min-w-0') &&
        canvasSrc.includes('flex-wrap') &&
        canvasSrc.includes('break-words') &&
        canvasSrc.includes('rf-sector-layout') &&
        canvasSrc.includes('grid-cols-2 sm:grid-cols-4') &&
        canvasSrc.includes('grid-cols-1 lg:grid-cols-[1.35fr_1fr]'),
      'GrandWorldMapCanvas enforces 390px portrait wrap-safe & 844x390 landscape responsive split layout'
    );

    // 100% English source audit (comments stripped)
    const strippedSrc = canvasSrc
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(strippedSrc),
      'GrandWorldMapCanvas.tsx source is 100% English'
    );

    // Ensure zero <circle elements in component source too
    check(
      !/<circle\b/i.test(strippedSrc),
      'GrandWorldMapCanvas.tsx contains zero plain <circle> settlement/marker dots'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 38 Illustrated Grand World Map Canvas verified (${assertions} assertions): multi-seed deterministic zero-mutation buildGrandWorldMapViewModel (192 organic 8-vertex cells, bathymetry contours, rivers, sea lanes, trade roads, 5 terrain illustrations), all 7 unique named regions with specialty badges, Clan/Kingdom borders + Ruler/Heir + all 5 Geopolitics diplomacy link symbol kinds, all 6 distinct architectural settlement icon kinds (0 plain <circle> dots), active multi-day expedition routes (% progress + ETA days + waypoints + stale/NaN guards), 1-tap 5-mode Plan Multi-Day Expedition planner with real days & Chemfuel gating, SSR render check, >=44px touch targets, disabled:text-slate-400, 390px wrap-safe layout, 100% English, 0 raw snake_case IDs, 0 Math.random calls.`,
  };
}

export const runAllTests = runWave38GrandWorldMapCanvasTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  runWave38GrandWorldMapCanvasTests().then((res) => {
    console.log(res);
    if (!res.passed) process.exit(1);
  });
}
