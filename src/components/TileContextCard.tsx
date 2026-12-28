import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cog,
  Home,
  Link2,
  Package,
  Rocket,
  Sun,
  Trash2,
  Unlink2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { handsFreeActive } from '../game/ai/living';
import { getIndoorDepotInventory } from '../game/ai/stockDelivery';
import { isAtCamp } from '../game/character/journey';
import { isTileIndoors } from '../game/colonyIndex';
import { HELMETS, SECONDS_PER_DAY, STRUCTURES } from '../game/constants';
import {
  ALE_BREW_COOLDOWN_SEC,
  brewFrontierAleAtBrewery,
  countBuiltStructure,
  craftChemfuelAtRefinery,
  dispenseNutrientPasteMeal,
  fabricateComponentAtBench,
  getColonyPower,
  getHydroponicsYieldPerDay,
  getModularShipChecklist,
  getWorkshopLinkBonus,
  isElectricMachineStructure,
  launchStatus,
  repairBrokenMachine,
} from '../game/engine';
import type { GameState, ShipModuleType, StructureType, Tile } from '../game/types';
import { getRelicEffectModifiers } from '../game/world/livingWorld';
import { BuildIcon } from './BuildIcon';

const SHIP_MODULE_TYPES: ReadonlySet<string> = new Set<ShipModuleType>([
  'ship_reactor',
  'ship_beam',
  'ship_engine',
  'ship_ai_core',
  'ship_casket',
]);

const MACHINE_CONTEXT_STRUCTURES: ReadonlySet<string> = new Set<StructureType>([
  'stonecutter',
  'machining_table',
  'tool_cabinet',
  'multi_analyzer',
  'butcher_table',
  'nutrient_paste',
  'brewery',
  'hydroponics_basin',
  'biofuel_refinery',
  'fabrication_bench',
]);

const WORKSHOP_LINK_RECEIVERS: ReadonlySet<string> = new Set<StructureType>([
  'forge',
  'mill',
  'loom',
  'sewing_table',
  'herb_bench',
  'stonecutter',
  'machining_table',
  'butcher_table',
  'brewery',
  'biofuel_refinery',
  'fabrication_bench',
  'stove',
]);

const WORKSHOP_LINK_RADIUS = 5;

const SHIP_MODULE_FALLBACK_TITLES: Record<ShipModuleType, string> = {
  ship_reactor: 'Ship Reactor',
  ship_beam: 'Ship Structural Beam',
  ship_engine: 'Ship Thruster Engine',
  ship_ai_core: 'Ship Computer & Sensor Core',
  ship_casket: 'Ship Cryptosleep Casket',
};

export interface DepotInventorySummaryRow {
  key:
    | 'coats'
    | 'helmets'
    | 'weapons'
    | 'manuals'
    | 'sculptures'
    | 'medicine'
    | 'meals';
  label: string;
  count: number;
}

export interface DepotTileContextViewModel {
  kind: 'depot';
  tx: number;
  ty: number;
  tileType: 'shelf' | 'stockpile';
  structureType: StructureType | null;
  title: string;
  indoors: boolean;
  enclosureBadge: 'Indoor Depot' | 'Open Stockpile';
  enclosureNote: string;
  hp: number | null;
  maxHp: number | null;
  isDamaged: boolean;
  markedForDeconstruct: boolean;
  canDeconstruct: boolean;
  indoorShelfCount: number;
  indoorStockpileCount: number;
  foldedCoats: number;
  storedHelmets: number;
  armoryWeapons: number;
  frontierManuals: number;
  carvedSculptures: number;
  medicine: number;
  meals: number;
  totalStoredItems: number;
  inventoryRows: DepotInventorySummaryRow[];
}

export interface StarshipChecklistRow {
  key: 'reactor' | 'beams' | 'engines' | 'ai_core' | 'caskets' | 'power';
  label: string;
  progressText: string;
  met: boolean;
}

export interface StarshipTileContextViewModel {
  kind: 'starship';
  tx: number;
  ty: number;
  moduleType: ShipModuleType;
  title: string;
  hp: number;
  maxHp: number;
  isDamaged: boolean;
  connected: boolean;
  connectionBadge: 'Connected to Hull' | 'Detached';
  hullComplete: boolean;
  powerReady: boolean;
  availablePowerW: number;
  requiredPowerW: number;
  launchActive: boolean;
  launchProgress: number;
  launchWavesSpawned: number;
  canLaunch: boolean;
  markedForDeconstruct: boolean;
  canDeconstruct: boolean;
  checklist: StarshipChecklistRow[];
  missingReasons: string[];
  detachedModules: number;
}

export type MachineActionKind =
  | 'dispense_paste'
  | 'brew_ale'
  | 'refine_chemfuel'
  | 'fabricate_component';

export interface MachineActionView {
  kind: MachineActionKind;
  label: string;
  costLabel: string;
  feedstock?: 'wood' | 'raw_food';
  canRun: boolean;
  disabledReason: string | null;
}

export interface MachineTileContextViewModel {
  kind: 'machine';
  tx: number;
  ty: number;
  structureType: StructureType;
  title: string;
  description: string;
  hp: number;
  maxHp: number;
  isDamaged: boolean;
  electric: boolean;
  powerDrawW: number;
  powerTag: string;
  brokenDown: boolean;
  gridPowered: boolean;
  solarFlare: boolean;
  operational: boolean;
  statusBadge: 'Broken Down' | 'Powered' | 'Unpowered' | 'Operational' | 'Deconstructing';
  componentsAvailable: number;
  canRepair: boolean;
  repairLabel: string;
  repairDisabledReason: string | null;
  toolCabinetCount: number;
  workSpeedMultiplier: number;
  workSpeedBonusPct: number;
  multiAnalyzerLinked: boolean;
  researchSpeedMultiplier: number;
  linkBonusLabel: string | null;
  hydroponicsYieldPerDay: number | null;
  machineAction: MachineActionView | null;
  markedForDeconstruct: boolean;
  canDeconstruct: boolean;
}

