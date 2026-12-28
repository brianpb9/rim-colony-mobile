import React, { useMemo } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Home,
  Link2,
  Package,
  Rocket,
  Sun,
  Trash2,
  Unlink2,
  X,
  Zap,
} from 'lucide-react';
import { handsFreeActive } from '../game/ai/living';
import { getIndoorDepotInventory } from '../game/ai/stockDelivery';
import { isAtCamp } from '../game/character/journey';
import { isTileIndoors } from '../game/colonyIndex';
import { HELMETS, STRUCTURES } from '../game/constants';
import {
  countBuiltStructure,
  getColonyPower,
  getModularShipChecklist,
  launchStatus,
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

export type TileContextViewModel =
  | DepotTileContextViewModel
  | StarshipTileContextViewModel;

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
}: TileContextCardProps) {
  const vm = useMemo(() => buildTileContextViewModel(state, tx, ty), [
    state,
    tx,
    ty,
    state.gridVersion,
    state.resources.meal,
    state.resources.medicine,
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
            ) : (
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

            {vm.markedForDeconstruct && (
              <span className="px-1.5 py-0.5 rounded-md bg-[#B9382F]/25 border border-[#E56358]/55 text-[#FFB4AC] text-[10px] font-bold leading-none">
                Deconstructing
              </span>
            )}
          </div>

          {vm.kind === 'depot' && (
            <p className="text-[11px] text-[#AEC0C1] leading-snug">{vm.enclosureNote}</p>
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