export type TileContextViewModel =
  | DepotTileContextViewModel
  | StarshipTileContextViewModel
  | MachineTileContextViewModel;

function isValidGrid(state: GameState | null | undefined): state is GameState {
  return Boolean(
    state &&
      Array.isArray(state.tiles) &&
      state.tiles.length > 0 &&
      typeof state.width === 'number' &&
      state.width > 0 &&
      typeof state.height === 'number' &&
      state.height > 0
  );
}

function isOperationalShipTile(tile: Tile | undefined | null): boolean {
  if (!tile || !tile.structure) return false;
  if (!SHIP_MODULE_TYPES.has(tile.structure.type)) return false;
  if ((tile.structure.hp ?? 0) <= 0) return false;
  if (tile.designation === 'deconstruct' || (tile.fire ?? 0) > 0) return false;
  return true;
}

function isTileConnectedToReactor(
  state: GameState,
  reactorTile: { x: number; y: number } | null,
  tx: number,
  ty: number
): boolean {
  if (!reactorTile) return false;
  const target = state.tiles[ty]?.[tx];
  if (!isOperationalShipTile(target)) return false;
  if (reactorTile.x === tx && reactorTile.y === ty) return true;

  const w = state.width;
  const h = state.height;
  const startTile = state.tiles[reactorTile.y]?.[reactorTile.x];
  if (!isOperationalShipTile(startTile)) return false;

  const visited = new Set<number>([reactorTile.y * w + reactorTile.x]);
  const queue: Array<{ x: number; y: number }> = [{ x: reactorTile.x, y: reactorTile.y }];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    const neighbors = [
      [cur.x + 1, cur.y],
      [cur.x - 1, cur.y],
      [cur.x, cur.y + 1],
      [cur.x, cur.y - 1],
    ];
    for (let i = 0; i < 4; i++) {
      const nx = neighbors[i][0];
      const ny = neighbors[i][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const key = ny * w + nx;
      if (visited.has(key)) continue;
      const nt = state.tiles[ny]?.[nx];
      if (!isOperationalShipTile(nt)) continue;
      if (nx === tx && ny === ty) return true;
      visited.add(key);
      queue.push({ x: nx, y: ny });
    }
  }

  return false;
}

/**
 * Pure zero-mutation context view-model builder for 1-tap map tile inspection.
 * Returns null for empty or non-depot/non-starship tiles; returns a structured
 * view model for Indoor Shelves, Stockpiles, and Modular Starship modules.
 */
export function buildTileContextViewModel(
  state: GameState,
  tx: number,
  ty: number
): TileContextViewModel | null {
  if (!isValidGrid(state)) return null;
  if (!Number.isInteger(tx) || !Number.isInteger(ty)) return null;
  if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return null;

  const tile = state.tiles[ty]?.[tx];
  if (!tile) return null;

  const isManual = !handsFreeActive(state) && !state.autopilot?.enabled;
  const st = tile.structure;
  const stType = st?.type as string | undefined;

  // 1. Modular Starship module tile
  if (st && stType && SHIP_MODULE_TYPES.has(stType)) {
    const moduleType = stType as ShipModuleType;
    const structDef = STRUCTURES[moduleType];
    const title = structDef?.name ?? SHIP_MODULE_FALLBACK_TITLES[moduleType];
    const hp = Math.max(0, Math.ceil(st.hp ?? 0));
    const maxHp = Math.max(1, Math.round(st.maxHp ?? structDef?.maxHp ?? 300));
    const isDamaged = hp < maxHp;
    const markedForDeconstruct = tile.designation === 'deconstruct';

    const checklist = getModularShipChecklist(state);
    const connected = isTileConnectedToReactor(state, checklist.reactorTile, tx, ty);
    const connectionBadge: 'Connected to Hull' | 'Detached' = connected
      ? 'Connected to Hull'
      : 'Detached';

    const launch = launchStatus(state) as ReturnType<typeof launchStatus> & {
      canLaunch?: boolean;
    };
    const pwr = getColonyPower(state);
    const solarFlare = state.weather?.type === 'solar_flare';
    const relicMods = getRelicEffectModifiers(state);
    const solarW =
      !solarFlare && state.hour >= 6 && state.hour <= 19
        ? countBuiltStructure(state, 'solar_panel') * 420 * relicMods.solarMult
        : 0;
    const batteryW =
      !solarFlare && pwr.storedWh >= 60 ? countBuiltStructure(state, 'battery') * 320 : 0;
    const launchActive = Boolean(state.shipLaunch?.active);
    const requiredPowerW = launchActive ? pwr.demand : pwr.demand + 200;
    const availablePowerW = Math.round(solarW + batteryW);
    const powerReady = !solarFlare && availablePowerW >= requiredPowerW && (!launchActive || pwr.powered);

    const hasMobileCrew = Array.isArray(state.pawns)
      ? state.pawns.some(
          (p) => p && p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
        )
      : false;

    const computedCanLaunch = Boolean(
      !launchActive &&
        !state.victory &&
        !state.gameOver &&
        launch.reactor &&
        checklist.hullComplete &&
        powerReady &&
        hasMobileCrew &&
        !solarFlare
    );
    const canLaunch =
      typeof launch.canLaunch === 'boolean' ? launch.canLaunch && computedCanLaunch : computedCanLaunch;

    const checklistRows: StarshipChecklistRow[] = [
      {
        key: 'reactor',
        label: 'Reactor',
        progressText: `${Math.min(checklist.connectedReactors, 1)}/1`,
        met: checklist.hasReactor,
      },
      {
        key: 'beams',
        label: 'Beams',
        progressText: `${checklist.connectedBeams}/${checklist.requiredBeams}`,
        met: checklist.connectedBeams >= checklist.requiredBeams,
      },
      {
        key: 'engines',
        label: 'Engines',
        progressText: `${checklist.connectedEngines}/${checklist.requiredEngines}`,
        met: checklist.connectedEngines >= checklist.requiredEngines,
      },
      {
        key: 'ai_core',
        label: 'AI Core',
        progressText: `${checklist.connectedAiCores}/${checklist.requiredAiCores}`,
        met: checklist.connectedAiCores >= checklist.requiredAiCores,
      },
      {
        key: 'caskets',
        label: 'Caskets',
        progressText: `${checklist.connectedCaskets}/${checklist.requiredCaskets}`,
        met: checklist.connectedCaskets >= checklist.requiredCaskets,
      },
      {
        key: 'power',
        label: 'Power',
        progressText: solarFlare ? 'Solar Flare' : `${availablePowerW}W / ${requiredPowerW}W`,
        met: powerReady,
      },
    ];

    const missingReasons: string[] = [...checklist.missingReasons];
    if (!connected && checklist.hasReactor && !missingReasons.some((r) => /detached/i.test(r))) {
      missingReasons.push('Connect this module orthogonally to the Ship Reactor with Structural Beams.');
    }
    if (solarFlare) {
      missingReasons.push('Wait for the solar flare to pass before igniting the Ship Reactor.');
    } else if (!powerReady) {
      missingReasons.push('Build Solar Panels or Batteries to sustain +200W reactor launch power.');
    }
    if (!hasMobileCrew) {
      missingReasons.push('At least one healthy colonist must be at camp to launch.');
    }

    return {
      kind: 'starship',
      tx,
      ty,
      moduleType,
      title,
      hp,
      maxHp,
      isDamaged,
      connected,
      connectionBadge,
      hullComplete: checklist.hullComplete,
      powerReady,
      availablePowerW,
      requiredPowerW,
      launchActive,
      launchProgress: Math.max(0, Math.min(100, Math.floor(state.shipLaunch?.progress ?? 0))),
      launchWavesSpawned: state.shipLaunch?.wavesSpawned ?? 0,
      canLaunch,
      markedForDeconstruct,
      canDeconstruct: isManual && !markedForDeconstruct && !launchActive,
      checklist: checklistRows,
      missingReasons,
      detachedModules: checklist.detachedModules,
    };
  }

  // 2. Indoor Shelf / Stockpile tile
  const isShelfStructure = stType === 'shelf';
  const isStockpileStructure = stType === 'stockpile';
  const isStockpileZone = !st && tile.zone === 'stockpile';

  if (isShelfStructure || isStockpileStructure || isStockpileZone) {
    const indoors = isTileIndoors(state, tx, ty);
    const tileType: 'shelf' | 'stockpile' = isShelfStructure ? 'shelf' : 'stockpile';
    const title = isShelfStructure
      ? STRUCTURES.shelf?.name ?? 'Storage Shelf'
      : indoors
        ? 'Indoor Stockpile'
        : 'Stockpile Zone';
    const enclosureBadge: 'Indoor Depot' | 'Open Stockpile' = indoors
      ? 'Indoor Depot'
      : 'Open Stockpile';
    const enclosureNote = indoors
      ? 'Enclosed & roofed depot protecting coats, helmets, weapons, manuals & meals.'
      : 'Outdoors — enclose with walls & a door to shelter goods as an Indoor Depot.';

    const hp = st ? Math.max(0, Math.ceil(st.hp ?? 0)) : null;
    const maxHp = st ? Math.max(1, Math.round(st.maxHp ?? STRUCTURES.shelf?.maxHp ?? 100)) : null;
    const isDamaged = hp !== null && maxHp !== null && hp < maxHp;
    const markedForDeconstruct = Boolean(st && tile.designation === 'deconstruct');

    const inv = getIndoorDepotInventory(state);
    const foldedCoats = inv.coats.length;
    const storedHelmets = Array.isArray(state.helmetStash)
      ? state.helmetStash.filter((h) => Boolean(h && typeof h.id === 'string' && HELMETS[h.kind])).length
      : 0;
    const armoryWeapons = Object.values(inv.weapons).reduce((sum, n) => sum + n, 0);
    const frontierManuals = inv.manuals.length;
    const carvedSculptures = inv.sculptures.length;
    const medicine = inv.medicine;
    const meals = inv.meals;

    const inventoryRows: DepotInventorySummaryRow[] = [
      { key: 'coats', label: 'Folded Coats', count: foldedCoats },
      { key: 'helmets', label: 'Stored Helmets', count: storedHelmets },
      { key: 'weapons', label: 'Armory Weapons', count: armoryWeapons },
      { key: 'manuals', label: 'Frontier Manuals', count: frontierManuals },
      { key: 'sculptures', label: 'Carved Sculptures', count: carvedSculptures },
      { key: 'medicine', label: 'Medicine', count: medicine },
      { key: 'meals', label: 'Meals', count: meals },
    ];

    const totalStoredItems = inventoryRows.reduce((sum, r) => sum + r.count, 0);

    return {
      kind: 'depot',
      tx,
      ty,
      tileType,
      structureType: isShelfStructure ? 'shelf' : null,
      title,
      indoors,
      enclosureBadge,
      enclosureNote,
      hp,
      maxHp,
      isDamaged,
      markedForDeconstruct,
      canDeconstruct: Boolean(st && isManual && !markedForDeconstruct),
      indoorShelfCount: inv.indoorShelfCount,
      indoorStockpileCount: inv.indoorStockpileCount,
      foldedCoats,
      storedHelmets,
      armoryWeapons,
      frontierManuals,
      carvedSculptures,
      medicine,
      meals,
      totalStoredItems,
      inventoryRows,
    };
  }

  // 3. Wave 26/27 Production & Link Machines OR ANY broken electric machine
  if (st && stType && (MACHINE_CONTEXT_STRUCTURES.has(stType) || st.brokenDown === true)) {
    const structureType = stType as StructureType;
    const structDef = STRUCTURES[structureType];
    const title = structDef?.name ?? 'Colony Machine';
    const description = structDef?.description ?? '';
    const hp = Math.max(0, Math.ceil(st.hp ?? 0));
    const maxHp = Math.max(1, Math.round(st.maxHp ?? structDef?.maxHp ?? 120));
    const isDamaged = hp < maxHp;
    const electric = isElectricMachineStructure(structureType);
    const powerDrawW = Math.max(0, Math.round(structDef?.powerDraw ?? 0));
    const powerTag = electric ? `Electric (${powerDrawW}W)` : 'Non-Electric (0W)';
    const brokenDown = st.brokenDown === true;
    const markedForDeconstruct = tile.designation === 'deconstruct';
    const burning = (tile.fire ?? 0) > 0;
    const campaignLocked = Boolean(state.gameOver || state.victory);
    const solarFlare = state.weather?.type === 'solar_flare';

    const canQueryEngine = Boolean(state.weather && state.shipLaunch);
    const gridPowered = canQueryEngine ? getColonyPower(state).powered : false;
    const operational =
      hp > 0 && !brokenDown && !markedForDeconstruct && !burning && (!electric || gridPowered);

    const statusBadge: MachineTileContextViewModel['statusBadge'] = brokenDown
      ? 'Broken Down'
      : markedForDeconstruct
        ? 'Deconstructing'
        : electric
          ? gridPowered
            ? 'Powered'
            : 'Unpowered'
          : 'Operational';

    const componentsAvailable = Math.max(0, Math.floor(state.resources?.component ?? 0));
    const repairLabel = 'Repair Machine (1 Component)';
    const canRepair = brokenDown && !campaignLocked && componentsAvailable >= 1;
    const repairDisabledReason = !brokenDown
      ? null
      : campaignLocked
        ? 'Campaign ended'
        : componentsAvailable < 1
          ? 'Need 1 Component'
          : null;

    // Live workshop link bonus via getWorkshopLinkBonus (strictly read-only)
    const rawBonus = canQueryEngine
      ? getWorkshopLinkBonus(state, tx, ty)
      : {
          toolCabinetCount: 0,
          workSpeedMultiplier: 1.0,
          multiAnalyzerLinked: false,
          researchSpeedMultiplier: 1.0,
        };
    const toolCabinetCount = rawBonus.toolCabinetCount;
    const workSpeedMultiplier = rawBonus.workSpeedMultiplier;
    const workSpeedBonusPct = Math.max(0, Math.round((workSpeedMultiplier - 1) * 100));

    let multiAnalyzerLinked = rawBonus.multiAnalyzerLinked;
    let researchSpeedMultiplier = rawBonus.researchSpeedMultiplier;

    if (structureType === 'multi_analyzer' && operational && !solarFlare && canQueryEngine) {
      // Check if an operational Research Desk within link radius benefits from this Multi-Analyzer
      outer: for (let ry = Math.max(0, ty - WORKSHOP_LINK_RADIUS); ry <= Math.min(state.height - 1, ty + WORKSHOP_LINK_RADIUS); ry++) {
        const row = state.tiles[ry];
        if (!row) continue;
        for (let rx = Math.max(0, tx - WORKSHOP_LINK_RADIUS); rx <= Math.min(state.width - 1, tx + WORKSHOP_LINK_RADIUS); rx++) {
          if (rx === tx && ry === ty) continue;
          if (Math.hypot(rx - tx, ry - ty) > WORKSHOP_LINK_RADIUS + 1e-6) continue;
          const rt = row[rx];
          if (
            rt?.structure?.type === 'research_bench' &&
            rt.structure.hp > 0 &&
            !rt.fire &&
            rt.designation !== 'deconstruct' &&
            getWorkshopLinkBonus(state, rx, ry).multiAnalyzerLinked
          ) {
            multiAnalyzerLinked = true;
            researchSpeedMultiplier = 1.2;
            break outer;
          }
        }
      }
    }

    let linkBonusLabel: string | null = null;
    if (multiAnalyzerLinked) {
      linkBonusLabel = 'Multi-Analyzer Linked (+20% Research)';
    } else if (structureType === 'multi_analyzer') {
      linkBonusLabel = brokenDown
        ? 'Research Link Offline (Broken Down)'
        : !gridPowered
          ? 'Research Link Offline (Unpowered)'
          : 'Place within 5 tiles of Research Desk (+20% Research)';
    } else if (structureType === 'tool_cabinet') {
      let linkedWorkshops = 0;
      if (operational) {
        for (let wy = Math.max(0, ty - WORKSHOP_LINK_RADIUS); wy <= Math.min(state.height - 1, ty + WORKSHOP_LINK_RADIUS); wy++) {
          const row = state.tiles[wy];
          if (!row) continue;
          for (let wx = Math.max(0, tx - WORKSHOP_LINK_RADIUS); wx <= Math.min(state.width - 1, tx + WORKSHOP_LINK_RADIUS); wx++) {
            if (wx === tx && wy === ty) continue;
            if (Math.hypot(wx - tx, wy - ty) > WORKSHOP_LINK_RADIUS + 1e-6) continue;
            const wt = row[wx];
            if (
              wt?.structure &&
              wt.structure.hp > 0 &&
              !wt.structure.brokenDown &&
              !wt.fire &&
              wt.designation !== 'deconstruct' &&
              WORKSHOP_LINK_RECEIVERS.has(wt.structure.type)
            ) {
              linkedWorkshops += 1;
            }
          }
        }
      }
      linkBonusLabel =
        linkedWorkshops > 0
          ? `Tool Cabinets: ${Math.min(2, toolCabinetCount + 1)}/2 (+${Math.min(24, (toolCabinetCount + 1) * 12)}% Work · ${linkedWorkshops} ${linkedWorkshops === 1 ? 'Workshop' : 'Workshops'})`
          : `Tool Cabinets: ${toolCabinetCount}/2 (+${workSpeedBonusPct}% Work)`;
    } else {
      linkBonusLabel = `Tool Cabinets: ${toolCabinetCount}/2 (+${workSpeedBonusPct}% Work)`;
    }

    const hydroponicsYieldPerDay =
      structureType === 'hydroponics_basin'
        ? canQueryEngine
          ? getHydroponicsYieldPerDay(state)
          : 0
        : null;

    // Machine-specific 1-tap paid action when not broken down
    let machineAction: MachineActionView | null = null;
    if (!brokenDown) {
      const rawFood = Math.max(0, Math.floor(state.resources?.raw_food ?? 0));
      const wood = Math.max(0, Math.floor(state.resources?.wood ?? 0));
      const steel = Math.max(0, Math.floor(state.resources?.steel ?? 0));
      const baseBlockReason = campaignLocked
        ? 'Campaign ended'
        : markedForDeconstruct
          ? 'Marked for deconstruction'
          : burning
            ? 'Extinguish fire first'
            : electric && solarFlare
              ? 'Offline during Solar Flare'
              : electric && !gridPowered
                ? `Requires grid power (${powerDrawW}W)`
                : null;

      if (structureType === 'nutrient_paste') {
        const disabledReason = baseBlockReason ?? (rawFood < 4 ? 'Need 4 Raw Food' : null);
        machineAction = {
          kind: 'dispense_paste',
          label: 'Dispense 4 Paste Meals',
          costLabel: '4 Raw Food',
          canRun: disabledReason === null,
          disabledReason,
        };
      } else if (structureType === 'brewery') {
        let brewCooldownReason: string | null = null;
        if (
          state.lastAleBrewAt !== undefined &&
          Number.isFinite(state.lastAleBrewAt) &&
          typeof state.gameTime === 'number' &&
          state.gameTime >= state.lastAleBrewAt &&
          state.gameTime - state.lastAleBrewAt < ALE_BREW_COOLDOWN_SEC
        ) {
          const remHours = Math.max(
            1,
            Math.ceil(((ALE_BREW_COOLDOWN_SEC - (state.gameTime - state.lastAleBrewAt)) / SECONDS_PER_DAY) * 24)
          );
          brewCooldownReason = `Fermenting (${remHours}h cooldown)`;
        }
        const materialReason =
          rawFood < 4 && wood < 2
            ? 'Need 4 Raw Food & 2 Wood'
            : rawFood < 4
              ? 'Need 4 Raw Food'
              : wood < 2
                ? 'Need 2 Wood'
                : null;
        const disabledReason = baseBlockReason ?? brewCooldownReason ?? materialReason;
        machineAction = {
          kind: 'brew_ale',
          label: 'Brew Frontier Ale',
          costLabel: '4 Raw Food + 2 Wood',
          canRun: disabledReason === null,
          disabledReason,
        };
      } else if (structureType === 'biofuel_refinery') {
        const feedstock: 'wood' | 'raw_food' | undefined =
          wood >= 12 ? 'wood' : rawFood >= 10 ? 'raw_food' : undefined;
        const costLabel =
          feedstock === 'wood'
            ? '12 Wood'
            : feedstock === 'raw_food'
              ? '10 Raw Food'
              : '12 Wood or 10 Raw Food';
        const disabledReason =
          baseBlockReason ?? (!feedstock ? 'Need 12 Wood or 10 Raw Food' : null);
        machineAction = {
          kind: 'refine_chemfuel',
          label: 'Refine 8 Chemfuel',
          costLabel,
          feedstock,
          canRun: disabledReason === null,
          disabledReason,
        };
      } else if (structureType === 'fabrication_bench') {
        const disabledReason = baseBlockReason ?? (steel < 10 ? 'Need 10 Steel' : null);
        machineAction = {
          kind: 'fabricate_component',
          label: 'Fabricate 1 Component',
          costLabel: '10 Steel',
          canRun: disabledReason === null,
          disabledReason,
        };
      }
    }

    return {
      kind: 'machine',
      tx,
      ty,
      structureType,
      title,
      description,
      hp,
      maxHp,
      isDamaged,
      electric,
      powerDrawW,
      powerTag,
      brokenDown,
      gridPowered,
      solarFlare,
      operational,
      statusBadge,
      componentsAvailable,
      canRepair,
      repairLabel,
      repairDisabledReason,
      toolCabinetCount,
      workSpeedMultiplier,
      workSpeedBonusPct,
      multiAnalyzerLinked,
      researchSpeedMultiplier,
      linkBonusLabel,
      hydroponicsYieldPerDay,
      machineAction,
      markedForDeconstruct,
      canDeconstruct: isManual && !markedForDeconstruct,
    };
  }

  return null;
}

export interface TileContextCardProps {
  state: GameState;
  tx: number;
  ty: number;
  compactLandscape?: boolean;
  onClose: () => void;
  onOpenDepotLedger: () => void;
  onDeconstruct: (tx: number, ty: number, title: string) => void;
  onLaunchStarship: () => void;
  onOpenLaunchStatus?: () => void;
  onMutate?: () => void;
}

export function TileContextCard({
  state,
  tx,
  ty,
  compactLandscape = false,
  onClose,
  onOpenDepotLedger,
  onDeconstruct,
  onLaunchStarship,
  onOpenLaunchStatus,
  onMutate,
}: TileContextCardProps) {
  const [actionTick, setActionTick] = useState(0);
  const [machineFeedback, setMachineFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setMachineFeedback(null);
  }, [tx, ty]);

  const vm = useMemo(() => buildTileContextViewModel(state, tx, ty), [
    state,
    tx,
    ty,
    actionTick,
    state.gridVersion,
    state.resources.wood,
    state.resources.steel,
    state.resources.raw_food,
    state.resources.meal,
    state.resources.medicine,
    state.resources.silver,
    state.resources.component,
    state.resources.chemfuel,
    state.batteryCharge,
    state.hour,
    state.lastAleBrewAt,
    state.shipLaunch.active,
    state.shipLaunch.progress,
    state.shipLaunch.wavesSpawned,
    state.helmetStash?.length,
    state.wardrobe?.shelf?.length,
    state.wardrobe?.manuals?.length,
    state.wardrobe?.sculptures?.length,
    state.autopilot?.enabled,
    state.weather?.type,
  ]);

  if (!vm) return null;

  const handleRepairMachine = () => {
    if (vm.kind !== 'machine') return;
    const ok = repairBrokenMachine(state, vm.tx, vm.ty);
    setMachineFeedback(
      ok
        ? { ok: true, text: `Repaired ${vm.title} (-1 Component).` }
        : { ok: false, text: vm.repairDisabledReason ?? `Could not repair ${vm.title}.` }
    );
    setActionTick((t) => t + 1);
    if (ok) onMutate?.();
  };

  const handleMachineAction = () => {
    if (vm.kind !== 'machine' || !vm.machineAction) return;
    const action = vm.machineAction;
    let ok = false;
    let reason = action.disabledReason ?? 'Action unavailable.';
    if (action.kind === 'dispense_paste') {
      const res = dispenseNutrientPasteMeal(state);
      ok = res.ok;
      reason = res.reason;
    } else if (action.kind === 'brew_ale') {
      const res = brewFrontierAleAtBrewery(state);
      ok = res.ok;
      reason = res.reason;
    } else if (action.kind === 'refine_chemfuel') {
      const res = craftChemfuelAtRefinery(state, action.feedstock ?? 'wood');
      ok = res.ok;
      reason = res.reason;
    } else if (action.kind === 'fabricate_component') {
      const res = fabricateComponentAtBench(state);
      ok = res.ok;
      reason = res.reason;
    }
    setMachineFeedback({ ok, text: reason });
    setActionTick((t) => t + 1);
    if (ok) onMutate?.();
  };

  return (
    <section
      data-testid="tile-context-card"
      data-tile-context-kind={vm.kind}
      aria-label={`${vm.title} inspector`}
      style={{
        maxHeight: 'min(58dvh, calc(100dvh - 148px - var(--sat) - var(--sab)))',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
      }}
      className={`pointer-events-auto w-full rim-panel-warm rounded-2xl border border-[#E8AD55]/75 px-3 py-2.5 shadow-2xl space-y-2 text-xs ${
        compactLandscape
          ? 'max-w-[min(560px,calc(100vw-84px))] self-start mr-[68px]'
          : 'max-w-[min(374px,calc(100vw-16px))] sm:max-w-xl'
      }`}
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {vm.kind === 'starship' ? (
              <BuildIcon type={vm.moduleType} className="w-4 h-4 shrink-0" />
            ) : vm.structureType ? (
              <BuildIcon type={vm.structureType} className="w-4 h-4 shrink-0" />
            ) : (
              <Package className="w-4 h-4 text-[#E8AD55] shrink-0" aria-hidden />
            )}
            <span className="rim-display text-sm font-bold text-[#F1EDE2] leading-tight truncate">
              {vm.title}
            </span>

            {vm.kind === 'depot' ? (
              <span
                data-testid="tile-context-enclosure-badge"
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-bold leading-none ${
                  vm.indoors
                    ? 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                    : 'bg-[#2B2016] border-[#F1A543]/65 text-[#FFD08A]'
                }`}
              >
                {vm.indoors ? (
                  <Home className="w-3 h-3 shrink-0" aria-hidden />
                ) : (
                  <Sun className="w-3 h-3 shrink-0" aria-hidden />
                )}
                <span>{vm.enclosureBadge}</span>
              </span>
            ) : vm.kind === 'starship' ? (
              <span
                data-testid="tile-context-connection-badge"
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-bold leading-none ${
                  vm.connected
                    ? 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                    : 'bg-[#351E19] border-[#E56358]/65 text-[#FFB4AC]'
                }`}
              >
                {vm.connected ? (
                  <Link2 className="w-3 h-3 shrink-0" aria-hidden />
                ) : (
                  <Unlink2 className="w-3 h-3 shrink-0" aria-hidden />
                )}
                <span>{vm.connectionBadge}</span>
              </span>
            ) : (
              <>
                <span
                  data-testid="tile-context-machine-status-badge"
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-bold leading-none ${
                    vm.brokenDown
                      ? 'bg-[#351E19] border-[#E56358]/70 text-[#FFB4AC]'
                      : vm.operational
                        ? 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                        : 'bg-[#2B2016] border-[#F1A543]/65 text-[#FFD08A]'
                  }`}
                >
                  {vm.brokenDown ? (
                    <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden />
                  ) : vm.electric ? (
                    <Zap className="w-3 h-3 shrink-0" aria-hidden />
                  ) : (
                    <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden />
                  )}
                  <span>{vm.statusBadge}</span>
                </span>
                <span
                  data-testid="tile-context-power-tag"
                  className={`px-1.5 py-0.5 rounded-md border text-[11px] font-semibold leading-none ${
                    vm.electric
                      ? 'bg-[#13262E]/85 border-[#65B5CE]/50 text-[#98DBEC]'
                      : 'bg-[#11191C]/75 border-[#3E5056]/70 text-[#AEC0C1]'
                  }`}
                >
                  {vm.powerTag}
                </span>
              </>
            )}

            {vm.hp !== null && vm.maxHp !== null && (
              <span
                data-testid="tile-context-hp"
                className={`px-1.5 py-0.5 rounded-md border text-[11px] font-bold rf-nums leading-none ${
                  vm.isDamaged
                    ? 'bg-[#B9382F]/25 border-[#E56358]/55 text-[#F08076]'
                    : 'bg-[#11191C]/75 border-[#3E5056]/70 text-[#C9D6D9]'
                }`}
              >
                HP {vm.hp}/{vm.maxHp}
              </span>
            )}

            {vm.markedForDeconstruct && vm.kind !== 'machine' && (
              <span className="px-1.5 py-0.5 rounded-md bg-[#B9382F]/25 border border-[#E56358]/55 text-[#FFB4AC] text-[10px] font-bold leading-none">
                Deconstructing
              </span>
            )}
          </div>

          {vm.kind === 'depot' && (
            <p className="text-[11px] text-[#AEC0C1] leading-snug">{vm.enclosureNote}</p>
          )}
          {vm.kind === 'machine' && vm.description && (
            <p className="text-[11px] text-[#AEC0C1] leading-snug">{vm.description}</p>
          )}
        </div>

        <button
          type="button"
          data-testid="tile-context-close-btn"
          onClick={onClose}
          aria-label="Close tile inspector"
          className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body: Indoor Shelf / Stockpile Inventory Summary */}
      {vm.kind === 'depot' && (
        <div
          data-testid="tile-context-depot-inventory"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
        >
          {vm.inventoryRows.map((row) => (
            <div
              key={row.key}
              className="min-w-0 rounded-lg bg-[#11191C]/80 border border-[#3E5056]/60 px-2 py-1 flex items-center justify-between gap-1.5"
            >
              <span className="text-[11px] text-[#AEC0C1] truncate">{row.label}</span>
              <span
                className={`text-xs font-bold rf-nums shrink-0 ${
                  row.count > 0 ? 'text-[#F1EDE2]' : 'text-[#74888B]'
                }`}
              >
                {row.count}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Body: Modular Starship 5-System + Power Checklist */}
      {vm.kind === 'starship' && (
        <div className="space-y-1.5">
          {vm.launchActive && (
            <div className="rounded-lg bg-[#13262E]/90 border border-[#65B5CE]/60 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-[#98DBEC] flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
                <span>Reactor Charging</span>
              </span>
              <span className="rf-nums font-bold text-[#F1EDE2]">
                {vm.launchProgress}% · Wave {vm.launchWavesSpawned}/3
              </span>
            </div>
          )}

          <div
            data-testid="tile-context-ship-checklist"
            className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
          >
            {vm.checklist.map((item) => (
              <div
                key={item.key}
                className={`min-w-0 rounded-lg border px-2 py-1 flex items-center justify-between gap-1.5 ${
                  item.met
                    ? 'bg-[#172821]/85 border-[#71BD88]/50 text-[#C8F3D6]'
                    : 'bg-[#11191C]/80 border-[#3E5056]/70 text-[#D4E0E0]'
                }`}
              >
                <span className="flex items-center gap-1 min-w-0">
                  {item.met ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#71BD88] shrink-0" aria-hidden />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-[#F1A543] shrink-0" aria-hidden />
                  )}
                  <span className="text-[11px] font-semibold truncate">{item.label}</span>
                </span>
                <span className="text-[11px] font-bold rf-nums shrink-0">{item.progressText}</span>
              </div>
            ))}
          </div>

          {vm.missingReasons.length > 0 && (
            <div
              data-testid="tile-context-ship-missing"
              className="rounded-lg bg-[#2B2016]/85 border border-[#F1A543]/50 px-2.5 py-1.5 space-y-0.5 text-[11px] text-[#FFD08A]"
            >
              {vm.missingReasons.slice(0, 3).map((reason, idx) => (
                <div key={idx} className="leading-snug">
                  • {reason}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Body: Production / Link / Broken Electric Machine Status & Controls */}
      {vm.kind === 'machine' && (
        <div data-testid="tile-context-machine-details" className="space-y-1.5">
          {vm.linkBonusLabel && (
            <div
              data-testid="tile-context-link-bonus"
              className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold ${
                vm.multiAnalyzerLinked || vm.workSpeedBonusPct > 0
                  ? 'bg-[#172821]/85 border-[#71BD88]/50 text-[#C8F3D6]'
                  : 'bg-[#11191C]/80 border-[#3E5056]/70 text-[#C9D6D9]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
              <span className="min-w-0 leading-snug">{vm.linkBonusLabel}</span>
            </div>
          )}

          {vm.hydroponicsYieldPerDay !== null && (
            <div className="rounded-lg bg-[#13262E]/85 border border-[#65B5CE]/45 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-[#98DBEC] font-semibold">Colony Hydroponics Output</span>
              <span className="font-bold text-[#F1EDE2] rf-nums">
                +{vm.hydroponicsYieldPerDay} Raw Food/day
              </span>
            </div>
          )}

          {vm.brokenDown && (
            <div
              data-testid="tile-context-breakdown-banner"
              className="rounded-lg bg-[#351E19]/90 border border-[#E56358]/60 px-2.5 py-1.5 space-y-0.5 text-[11px]"
            >
              <div className="flex items-center justify-between gap-2 font-bold text-[#FFB4AC]">
                <span>Electrical Breakdown</span>
                <span className="rf-nums text-[#F1EDE2]">
                  Components: {vm.componentsAvailable}
                </span>
              </div>
              <div className="text-[#FFD08A] leading-snug">
                {vm.repairDisabledReason
                  ? `${vm.repairDisabledReason} to restore operation.`
                  : 'Spend 1 Component to immediately restore this machine.'}
              </div>
            </div>
          )}

          {!vm.brokenDown && vm.machineAction && (
            <div className="rounded-lg bg-[#11191C]/80 border border-[#3E5056]/70 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
              <span className="text-[#AEC0C1]">
                Cost: <strong className="text-[#F1EDE2]">{vm.machineAction.costLabel}</strong>
              </span>
              {vm.machineAction.disabledReason && (
                <span
                  data-testid="tile-context-machine-action-reason"
                  className="font-semibold text-[#FFD08A]"
                >
                  {vm.machineAction.disabledReason}
                </span>
              )}
            </div>
          )}

          {machineFeedback && (
            <div
              role="status"
              data-testid="tile-context-machine-feedback"
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border ${
                machineFeedback.ok
                  ? 'bg-[#172821] border-[#71BD88]/45 text-[#9CE3B2]'
                  : 'bg-[#2A1D1B] border-[#E56358]/45 text-[#FFB4AC]'
              }`}
            >
              {machineFeedback.text}
            </div>
          )}
        </div>
      )}

      {/* 1-Tap Action Row (>= 44px tap targets) */}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {vm.kind === 'depot' && (
          <button
            type="button"
            data-testid="tile-context-open-depot-btn"
            onClick={onOpenDepotLedger}
            className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>Open Depot Ledger</span>
          </button>
        )}

        {vm.kind === 'starship' && vm.canLaunch && (
          <button
            type="button"
            data-testid="tile-context-launch-btn"
            onClick={onLaunchStarship}
            className="min-h-[44px] px-3.5 rounded-xl rim-btn-brass text-xs font-extrabold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Rocket className="w-4 h-4 shrink-0" aria-hidden />
            <span>Launch Starship</span>
          </button>
        )}

        {vm.kind === 'starship' && vm.launchActive && onOpenLaunchStatus && (
          <button
            type="button"
            data-testid="tile-context-launch-status-btn"
            onClick={onOpenLaunchStatus}
            className="min-h-[44px] px-3 rounded-xl bg-[#65B5CE]/25 border border-[#65B5CE] text-[#F1EDE2] text-xs font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Rocket className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>Launch Status</span>
          </button>
        )}

        {vm.kind === 'machine' && vm.brokenDown && (
          <button
            type="button"
            data-testid="tile-context-repair-machine-btn"
            disabled={!vm.canRepair}
            title={vm.repairDisabledReason ?? vm.repairLabel}
            onClick={handleRepairMachine}
            className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>{vm.repairLabel}</span>
          </button>
        )}

        {vm.kind === 'machine' && !vm.brokenDown && vm.machineAction && (
          <button
            type="button"
            data-testid={`tile-context-machine-action-${vm.machineAction.kind}`}
            disabled={!vm.machineAction.canRun}
            title={
              vm.machineAction.disabledReason ??
              `${vm.machineAction.label} (${vm.machineAction.costLabel})`
            }
            onClick={handleMachineAction}
            className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Cog className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>{vm.machineAction.label}</span>
          </button>
        )}

        {vm.canDeconstruct && (
          <button
            type="button"
            data-testid="tile-context-deconstruct-btn"
            onClick={() => onDeconstruct(vm.tx, vm.ty, vm.title)}
            className="min-h-[44px] px-3 rounded-xl rim-btn-steel border border-[#E56358]/50 text-[#FFB4AC] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>Deconstruct</span>
          </button>
        )}
      </div>
    </section>
  );
}
