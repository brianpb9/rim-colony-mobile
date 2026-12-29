// ============================================================================
// Wave 48 Track 2 — Master City Grid Blueprint Architect
//
// Pure, 100% deterministic city urban-planning module:
//   - Computes 6 distinct, non-overlapping orthogonal city districts anchored
//     to the colony camp center.
//   - Reserves 2-tile wide paved stone avenues (North-South Main Avenue,
//     East-West Grand Boulevard, North Schoolhouse Avenue, South Promenade)
//     that rooms NEVER overlap.
//   - Scores candidate building plots so new rooms align cleanly inside their
//     proper district block with front doors opening onto 2-tile avenues.
//   - Plans real-cost exterior avenue paving batches without ever overwriting
//     crops, walls, doors, stockpiles, or existing structures.
//   - Produces a pure read-only layout score & specialized room report.
// ============================================================================

import { campAnchor, getColonyIndex, isTileEnclosed } from '../colonyIndex';
import { STRUCTURES, WEAPONS } from '../constants';
import { canColonyReach, findNearestWalkable, isTileWalkable } from '../pathfinding';
import {
  STRUCTURES_TEMP_SAVE_VERSION,
  deserializeStructuresTempState,
} from './rimworldStructuresTemp';
import type { BiomeType, GameState, StructureType, Tile } from '../types';

export type MasterplanDistrictId =
  | 'residential_row'
  | 'industrial_xeno'
  | 'storage_quarter'
  | 'children_schoolhouse'
  | 'civic_square'
  | 'defense_ring';

export const MASTERPLAN_DISTRICT_IDS: readonly MasterplanDistrictId[] = [
  'residential_row',
  'industrial_xeno',
  'storage_quarter',
  'children_schoolhouse',
  'civic_square',
  'defense_ring',
] as const;

export interface MasterplanRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MasterplanAvenue {
  id: 'main_ns_avenue' | 'grand_ew_boulevard' | 'north_school_avenue' | 'south_promenade';
  name: string;
  orientation: 'ns' | 'ew';
  width: 2;
  primary: boolean;
  bounds: MasterplanRect;
}

export interface MasterplanDistrict {
  id: MasterplanDistrictId;
  name: string;
  description: string;
  bounds: MasterplanRect;
  rects: ReadonlyArray<MasterplanRect>;
  center: { x: number; y: number };
}

export interface CityMasterplan {
  anchor: { x: number; y: number };
  mapWidth: number;
  mapHeight: number;
  avenues: ReadonlyArray<MasterplanAvenue>;
  districts: Readonly<Record<MasterplanDistrictId, MasterplanDistrict>>;
  districtList: ReadonlyArray<MasterplanDistrict>;
  reservedAvenueTiles: ReadonlySet<string>;
  primaryAvenueTiles: ReadonlySet<string>;
}

export interface MasterplanAvenuePavingTile {
  x: number;
  y: number;
  structure: 'wood_floor' | 'stone_floor';
}

export interface MasterplanSpecializedRooms {
  residential: number;
  workshop: number;
  storage: number;
  schoolhouse: number;
  civic: number;
  xeno: number;
  total: number;
}

export interface MasterplanNextRoomPlan {
  id: string;
  name: string;
  district: MasterplanDistrictId;
  reason: string;
}

export interface CityMasterplanReport {
  layoutScore: number; // 0..100
  avenueCompletionPct: number; // 0..100
  primaryAvenueTiles: number;
  pavedAvenueTiles: number;
  stoneAvenueTiles: number;
  avenueEncroachments: number;
  specializedRooms: MasterplanSpecializedRooms;
  xenoFacilitiesBuilt: number;
  nextPlannedRoom: MasterplanNextRoomPlan | null;
  summary: string;
}

export function masterplanTileKey(x: number, y: number): string {
  return `${x},${y}`;
}

function clampRectToMap(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  mapWidth: number,
  mapHeight: number
): MasterplanRect {
  const minX = 2;
  const minY = 2;
  const maxX = Math.max(minX, mapWidth - 3);
  const maxY = Math.max(minY, mapHeight - 3);
  const cx0 = Math.max(minX, Math.min(maxX, Math.floor(x0)));
  const cy0 = Math.max(minY, Math.min(maxY, Math.floor(y0)));
  const cx1 = Math.max(minX, Math.min(maxX, Math.floor(x1)));
  const cy1 = Math.max(minY, Math.min(maxY, Math.floor(y1)));
  if (cx1 < cx0 || cy1 < cy0) {
    return { x: cx0, y: cy0, width: 0, height: 0 };
  }
  return {
    x: cx0,
    y: cy0,
    width: cx1 - cx0 + 1,
    height: cy1 - cy0 + 1,
  };
}

function rectContains(rect: MasterplanRect, x: number, y: number): boolean {
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    x >= rect.x &&
    x < rect.x + rect.width &&
    y >= rect.y &&
    y < rect.y + rect.height
  );
}

function rectCenter(rect: MasterplanRect): { x: number; y: number } {
  return {
    x: rect.x + (rect.width > 0 ? (rect.width - 1) / 2 : 0),
    y: rect.y + (rect.height > 0 ? (rect.height - 1) / 2 : 0),
  };
}

function collectRectTiles(rect: MasterplanRect, out: Set<string>): void {
  if (rect.width <= 0 || rect.height <= 0) return;
  for (let y = rect.y; y < rect.y + rect.height; y++) {
    for (let x = rect.x; x < rect.x + rect.width; x++) {
      out.add(masterplanTileKey(x, y));
    }
  }
}

/**
 * Computes the deterministic orthogonal Master City Grid Plan anchored to camp center.
 *
 * Layout around camp anchor (cx, cy):
 * - Primary 2-tile cross avenues:
 *     * North-South Main Avenue:     x in [cx, cx + 1],       y in [cy - 13, cy + 10]
 *     * East-West Grand Boulevard:   x in [cx - 12, cx + 13], y in [cy, cy + 1]
 * - Secondary 2-tile block boulevards:
 *     * North Schoolhouse Avenue:    x in [cx - 12, cx + 13], y in [cy - 9, cy - 8]
 *     * South Promenade:             x in [cx - 12, cx + 13], y in [cy + 9, cy + 10]
 * - 6 non-overlapping orthogonal districts (0 shared tiles with each other or any avenue):
 *     1. residential_row:      [cx - 12 .. cx - 1]  x [cy - 7  .. cy - 1]
 *     2. industrial_xeno:      [cx + 2  .. cx + 13] x [cy - 7  .. cy - 1]
 *     3. civic_square:         [cx - 12 .. cx - 1]  x [cy + 2  .. cy + 8]
 *     4. storage_quarter:      [cx + 2  .. cx + 13] x [cy + 2  .. cy + 8]
 *     5. children_schoolhouse: [cx - 8  .. cx - 1]  x [cy - 13 .. cy - 10]
 *     6. defense_ring:         outer perimeter bastions strictly outside all blocks & avenues
 */
export function computeCityMasterplan(s: GameState): CityMasterplan {
  const idx = getColonyIndex(s);
  const rawAnchor = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const mapWidth = Math.max(12, s.width);
  const mapHeight = Math.max(12, s.height);
  const cx = Math.max(4, Math.min(mapWidth - 5, Math.floor(rawAnchor.x)));
  const cy = Math.max(4, Math.min(mapHeight - 5, Math.floor(rawAnchor.y)));

  const mainNsBounds = clampRectToMap(cx, cy - 13, cx + 1, cy + 10, mapWidth, mapHeight);
  const grandEwBounds = clampRectToMap(cx - 12, cy, cx + 13, cy + 1, mapWidth, mapHeight);
  const northSchoolBounds = clampRectToMap(cx - 12, cy - 9, cx + 13, cy - 8, mapWidth, mapHeight);
  const southPromenadeBounds = clampRectToMap(cx - 12, cy + 9, cx + 13, cy + 10, mapWidth, mapHeight);

  const avenues: MasterplanAvenue[] = [
    {
      id: 'main_ns_avenue',
      name: 'North-South Main Avenue',
      orientation: 'ns',
      width: 2,
      primary: true,
      bounds: mainNsBounds,
    },
    {
      id: 'grand_ew_boulevard',
      name: 'East-West Grand Boulevard',
      orientation: 'ew',
      width: 2,
      primary: true,
      bounds: grandEwBounds,
    },
    {
      id: 'north_school_avenue',
      name: 'North Schoolhouse Avenue',
      orientation: 'ew',
      width: 2,
      primary: false,
      bounds: northSchoolBounds,
    },
    {
      id: 'south_promenade',
      name: 'South Promenade',
      orientation: 'ew',
      width: 2,
      primary: false,
      bounds: southPromenadeBounds,
    },
  ];

  const reservedAvenueTiles = new Set<string>();
  const primaryAvenueTiles = new Set<string>();
  for (const ave of avenues) {
    collectRectTiles(ave.bounds, reservedAvenueTiles);
    if (ave.primary) {
      collectRectTiles(ave.bounds, primaryAvenueTiles);
    }
  }

  const resBounds = clampRectToMap(cx - 12, cy - 7, cx - 1, cy - 1, mapWidth, mapHeight);
  const indBounds = clampRectToMap(cx + 2, cy - 7, cx + 13, cy - 1, mapWidth, mapHeight);
  const civBounds = clampRectToMap(cx - 12, cy + 2, cx - 1, cy + 8, mapWidth, mapHeight);
  const stoBounds = clampRectToMap(cx + 2, cy + 2, cx + 13, cy + 8, mapWidth, mapHeight);
  const schBounds = clampRectToMap(cx - 8, cy - 13, cx - 1, cy - 10, mapWidth, mapHeight);

  const defSouth = clampRectToMap(cx - 12, cy + 11, cx + 13, cy + 14, mapWidth, mapHeight);
  const defNorth = clampRectToMap(cx - 12, cy - 17, cx + 13, cy - 15, mapWidth, mapHeight);
  const defWest = clampRectToMap(cx - 16, cy - 13, cx - 14, cy + 10, mapWidth, mapHeight);
  const defEast = clampRectToMap(cx + 15, cy - 13, cx + 17, cy + 10, mapWidth, mapHeight);
  const defRects = [defSouth, defNorth, defWest, defEast].filter((r) => r.width > 0 && r.height > 0);

  const residentialRow: MasterplanDistrict = {
    id: 'residential_row',
    name: 'Residential Row',
    description: 'Orderly colonist dormitories, private bedrooms, and grand family estates.',
    bounds: resBounds,
    rects: [resBounds],
    center: rectCenter(resBounds),
  };

  const industrialXeno: MasterplanDistrict = {
    id: 'industrial_xeno',
    name: 'Industrial & Xeno-Forge Quarter',
    description: 'Production halls, craft benches, Alien labs, Xeno-Forges, and clean Zero-Point power.',
    bounds: indBounds,
    rects: [indBounds],
    center: rectCenter(indBounds),
  };

  const storageQuarter: MasterplanDistrict = {
    id: 'storage_quarter',
    name: 'Storage & Logistics Quarter',
    description: 'Enclosed indoor depots, granaries, armory vaults, and bulk material warehouses.',
    bounds: stoBounds,
    rects: [stoBounds],
    center: rectCenter(stoBounds),
  };

  const childrenSchoolhouse: MasterplanDistrict = {
    id: 'children_schoolhouse',
    name: "Children's Schoolhouse & Playroom",
    description: 'Dedicated indoor nursery, study hall, playroom, and safe courtyard playground.',
    bounds: schBounds,
    rects: [schBounds],
    center: rectCenter(schBounds),
  };

  const civicSquare: MasterplanDistrict = {
    id: 'civic_square',
    name: 'Civic & Cultural Square',
    description: 'Taverns, cafes, game halls, clinics, town council halls, and holographic civic domes.',
    bounds: civBounds,
    rects: [civBounds],
    center: rectCenter(civBounds),
  };

  const defenseRing: MasterplanDistrict = {
    id: 'defense_ring',
    name: 'Outer Defense Ring',
    description: 'Fortified perimeter walls, sandbag arcs, choke traps, crossfire turrets, and artillery.',
    bounds: defSouth,
    rects: defRects,
    center: { x: cx, y: cy + 12 },
  };

  const districts: Record<MasterplanDistrictId, MasterplanDistrict> = {
    residential_row: residentialRow,
    industrial_xeno: industrialXeno,
    storage_quarter: storageQuarter,
    children_schoolhouse: childrenSchoolhouse,
    civic_square: civicSquare,
    defense_ring: defenseRing,
  };

  const districtList: MasterplanDistrict[] = MASTERPLAN_DISTRICT_IDS.map((id) => districts[id]);

  return {
    anchor: { x: cx, y: cy },
    mapWidth,
    mapHeight,
    avenues,
    districts,
    districtList,
    reservedAvenueTiles,
    primaryAvenueTiles,
  };
}

export function isMasterplanAvenueTile(plan: CityMasterplan, x: number, y: number): boolean {
  return plan.reservedAvenueTiles.has(masterplanTileKey(x, y));
}

export function isPrimaryAvenueTile(plan: CityMasterplan, x: number, y: number): boolean {
  return plan.primaryAvenueTiles.has(masterplanTileKey(x, y));
}

export function overlapsMasterplanAvenue(
  plan: CityMasterplan,
  x: number,
  y: number,
  w: number,
  h: number
): number {
  let hits = 0;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      if (plan.reservedAvenueTiles.has(masterplanTileKey(x + dx, y + dy))) {
        hits++;
      }
    }
  }
  return hits;
}

export function isTileInMasterplanDistrict(
  plan: CityMasterplan,
  role: MasterplanDistrictId,
  x: number,
  y: number
): boolean {
  const district = plan.districts[role];
  if (!district) return false;
  for (const r of district.rects) {
    if (rectContains(r, x, y)) return true;
  }
  return false;
}

export function getMasterplanDistrictAt(
  plan: CityMasterplan,
  x: number,
  y: number
): MasterplanDistrictId | null {
  if (plan.reservedAvenueTiles.has(masterplanTileKey(x, y))) return null;
  for (const id of MASTERPLAN_DISTRICT_IDS) {
    if (isTileInMasterplanDistrict(plan, id, x, y)) return id;
  }
  return null;
}

/**
 * Deterministic plot quality score (higher = better).
 * Strongly rewards plots inside the proper orthogonal district block whose
 * front doors open directly onto a 2-tile wide avenue, and heavily penalizes
 * avenue encroachment, wrong-district misplacement, or messy diagonal sprawl.
 */
export function scoreMasterplanPlot(
  plan: CityMasterplan,
  role: MasterplanDistrictId,
  x: number,
  y: number,
  w: number,
  h: number
): number {
  if (w <= 0 || h <= 0) return -1000;

  const totalTiles = w * h;
  let avenueOverlap = 0;
  let primaryOverlap = 0;
  let targetTiles = 0;
  let otherDistrictTiles = 0;

  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tx = x + dx;
      const ty = y + dy;
      const key = masterplanTileKey(tx, ty);
      if (plan.reservedAvenueTiles.has(key)) {
        avenueOverlap++;
        if (plan.primaryAvenueTiles.has(key)) primaryOverlap++;
        continue;
      }
      if (isTileInMasterplanDistrict(plan, role, tx, ty)) {
        targetTiles++;
      } else if (getMasterplanDistrictAt(plan, tx, ty) !== null) {
        otherDistrictTiles++;
      }
    }
  }

  let score = 0;
  const targetRatio = targetTiles / totalTiles;

  // 1. District block placement reward
  score += targetRatio * 50;
  if (targetRatio === 1) {
    score += 10;
  }

  // 2. Front door facing a reserved 2-tile avenue
  const doorX = x + Math.floor((w - 1) / 2);
  const doorY = y + h - 1;
  const entryY = doorY + 1;
  const entryOnAvenue = isMasterplanAvenueTile(plan, doorX, entryY);
  const entryOnPrimary = isPrimaryAvenueTile(plan, doorX, entryY);
  const entry2OnAvenue = isMasterplanAvenueTile(plan, doorX, entryY + 1);

  if (entryOnAvenue) {
    score += 32;
    if (entryOnPrimary) score += 6;
    if (entry2OnAvenue) score += 6;
  } else {
    // Check whether an exterior side wall cleanly fronts an avenue (e.g. Main NS Ave or Grand EW Blvd)
    const abutsEastAve = isMasterplanAvenueTile(plan, x + w, y + Math.floor(h / 2));
    const abutsWestAve = isMasterplanAvenueTile(plan, x - 1, y + Math.floor(h / 2));
    const abutsNorthAve = isMasterplanAvenueTile(plan, doorX, y - 1);
    if (abutsEastAve || abutsWestAve || abutsNorthAve) {
      score += 14;
    }
  }

  // 3. Orthogonal grid alignment within block
  const targetDistrict = plan.districts[role];
  const primaryRect = targetDistrict.bounds;
  if (primaryRect.width > 0 && primaryRect.height > 0) {
    const flushBottom = y + h === primaryRect.y + primaryRect.height;
    const flushTop = y === primaryRect.y;
    const flushLeft = x === primaryRect.x;
    const flushRight = x + w === primaryRect.x + primaryRect.width;
    if (flushBottom || flushTop) score += 9;
    if (flushLeft || flushRight) score += 6;
    const colMod = Math.abs((x - plan.anchor.x) % 6);
    if (colMod === 0 || colMod === 2) score += 4;
  }

  // 4. Compactness & anti-sprawl
  const plotCx = x + (w - 1) / 2;
  const plotCy = y + (h - 1) / 2;
  let distToTarget = Math.hypot(plotCx - targetDistrict.center.x, plotCy - targetDistrict.center.y);
  for (const r of targetDistrict.rects) {
    const rc = rectCenter(r);
    const d = Math.hypot(plotCx - rc.x, plotCy - rc.y);
    if (d < distToTarget) distToTarget = d;
  }
  score += Math.max(0, 10 - distToTarget * 0.75);

  // Penalize messy diagonal sprawl outside planned blocks
  const distFromAnchor = Math.hypot(plotCx - plan.anchor.x, plotCy - plan.anchor.y);
  if (targetTiles === 0 && otherDistrictTiles === 0 && avenueOverlap === 0) {
    score -= 22 + Math.max(0, distFromAnchor - 12) * 1.4;
  }
  if (targetRatio > 0 && targetRatio < 1) {
    // Straddling block edges creates sloppy offsets
    score -= (1 - targetRatio) * 18;
  }

  // 5. Wrong-district penalty
  if (otherDistrictTiles > 0) {
    score -= (otherDistrictTiles / totalTiles) * 40;
  }

  // 6. Strict 2-tile avenue encroachment penalty (rooms must NEVER overlap avenues!)
  if (avenueOverlap > 0) {
    score -= 140 + avenueOverlap * 28 + primaryOverlap * 18;
  }

  return Math.round(score * 100) / 100;
}

function isTilePaveableForAvenue(s: GameState, t: Tile | undefined): boolean {
  if (!t) return false;
  if (t.x < 1 || t.y < 1 || t.x >= s.width - 1 || t.y >= s.height - 1) return false;
  if (t.terrain === 'water' || t.terrain === 'rich_soil') return false;
  if (t.structure || t.blueprint) return false;
  if (t.natural !== 'none') return false;
  if (t.zone !== 'none' || t.zonePolicy || t.cropPlan || t.crop) return false;
  if (t.designation !== 'none') return false;
  if ((t.fire ?? 0) > 0) return false;
  if (isTileEnclosed(s, t.x, t.y)) return false;
  return true;
}

/**
 * Selects up to `maxTiles` deterministic exterior tiles along the Masterplan's
 * 2-tile wide avenues to pave with real wood or stone floors.
 * Never overwrites crops, walls, doors, structures, grow zones, stockpiles, or water.
 */
export function findMasterplanAvenuePavingTiles(
  s: GameState,
  plan: CityMasterplan,
  maxTiles = 6
): MasterplanAvenuePavingTile[] {
  const cap = Math.max(0, Math.floor(maxTiles));
  if (cap <= 0) return [];

  const stoneAvail = Math.floor(s.resources.stone ?? 0);
  const woodAvail = Math.floor(s.resources.wood ?? 0);
  const preferStone =
    (Boolean(s.research?.unlocked?.stonecutting) && stoneAvail >= 10) || stoneAvail >= 24;

  let structure: 'wood_floor' | 'stone_floor';
  let affordable: number;
  if (preferStone && stoneAvail >= 2) {
    structure = 'stone_floor';
    affordable = Math.floor(stoneAvail / 2);
  } else if (woodAvail >= 2) {
    structure = 'wood_floor';
    affordable = Math.floor(woodAvail / 2);
  } else if (stoneAvail >= 2) {
    structure = 'stone_floor';
    affordable = Math.floor(stoneAvail / 2);
  } else {
    return [];
  }

  const limit = Math.min(cap, affordable);
  if (limit <= 0) return [];

  const radius = s.autonomy?.policy?.radius ?? 18;
  const radius2 = radius * radius;
  const seen = new Set<string>();
  const candidates: Array<{
    x: number;
    y: number;
    primary: boolean;
    isUpgrade: boolean;
    dist: number;
  }> = [];

  for (const ave of plan.avenues) {
    const r = ave.bounds;
    for (let y = r.y; y < r.y + r.height; y++) {
      for (let x = r.x; x < r.x + r.width; x++) {
        const key = masterplanTileKey(x, y);
        if (seen.has(key)) continue;
        seen.add(key);

        const dx = x - plan.anchor.x;
        const dy = y - plan.anchor.y;
        if (dx * dx + dy * dy > radius2) continue;

        const tile = s.tiles[y]?.[x];
        if (!isTilePaveableForAvenue(s, tile)) continue;
        if (!tile) continue;

        if (tile.terrain === 'stone_floor') continue;
        if (structure === 'wood_floor' && tile.terrain === 'wood_floor') continue;

        const isUpgrade = structure === 'stone_floor' && tile.terrain === 'wood_floor';
        candidates.push({
          x,
          y,
          primary: ave.primary,
          isUpgrade,
          dist: Math.hypot(dx, dy),
        });
      }
    }
  }

  candidates.sort((a, b) => {
    if (a.isUpgrade !== b.isUpgrade) return a.isUpgrade ? 1 : -1;
    if (a.primary !== b.primary) return a.primary ? -1 : 1;
    if (Math.abs(a.dist - b.dist) > 0.01) return a.dist - b.dist;
    return a.y - b.y || a.x - b.x;
  });

  return candidates.slice(0, limit).map((c) => ({
    x: c.x,
    y: c.y,
    structure,
  }));
}

const XENO_FACILITY_TYPES = new Set<string>([
  'xeno_lab',
  'xeno_forge',
  'android_cradle',
  'synth_kitchen',
  'zero_point_gen',
  'dream_dome',
  'grav_pad',
  'phase_gate',
]);

const WORKSHOP_STATION_TYPES = new Set<string>([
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
  'electric_smelter',
  'drug_lab',
  'art_bench',
  'research_bench',
]);

const CIVIC_STATION_TYPES = new Set<string>([
  'tavern_bar',
  'hearth_cafe',
  'game_hall',
  'med_bed',
  'dream_dome',
]);

const SOLID_ROOM_WALL_TYPES = new Set<string>([
  'wood_wall',
  'stone_wall',
  'bio_alloy_wall',
  'door',
]);

/**
 * Pure read-only city masterplan audit report:
 * returns layout score (0..100), avenue completion %, specialized rooms built,
 * and next recommended specialized room.
 */
export function getCityMasterplanReport(s: GameState): CityMasterplanReport {
  const plan = computeCityMasterplan(s);
  const idx = getColonyIndex(s);

  // 1. Avenue completion & encroachment audit across primary 2-tile avenues
  let primaryTotal = 0;
  let pavedCount = 0;
  let stoneCount = 0;
  let encroachments = 0;

  for (const key of plan.primaryAvenueTiles) {
    const [xs, ys] = key.split(',');
    const x = Number(xs);
    const y = Number(ys);
    const tile = s.tiles[y]?.[x];
    if (!tile || tile.terrain === 'water') continue;

    const stType: string | null = tile.structure ? String(tile.structure.type) : null;
    if (stType && SOLID_ROOM_WALL_TYPES.has(stType)) {
      encroachments++;
    }
    if (stType === 'campfire') continue;
    if (tile.natural === 'rock' || tile.natural === 'steel_ore') continue;

    primaryTotal++;
    if (tile.terrain === 'stone_floor') {
      pavedCount++;
      stoneCount++;
    } else if (tile.terrain === 'wood_floor') {
      pavedCount++;
    }
  }

  const avenueCompletionPct =
    primaryTotal > 0 ? Math.min(100, Math.round((pavedCount / primaryTotal) * 100)) : 0;

  // 2. Scan enclosed rooms for specialized roles & grid alignment
  interface RoomScan {
    hasBed: boolean;
    hasWorkshop: boolean;
    hasSchoolDesk: boolean;
    hasCivic: boolean;
    hasXeno: boolean;
    shelfCount: number;
    hasCooler: boolean;
    stockpileCount: number;
    tiles: number;
    sumX: number;
    sumY: number;
  }

  const scans = new Map<number, RoomScan>();
  const ensureScan = (rid: number): RoomScan => {
    let sc = scans.get(rid);
    if (!sc) {
      sc = {
        hasBed: false,
        hasWorkshop: false,
        hasSchoolDesk: false,
        hasCivic: false,
        hasXeno: false,
        shelfCount: 0,
        hasCooler: false,
        stockpileCount: 0,
        tiles: 0,
        sumX: 0,
        sumY: 0,
      };
      scans.set(rid, sc);
    }
    return sc;
  };

  let xenoFacilitiesBuilt = 0;
  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const tile = s.tiles[y]?.[x];
      if (!tile) continue;
      const stType: string | null = tile.structure && tile.structure.hp > 0 ? String(tile.structure.type) : null;
      if (stType && XENO_FACILITY_TYPES.has(stType)) {
        xenoFacilitiesBuilt++;
      }
      const rid = idx.roomGrid[y * s.width + x];
      if (rid <= 0) continue;
      const sc = ensureScan(rid);
      sc.tiles++;
      sc.sumX += x;
      sc.sumY += y;
      if (tile.zone === 'stockpile') sc.stockpileCount++;
      if (!stType) continue;
      if (stType === 'bed') sc.hasBed = true;
      if (stType === 'school_desk') sc.hasSchoolDesk = true;
      if (stType === 'shelf') sc.shelfCount++;
      if (stType === 'cooler') sc.hasCooler = true;
      if (WORKSHOP_STATION_TYPES.has(stType)) sc.hasWorkshop = true;
      if (CIVIC_STATION_TYPES.has(stType)) sc.hasCivic = true;
      if (XENO_FACILITY_TYPES.has(stType)) sc.hasXeno = true;
    }
  }

  const specialized: MasterplanSpecializedRooms = {
    residential: 0,
    workshop: 0,
    storage: 0,
    schoolhouse: 0,
    civic: 0,
    xeno: 0,
    total: 0,
  };

  let alignedRooms = 0;
  let totalScoredRooms = 0;

  for (const [rid, sc] of scans.entries()) {
    const info = idx.rooms.get(rid);
    if (!info || !info.enclosed || sc.tiles < 3) continue;
    totalScoredRooms++;

    const cx = Math.round(sc.sumX / sc.tiles);
    const cy = Math.round(sc.sumY / sc.tiles);
    const districtAtCenter = getMasterplanDistrictAt(plan, cx, cy);
    const onAvenue = isMasterplanAvenueTile(plan, cx, cy);

    let preferredDistrict: MasterplanDistrictId | null = null;
    if (sc.hasSchoolDesk) {
      specialized.schoolhouse++;
      preferredDistrict = 'children_schoolhouse';
    } else if (sc.hasXeno) {
      specialized.xeno++;
      preferredDistrict = 'industrial_xeno';
    } else if (sc.hasCivic || info.kind === 'tavern' || info.kind === 'cafe' || info.kind === 'entertainment' || info.kind === 'hospital') {
      specialized.civic++;
      preferredDistrict = 'civic_square';
    } else if (sc.hasWorkshop || info.kind === 'workshop' || info.kind === 'lab') {
      specialized.workshop++;
      preferredDistrict = 'industrial_xeno';
    } else if (
      info.kind === 'storage' ||
      sc.shelfCount >= 2 ||
      sc.stockpileCount >= 2 ||
      (sc.hasCooler && sc.shelfCount >= 1)
    ) {
      specialized.storage++;
      preferredDistrict = 'storage_quarter';
    } else if (sc.hasBed || info.kind === 'bedroom' || info.kind === 'barracks') {
      specialized.residential++;
      preferredDistrict = 'residential_row';
    }

    if (!onAvenue && districtAtCenter !== null) {
      if (preferredDistrict === null || districtAtCenter === preferredDistrict) {
        alignedRooms++;
      } else {
        // Still cleanly inside an orthogonal non-avenue block (partial credit)
        alignedRooms += 0.5;
      }
    }
  }

  // If outdoor physical alien facilities (like Zero-Point Reactor or Grav-Pad) are built in the Xeno block,
  // credit xeno progress cleanly even before an enclosed Xeno hall is finished.
  if (specialized.xeno === 0 && xenoFacilitiesBuilt > 0) {
    specialized.xeno = 1;
  }

  specialized.total =
    specialized.residential +
    specialized.workshop +
    specialized.storage +
    specialized.schoolhouse +
    specialized.civic +
    specialized.xeno;

  // 3. Determine next planned specialized room
  let nextPlannedRoom: MasterplanNextRoomPlan | null = null;
  if (specialized.residential === 0) {
    nextPlannedRoom = {
      id: 'residential_dorm',
      name: 'Residential Dormitory',
      district: 'residential_row',
      reason: 'Establish enclosed housing in Residential Row facing the Grand Boulevard.',
    };
  } else if (specialized.workshop === 0) {
    nextPlannedRoom = {
      id: 'production_hall',
      name: 'Production Hall',
      district: 'industrial_xeno',
      reason: 'Build a spacious workshop hall in the Industrial & Xeno-Forge Quarter.',
    };
  } else if (specialized.civic === 0) {
    nextPlannedRoom = {
      id: 'civic_venue',
      name: 'Frontier Tavern & Civic Hall',
      district: 'civic_square',
      reason: 'Raise colonist morale with a civic venue in Civic Square.',
    };
  } else if (specialized.storage === 0) {
    nextPlannedRoom = {
      id: 'storage_depot',
      name: 'Indoor Supply & Armory Depot',
      district: 'storage_quarter',
      reason: 'Protect colony goods and gear inside the Storage Quarter.',
    };
  } else if (specialized.schoolhouse === 0) {
    nextPlannedRoom = {
      id: 'children_schoolhouse',
      name: "Indoor Children's Schoolhouse & Playroom",
      district: 'children_schoolhouse',
      reason: 'Give colony children a dedicated indoor classroom and playroom along North Schoolhouse Avenue.',
    };
  } else if (specialized.storage < 2) {
    nextPlannedRoom = {
      id: 'specialized_storage',
      name: 'Granary & Armory Vault',
      district: 'storage_quarter',
      reason: 'Expand dedicated cold storage and armory vaults in the Storage Quarter.',
    };
  } else if (specialized.xeno === 0) {
    nextPlannedRoom = {
      id: 'xeno_facility',
      name: 'Xeno-Decoding Lab & Alien Facility',
      district: 'industrial_xeno',
      reason: 'Build physical Alien production and Zero-Point power facilities in the Industrial & Xeno Quarter.',
    };
  }

  // 4. Layout Score (0..100)
  const categoriesCovered =
    (specialized.residential > 0 ? 1 : 0) +
    (specialized.workshop > 0 ? 1 : 0) +
    (specialized.storage > 0 ? 1 : 0) +
    (specialized.schoolhouse > 0 ? 1 : 0) +
    (specialized.civic > 0 ? 1 : 0) +
    (specialized.xeno > 0 ? 1 : 0);

  const diversityPts = Math.round((categoriesCovered / 6) * 38);
  const alignmentPts =
    totalScoredRooms > 0 ? Math.round((alignedRooms / totalScoredRooms) * 40) : 12;
  const avenuePts = Math.round((avenueCompletionPct / 100) * 22);
  const encroachmentPenalty = Math.min(24, encroachments * 3);
  const layoutScore = Math.max(
    0,
    Math.min(100, diversityPts + alignmentPts + avenuePts - encroachmentPenalty)
  );

  const summary =
    `Masterplan Score ${layoutScore}/100 · Avenues ${avenueCompletionPct}% paved · ` +
    `${specialized.total} specialized room${specialized.total === 1 ? '' : 's'} ` +
    `(${categoriesCovered}/6 districts active)` +
    (nextPlannedRoom ? ` · Next: ${nextPlannedRoom.name}` : ' · All 6 districts established');

  return {
    layoutScore,
    avenueCompletionPct,
    primaryAvenueTiles: primaryTotal,
    pavedAvenueTiles: pavedCount,
    stoneAvenueTiles: stoneCount,
    avenueEncroachments: encroachments,
    specializedRooms: specialized,
    xenoFacilitiesBuilt,
    nextPlannedRoom,
    summary,
  };
}

// ============================================================================
// Wave 52 Track 4 — Autonomous Multi-District Civilization Readiness Evaluator
//
// Pure, read-only, 100% deterministic evaluator across all 6 Masterplan
// civilization districts:
//   1. Civic Core
//   2. Residential & Schoolhouse
//   3. Workshop & Armory
//   4. Granary & Cold Chain
//   5. Power & Alien Grid
//   6. Perimeter Citadel & Starport
// Plus deterministic `nextRecommendedDistrictAction` and `stalledBlueprintCount`.
// ============================================================================

export type MultiDistrictCivId =
  | 'civic_core'
  | 'residential_schoolhouse'
  | 'workshop_armory'
  | 'granary_cold_chain'
  | 'power_alien_grid'
  | 'perimeter_citadel_starport';

export const MULTI_DISTRICT_CIV_IDS: readonly MultiDistrictCivId[] = [
  'civic_core',
  'residential_schoolhouse',
  'workshop_armory',
  'granary_cold_chain',
  'power_alien_grid',
  'perimeter_citadel_starport',
] as const;

export type MultiDistrictStatus = 'nascent' | 'developing' | 'ready' | 'complete';

export interface MultiDistrictProgress {
  id: MultiDistrictCivId;
  name: string;
  masterplanDistrict: MasterplanDistrictId;
  score: number; // 0..100
  status: MultiDistrictStatus;
  completedChecks: string[];
  missingChecks: string[];
}

export interface MultiDistrictRecommendedAction {
  id: string;
  districtId: MultiDistrictCivId;
  districtName: string;
  masterplanDistrict: MasterplanDistrictId;
  structure?: StructureType | 'passive_cooler';
  minDay: number;
  priority: number;
  title: string;
  reason: string;
}

export interface StalledBlueprintSnapshot {
  x: number;
  y: number;
  structure: StructureType;
  reason: 'unreachable_pocket' | 'blocked_tile';
}

export interface MultiDistrictCivReadiness {
  day: number;
  biome: BiomeType;
  overallScore: number; // 0..100
  districtsReadyCount: number; // 0..6
  districts: ReadonlyArray<MultiDistrictProgress>;
  districtsById: Readonly<Record<MultiDistrictCivId, MultiDistrictProgress>>;
  masterplanReport: CityMasterplanReport;
  nextRecommendedDistrictAction: MultiDistrictRecommendedAction | null;
  stalledBlueprintCount: number;
  stalledBlueprints: ReadonlyArray<StalledBlueprintSnapshot>;
  thermalResilience: {
    biome: BiomeType;
    heaters: number;
    coolers: number;
    passiveCoolers: number;
    hydroponicsBasins: number;
    sunLamps: number;
    resilient: boolean;
  };
  alienGrid: {
    hasAlienAccess: boolean;
    xenoLab: number;
    xenoForge: number;
    zeroPointGen: number;
    synthKitchen: number;
    androidCradle: number;
    dreamDome: number;
    totalBuilt: number;
    zeroPointWatts: number;
  };
  starport: {
    techUnlocked: boolean;
    reactor: number;
    beams: number;
    engines: number;
    aiCores: number;
    caskets: number;
    requiredCaskets: number;
    hullComplete: boolean;
    launchActive: boolean;
  };
  summary: string;
}

const CARDINAL_DELTAS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const SHIP_MODULE_TYPES = new Set<string>([
  'ship_reactor',
  'ship_beam',
  'ship_engine',
  'ship_ai_core',
  'ship_casket',
]);

function clampDistrictScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function classifyMultiDistrictStatus(score: number): MultiDistrictStatus {
  if (score >= 92) return 'complete';
  if (score >= 68) return 'ready';
  if (score >= 35) return 'developing';
  return 'nascent';
}

function readPassiveCoolerCountReadOnly(state: GameState): number {
  const aug = state as unknown as {
    livingExpansion?: { structuresTemp?: unknown };
    wave36StructuresTemp?: unknown;
  };
  const persisted = aug.livingExpansion?.structuresTemp ?? aug.wave36StructuresTemp;
  if (!persisted || typeof persisted !== 'object') return 0;
  const obj = persisted as Record<string, unknown>;
  if (obj.v === STRUCTURES_TEMP_SAVE_VERSION) {
    try {
      const parsed = deserializeStructuresTempState(persisted);
      return parsed.placements.filter((p) => p.id === 'passive_cooler' && p.hp > 0).length;
    } catch {
      return 0;
    }
  }
  if (Array.isArray(obj.placements)) {
    return (obj.placements as Array<Record<string, unknown>>).filter(
      (p) => p && p.id === 'passive_cooler' && typeof p.hp === 'number' && p.hp > 0
    ).length;
  }
  return 0;
}

function readAlienAccessReadOnly(state: GameState): boolean {
  const rec = state as unknown as {
    livingExpansion?: { alienAscension?: unknown };
    wave46AlienAscension?: unknown;
    wave45AlienAscension?: unknown;
    alienAscension?: unknown;
  };
  let raw: unknown =
    rec.livingExpansion?.alienAscension ??
    rec.wave46AlienAscension ??
    rec.wave45AlienAscension ??
    rec.alienAscension;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  if (!raw || typeof raw !== 'object') return false;
  let obj = raw as Record<string, unknown>;
  if (obj.unlocked === false || obj.active === false) return false;
  if (obj.p !== undefined && obj.p !== null) {
    let inner: unknown = obj.p;
    if (typeof inner === 'string') {
      try {
        inner = JSON.parse(inner);
      } catch {
        inner = null;
      }
    }
    if (inner && typeof inner === 'object') {
      obj = inner as Record<string, unknown>;
    }
  }
  if (Array.isArray(obj.sv) && obj.sv.some((v) => typeof v === 'number' && v > 0)) return true;
  if (
    obj.salvage &&
    typeof obj.salvage === 'object' &&
    Object.values(obj.salvage as Record<string, unknown>).some((v) => typeof v === 'number' && v > 0)
  ) {
    return true;
  }
  if (Array.isArray(obj.unlockedTechs) && obj.unlockedTechs.length > 0) return true;
  if (Array.isArray(obj.unlockedBlueprints) && obj.unlockedBlueprints.length > 0) return true;
  if (Array.isArray(obj.decodedTechs) && obj.decodedTechs.length > 0) return true;
  if (Array.isArray(obj.decodedBlueprints) && obj.decodedBlueprints.length > 0) return true;
  if (Array.isArray(obj.u) && obj.u.length > 0) return true;
  if (obj.activeDecoding || obj.ad) return true;
  if (typeof obj.totalRaidsDiscovered === 'number' && obj.totalRaidsDiscovered > 0) return true;
  if (Array.isArray(obj.st) && typeof obj.st[0] === 'number' && obj.st[0] > 0) return true;
  return false;
}

function resolveMasterplanWalkOrigin(state: GameState): { x: number; y: number } | null {
  const idx = getColonyIndex(state);
  const raw = campAnchor(state, idx.structureTiles.campfire, idx.stockpileTiles);
  const rx = Math.max(0, Math.min(state.width - 1, Math.floor(raw.x)));
  const ry = Math.max(0, Math.min(state.height - 1, Math.floor(raw.y)));
  const centerTile = state.tiles[ry]?.[rx];
  if (centerTile && centerTile.terrain !== 'water' && isTileWalkable(centerTile, 'colony')) {
    return { x: rx, y: ry };
  }
  for (const [dx, dy] of CARDINAL_DELTAS) {
    const nt = state.tiles[ry + dy]?.[rx + dx];
    if (nt && nt.terrain !== 'water' && isTileWalkable(nt, 'colony')) {
      return { x: nt.x, y: nt.y };
    }
  }
  const near = findNearestWalkable(state, rx, ry, 'colony');
  const nx = Math.max(0, Math.min(state.width - 1, Math.floor(near.x)));
  const ny = Math.max(0, Math.min(state.height - 1, Math.floor(near.y)));
  const nt = state.tiles[ny]?.[nx];
  if (nt && nt.terrain !== 'water' && isTileWalkable(nt, 'colony')) {
    return { x: nx, y: ny };
  }
  return null;
}

function scanStalledBlueprintsReadOnly(state: GameState): StalledBlueprintSnapshot[] {
  const idx = getColonyIndex(state);
  if (idx.blueprints.length === 0) return [];
  const origin = resolveMasterplanWalkOrigin(state);
  const stalled: StalledBlueprintSnapshot[] = [];

  for (const tile of idx.blueprints) {
    const bp = tile.blueprint;
    if (!bp) continue;
    if (tile.terrain === 'water' || tile.natural === 'rock' || tile.natural === 'steel_ore') {
      stalled.push({ x: tile.x, y: tile.y, structure: bp.structure, reason: 'blocked_tile' });
      continue;
    }
    let hasOpenReachable = false;
    for (const [dx, dy] of CARDINAL_DELTAS) {
      const nx = tile.x + dx;
      const ny = tile.y + dy;
      const nt = state.tiles[ny]?.[nx];
      if (!nt || nt.terrain === 'water') continue;
      if (nt.natural === 'rock' || nt.natural === 'steel_ore') continue;
      if ((nt.fire ?? 0) > 0) continue;
      if (!isTileWalkable(nt, 'colony')) continue;
      if (origin && !canColonyReach(state, origin.x, origin.y, nx, ny, false)) continue;
      hasOpenReachable = true;
      break;
    }
    if (!hasOpenReachable) {
      stalled.push({ x: tile.x, y: tile.y, structure: bp.structure, reason: 'unreachable_pocket' });
    }
  }

  stalled.sort((a, b) => a.y - b.y || a.x - b.x || a.structure.localeCompare(b.structure));
  return stalled;
}

function inspectConnectedStarportReadOnly(state: GameState): MultiDistrictCivReadiness['starport'] {
  const idx = getColonyIndex(state);
  const livingColony = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const requiredCaskets = Math.max(1, livingColony.length);
  const reactors = (idx.structureTiles.ship_reactor ?? []).filter(
    (t) => Boolean(t.structure && t.structure.hp > 0 && !t.fire && t.designation !== 'deconstruct')
  );

  let reactor = 0;
  let beams = 0;
  let engines = 0;
  let aiCores = 0;
  let caskets = 0;

  if (reactors.length > 0) {
    const visited = new Set<string>();
    const queue: Tile[] = [];
    for (const r of reactors) {
      const k = masterplanTileKey(r.x, r.y);
      if (!visited.has(k)) {
        visited.add(k);
        queue.push(r);
      }
    }
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const st = cur.structure?.type;
      if (!st || !SHIP_MODULE_TYPES.has(st)) continue;
      if (st === 'ship_reactor') reactor++;
      else if (st === 'ship_beam') beams++;
      else if (st === 'ship_engine') engines++;
      else if (st === 'ship_ai_core') aiCores++;
      else if (st === 'ship_casket') caskets++;

      for (const [dx, dy] of CARDINAL_DELTAS) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const k = masterplanTileKey(nx, ny);
        if (visited.has(k)) continue;
        const nt = state.tiles[ny]?.[nx];
        if (
          nt &&
          nt.structure &&
          nt.structure.hp > 0 &&
          !nt.fire &&
          nt.designation !== 'deconstruct' &&
          SHIP_MODULE_TYPES.has(nt.structure.type)
        ) {
          visited.add(k);
          queue.push(nt);
        }
      }
    }
  }

  return {
    techUnlocked: Boolean(state.research?.unlocked?.starship),
    reactor,
    beams,
    engines,
    aiCores,
    caskets,
    requiredCaskets,
    hullComplete:
      reactor >= 1 && beams >= 2 && engines >= 2 && aiCores >= 1 && caskets >= requiredCaskets,
    launchActive: Boolean(state.shipLaunch?.active),
  };
}

/**
 * Wave 52 Track 4 — Pure read-only evaluator of autonomous late-game multi-district
 * civilization readiness across all 6 Masterplan districts (`Civic Core`,
 * `Residential & Schoolhouse`, `Workshop & Armory`, `Granary & Cold Chain`,
 * `Power & Alien Grid`, `Perimeter Citadel & Starport`), cross-biome thermal/food
 * resilience, physical Alien facility grid, Modular Starship readiness, and
 * stalled/unreachable blueprint counts. Zero state mutations, zero non-deterministic RNG.
 */
export function evaluateMultiDistrictCivReadiness(state: GameState): MultiDistrictCivReadiness {
  const masterplanReport = getCityMasterplanReport(state);
  const idx = getColonyIndex(state);
  const c = idx.structureCounts;
  const residents = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId
  );
  const pop = Math.max(1, residents.length);
  const adults = residents.filter((p) => (p.age ?? 18) >= 18);
  const day = Math.max(1, Math.floor(state.day ?? 1));
  const biome: BiomeType = state.biome ?? 'temperate';

  const countOperational = (type: StructureType): number =>
    (idx.structureTiles[type] ?? []).filter(
      (t) =>
        Boolean(
          t.structure &&
            t.structure.hp > 0 &&
            !t.structure.brokenDown &&
            !t.fire &&
            t.designation !== 'deconstruct'
        )
    ).length;

  const hasEnclosedSchoolDesk = (idx.structureTiles.school_desk ?? []).some(
    (t) =>
      Boolean(
        t.structure &&
          t.structure.hp > 0 &&
          !t.fire &&
          t.designation !== 'deconstruct' &&
          isTileEnclosed(state, t.x, t.y)
      )
  );

  // Thermal & Food Resilience telemetry across all 3 biomes
  const heaters = countOperational('heater');
  const coolers = countOperational('cooler');
  const passiveCoolers = readPassiveCoolerCountReadOnly(state);
  const hydroponicsBasins = countOperational('hydroponics_basin');
  const sunLamps = countOperational('sun_lamp');
  const thermalResilient =
    biome === 'tundra'
      ? heaters >= 1 && (day < 10 || !state.research?.unlocked?.electricity || hydroponicsBasins >= 1)
      : biome === 'desert'
        ? (coolers >= 1 || passiveCoolers >= 1) &&
          (day < 10 || !state.research?.unlocked?.electricity || hydroponicsBasins >= 1)
        : heaters >= 1 || coolers >= 1 || passiveCoolers >= 1 || idx.heatTiles.length >= 1;

  // Alien physical grid telemetry
  const hasAlienAccess = readAlienAccessReadOnly(state);
  const xenoLab = countOperational('xeno_lab');
  const xenoForge = countOperational('xeno_forge');
  const zeroPointGen = countOperational('zero_point_gen');
  const synthKitchen = countOperational('synth_kitchen');
  const androidCradle = countOperational('android_cradle');
  const dreamDome = countOperational('dream_dome');
  const alienTotalBuilt = xenoLab + xenoForge + zeroPointGen + synthKitchen + androidCradle + dreamDome;
  const zeroPointWatts = zeroPointGen * (STRUCTURES.zero_point_gen?.powerGen ?? 5000);

  // Starport telemetry
  const starport = inspectConnectedStarportReadOnly(state);

  // Stalled / unreachable blueprints
  const stalledBlueprints = scanStalledBlueprintsReadOnly(state);
  const stalledBlueprintCount = stalledBlueprints.length;

  // -------------------------------------------------------------------------
  // 1. Civic Core
  // -------------------------------------------------------------------------
  const civicCompleted: string[] = [];
  const civicMissing: string[] = [];
  const socialVenues =
    (c.tavern_bar ?? 0) + (c.hearth_cafe ?? 0) + (c.game_hall ?? 0);
  const hasClinic = (c.med_bed ?? 0) >= 1;
  const hasDining = (c.table ?? 0) >= 1;
  const avenuesPaved = masterplanReport.avenueCompletionPct >= 25;
  const avenuesFull = masterplanReport.avenueCompletionPct >= 60;
  let civicScore = 0;
  if (hasDining) {
    civicScore += 16;
    civicCompleted.push('Dining table active');
  } else {
    civicMissing.push('Build dining table');
  }
  if (socialVenues >= 1) {
    civicScore += Math.min(30, socialVenues * 12);
    civicCompleted.push(`${socialVenues} civic social venue${socialVenues === 1 ? '' : 's'}`);
  } else {
    civicMissing.push('Build Frontier Tavern or Hearth Cafe');
  }
  if (hasClinic) {
    civicScore += 22;
    civicCompleted.push('Infirmary clinic ready');
  } else {
    civicMissing.push('Build Infirmary Med Bed');
  }
  if (avenuesPaved) {
    civicScore += avenuesFull ? 24 : 16;
    civicCompleted.push(`2-tile avenues ${masterplanReport.avenueCompletionPct}% paved`);
  } else {
    civicScore += Math.round((masterplanReport.avenueCompletionPct / 25) * 12);
    civicMissing.push('Pave 2-tile Masterplan avenues');
  }
  if (dreamDome >= 1 || masterplanReport.specializedRooms.civic >= 2) {
    civicScore += 8;
    civicCompleted.push(dreamDome >= 1 ? 'Holographic Dream-Dome online' : 'Expanded Civic Square');
  } else if (day >= 14) {
    civicMissing.push('Expand Civic Square venues');
  }
  const civicProgress: MultiDistrictProgress = {
    id: 'civic_core',
    name: 'Civic Core',
    masterplanDistrict: 'civic_square',
    score: clampDistrictScore(civicScore),
    status: classifyMultiDistrictStatus(civicScore),
    completedChecks: civicCompleted,
    missingChecks: civicMissing,
  };

  // -------------------------------------------------------------------------
  // 2. Residential & Schoolhouse
  // -------------------------------------------------------------------------
  const resCompleted: string[] = [];
  const resMissing: string[] = [];
  let resScore = 0;
  const bedRatio = Math.min(1, idx.shelteredBeds / pop);
  resScore += Math.round(bedRatio * 34);
  if (idx.shelteredBeds >= residents.length && residents.length > 0) {
    resCompleted.push(`All ${residents.length} colonists sheltered`);
  } else {
    resMissing.push('Build sheltered beds for every colonist');
  }
  if (hasEnclosedSchoolDesk) {
    resScore += 32;
    resCompleted.push('Enclosed Indoor Schoolhouse operational');
  } else {
    resMissing.push('Build enclosed Indoor Schoolhouse');
  }
  const hasClimateComfort =
    biome === 'tundra'
      ? heaters >= 1
      : biome === 'desert'
        ? coolers >= 1 || passiveCoolers >= 1
        : heaters >= 1 || coolers >= 1 || (c.lamp ?? 0) + (c.torch ?? 0) >= 1;
  if (hasClimateComfort) {
    resScore += 20;
    resCompleted.push(
      biome === 'tundra'
        ? `${heaters} indoor Electric Heater${heaters === 1 ? '' : 's'} active`
        : biome === 'desert'
          ? 'Indoor desert cooling active'
          : 'Residential lighting and comfort active'
    );
  } else {
    resMissing.push(
      biome === 'tundra'
        ? 'Install Electric Heater for tundra winter comfort'
        : biome === 'desert'
          ? 'Install Cooler or Passive Cooler for desert heatwaves'
          : 'Furnish residential quarters with lighting and comfort'
    );
  }
  if ((c.horseshoe_pin ?? 0) >= 1 || (c.lamp ?? 0) >= 1) {
    resScore += 14;
    resCompleted.push('Schoolhouse play yard or electric lighting ready');
  } else if (day >= 10) {
    resMissing.push('Add outdoor play yard and bedroom lamps');
  }
  const resProgress: MultiDistrictProgress = {
    id: 'residential_schoolhouse',
    name: 'Residential & Schoolhouse',
    masterplanDistrict: hasEnclosedSchoolDesk ? 'residential_row' : 'children_schoolhouse',
    score: clampDistrictScore(resScore),
    status: classifyMultiDistrictStatus(resScore),
    completedChecks: resCompleted,
    missingChecks: resMissing,
  };

  // -------------------------------------------------------------------------
  // 3. Workshop & Armory
  // -------------------------------------------------------------------------
  const workCompleted: string[] = [];
  const workMissing: string[] = [];
  let workScore = 0;
  const coreStations =
    (c.forge ?? 0) +
    (c.mill ?? 0) +
    (c.loom ?? 0) +
    (c.sewing_table ?? 0) +
    (c.herb_bench ?? 0);
  const heavyMachines =
    (c.biofuel_refinery ?? 0) +
    (c.fabrication_bench ?? 0) +
    (c.electric_smelter ?? 0) +
    (c.deep_drill ?? 0);
  const armedAdults = adults.filter(
    (p) => p.weapon !== 'fists' && (WEAPONS[p.weapon]?.damage ?? 0) > 0
  ).length;
  const armoredAdults = adults.filter((p) => p.hasArmor || p.workGear?.kind === 'vest').length;

  workScore += Math.min(28, coreStations * 7);
  if (coreStations >= 3) {
    workCompleted.push(`${coreStations} core craft benches operational`);
  } else {
    workMissing.push('Expand Production Hall craft benches');
  }
  if ((c.research_bench ?? 0) >= 1) {
    workScore += 14 + ((c.multi_analyzer ?? 0) >= 1 ? 8 : 0);
    workCompleted.push(
      (c.multi_analyzer ?? 0) >= 1 ? 'Research Desk linked to Multi-Analyzer' : 'Research Desk active'
    );
  } else {
    workMissing.push('Build Research Desk');
  }
  if ((c.tool_cabinet ?? 0) >= 1) {
    workScore += 10;
    workCompleted.push('Tool Cabinet boosting workshop speed');
  } else if (day >= 8) {
    workMissing.push('Install Tool Cabinet');
  }
  workScore += Math.min(18, heavyMachines * 6);
  if (heavyMachines >= 2) {
    workCompleted.push(`${heavyMachines} late-game industrial machines online`);
  } else if (day >= 12) {
    workMissing.push('Add Fabrication Bench, Refinery, or Electric Smelter');
  }
  const armoryRatio =
    adults.length > 0 ? (armedAdults + armoredAdults) / (adults.length * 2) : 1;
  workScore += Math.round(armoryRatio * 22);
  if (adults.length === 0 || (armedAdults >= adults.length && armoredAdults >= adults.length)) {
    workCompleted.push('Armory weapons and protective armor fitted');
  } else {
    workMissing.push('Equip all adult colonists with Armory weapons and armor');
  }
  const workProgress: MultiDistrictProgress = {
    id: 'workshop_armory',
    name: 'Workshop & Armory',
    masterplanDistrict: 'industrial_xeno',
    score: clampDistrictScore(workScore),
    status: classifyMultiDistrictStatus(workScore),
    completedChecks: workCompleted,
    missingChecks: workMissing,
  };

  // -------------------------------------------------------------------------
  // 4. Granary & Cold Chain
  // -------------------------------------------------------------------------
  const granCompleted: string[] = [];
  const granMissing: string[] = [];
  let granScore = 0;
  const enclosedShelves = (idx.structureTiles.shelf ?? []).filter(
    (t) => t.structure && t.structure.hp > 0 && isTileEnclosed(state, t.x, t.y)
  ).length;
  const enclosedStockpiles = idx.stockpileTiles.filter((t) =>
    isTileEnclosed(state, t.x, t.y)
  ).length;
  const storageRooms = masterplanReport.specializedRooms.storage;

  if (enclosedShelves >= 2) {
    granScore += Math.min(26, enclosedShelves * 5);
    granCompleted.push(`${enclosedShelves} enclosed depot shelves`);
  } else {
    granMissing.push('Build enclosed Armory and Supply Depot shelves');
  }
  if (storageRooms >= 2) {
    granScore += 22;
    granCompleted.push(`${storageRooms} specialized enclosed storage rooms`);
  } else if (storageRooms >= 1 || enclosedStockpiles >= 1) {
    granScore += 12;
    granMissing.push('Expand specialized Granary, Armory Vault, and Warehouse rooms');
  } else {
    granMissing.push('Construct enclosed Storage Quarter rooms');
  }
  if (coolers >= 1 || passiveCoolers >= 1) {
    granScore += coolers >= 1 ? 22 : 16;
    granCompleted.push(
      coolers >= 1
        ? `${coolers} Freezer Cooler${coolers === 1 ? '' : 's'} protecting cold chain`
        : `${passiveCoolers} Passive Cooler${passiveCoolers === 1 ? '' : 's'} active`
    );
  } else {
    granMissing.push('Install Freezer Cooler or Passive Cooler for cold chain');
  }
  if (hydroponicsBasins >= 1) {
    granScore += Math.min(18, hydroponicsBasins * 8) + (sunLamps >= 1 ? 6 : 0);
    granCompleted.push(
      sunLamps >= 1
        ? `${hydroponicsBasins} Hydroponics Basin${hydroponicsBasins === 1 ? '' : 's'} boosted by Sun Lamp`
        : `${hydroponicsBasins} Hydroponics Basin${hydroponicsBasins === 1 ? '' : 's'} online`
    );
  } else if (biome === 'tundra' || biome === 'desert' || day >= 12) {
    granMissing.push('Install indoor Hydroponics Basins and Sun Lamp for year-round harvests');
  } else {
    granScore += 10;
  }
  if ((state.resources.meal ?? 0) >= residents.length * 3) {
    granScore += 6;
    granCompleted.push('Meal pantry reserves stocked');
  } else {
    granMissing.push('Stock at least 3 meals per colonist');
  }
  const granProgress: MultiDistrictProgress = {
    id: 'granary_cold_chain',
    name: 'Granary & Cold Chain',
    masterplanDistrict: 'storage_quarter',
    score: clampDistrictScore(granScore),
    status: classifyMultiDistrictStatus(granScore),
    completedChecks: granCompleted,
    missingChecks: granMissing,
  };

  // -------------------------------------------------------------------------
  // 5. Power & Alien Grid
  // -------------------------------------------------------------------------
  const powerCompleted: string[] = [];
  const powerMissing: string[] = [];
  let powerScore = 0;
  const baseGenerators =
    (c.solar_panel ?? 0) +
    (c.wind_turbine ?? 0) +
    (c.geothermal_generator ?? 0) +
    (c.wood_generator ?? 0) +
    (c.chemfuel_generator ?? 0) +
    zeroPointGen;
  const batteries = c.battery ?? 0;

  if (baseGenerators >= 1 && (batteries >= 1 || zeroPointGen >= 1 || (c.geothermal_generator ?? 0) >= 1)) {
    powerScore += Math.min(36, baseGenerators * 8 + batteries * 6);
    powerCompleted.push(`${baseGenerators} power generator${baseGenerators === 1 ? '' : 's'} and ${batteries} battery bank${batteries === 1 ? '' : 's'}`);
  } else if (baseGenerators >= 1) {
    powerScore += 16;
    powerMissing.push('Pair generators with Battery storage');
  } else {
    powerMissing.push('Establish colony electrical power grid');
  }

  if (hasAlienAccess || alienTotalBuilt > 0) {
    if (xenoLab >= 1) {
      powerScore += 16;
      powerCompleted.push('Xeno-Decoding Lab operational');
    } else {
      powerMissing.push('Construct Xeno-Decoding Lab');
    }
    if (zeroPointGen >= 1) {
      powerScore += 20;
      powerCompleted.push(`Zero-Point Reactor outputting +${zeroPointWatts}W`);
    } else {
      powerMissing.push('Construct +5,000W Zero-Point Reactor');
    }
    if (xenoForge >= 1) {
      powerScore += 16;
      powerCompleted.push('Xeno-Forge Foundry operational');
    } else {
      powerMissing.push('Construct Xeno-Forge Foundry');
    }
    if (synthKitchen >= 1) {
      powerScore += 12;
      powerCompleted.push('Molecular Synth-Kitchen operational');
    } else {
      powerMissing.push('Construct Molecular Synth-Kitchen');
    }
  } else {
    // Before Alien tech is decoded, score clean conventional grid expansion up to 70/100
    const steadyPower =
      (c.geothermal_generator ?? 0) * 18 +
      (c.wind_turbine ?? 0) * 12 +
      (c.chemfuel_generator ?? 0) * 10 +
      (c.wood_generator ?? 0) * 8;
    powerScore += Math.min(34, steadyPower + Math.max(0, baseGenerators - 1) * 8);
    if (day >= 14) {
      powerMissing.push('Recover and decode Alien salvage for Zero-Point and Xeno facilities');
    }
  }
  const powerProgress: MultiDistrictProgress = {
    id: 'power_alien_grid',
    name: 'Power & Alien Grid',
    masterplanDistrict: 'industrial_xeno',
    score: clampDistrictScore(powerScore),
    status: classifyMultiDistrictStatus(powerScore),
    completedChecks: powerCompleted,
    missingChecks: powerMissing,
  };

  // -------------------------------------------------------------------------
  // 6. Perimeter Citadel & Starport
  // -------------------------------------------------------------------------
  const defCompleted: string[] = [];
  const defMissing: string[] = [];
  let defScore = 0;
  const sandbags = c.sandbag ?? 0;
  const traps = c.spike_trap ?? 0;
  const turrets = c.turret ?? 0;
  const mortars = c.mortar ?? 0;
  const stoneWalls = (c.stone_wall ?? 0) + (c.bio_alloy_wall ?? 0);

  defScore += Math.min(18, Math.floor(stoneWalls / 4) * 3);
  defScore += Math.min(14, sandbags * 3 + traps * 2);
  defScore += Math.min(18, turrets * 9);
  defScore += Math.min(10, mortars * 10);

  if (sandbags >= 2 || stoneWalls >= 12) {
    defCompleted.push(`${stoneWalls} masonry walls and ${sandbags} sandbags`);
  } else {
    defMissing.push('Reinforce outer defense ring with stone walls and sandbags');
  }
  if (turrets >= 1) {
    defCompleted.push(`${turrets} Auto-Turret${turrets === 1 ? '' : 's'} defending perimeter`);
  } else if (state.research?.unlocked?.precision_turrets) {
    defMissing.push('Deploy perimeter Auto-Turrets');
  }
  if (mortars >= 1) {
    defCompleted.push('Counter-battery Mortar Artillery ready');
  } else if (day >= 12 && state.research?.unlocked?.precision_turrets) {
    defMissing.push('Deploy Mortar Artillery battery');
  }

  if (starport.techUnlocked || starport.reactor >= 1) {
    const shipStepsDone =
      (starport.reactor >= 1 ? 1 : 0) +
      Math.min(2, starport.beams) +
      Math.min(2, starport.engines) +
      (starport.aiCores >= 1 ? 1 : 0) +
      Math.min(starport.requiredCaskets, starport.caskets);
    const shipStepsTotal = 6 + starport.requiredCaskets;
    defScore += Math.round((shipStepsDone / shipStepsTotal) * 40);
    if (starport.hullComplete) {
      defCompleted.push(
        starport.launchActive
          ? 'Modular Starship launch sequence active'
          : 'Modular Starship hull complete and launch-ready'
      );
    } else {
      defMissing.push('Complete connected Modular Starship components');
    }
  } else if (turrets >= 2 && mortars >= 1 && sandbags >= 4) {
    defScore += 20;
    defMissing.push('Research Starship Engineering to establish Starport');
  }

  const defProgress: MultiDistrictProgress = {
    id: 'perimeter_citadel_starport',
    name: 'Perimeter Citadel & Starport',
    masterplanDistrict: 'defense_ring',
    score: clampDistrictScore(defScore),
    status: classifyMultiDistrictStatus(defScore),
    completedChecks: defCompleted,
    missingChecks: defMissing,
  };

  const districts: MultiDistrictProgress[] = [
    civicProgress,
    resProgress,
    workProgress,
    granProgress,
    powerProgress,
    defProgress,
  ];
  const districtsById: Record<MultiDistrictCivId, MultiDistrictProgress> = {
    civic_core: civicProgress,
    residential_schoolhouse: resProgress,
    workshop_armory: workProgress,
    granary_cold_chain: granProgress,
    power_alien_grid: powerProgress,
    perimeter_citadel_starport: defProgress,
  };

  const overallScore = clampDistrictScore(
    districts.reduce((sum, d) => sum + d.score, 0) / districts.length
  );
  const districtsReadyCount = districts.filter(
    (d) => d.status === 'ready' || d.status === 'complete'
  ).length;

  // -------------------------------------------------------------------------
  // Deterministic Next Recommended District Action
  // -------------------------------------------------------------------------
  let nextRecommendedDistrictAction: MultiDistrictRecommendedAction | null = null;

  if (stalledBlueprintCount > 0) {
    const firstStalled = stalledBlueprints[0];
    nextRecommendedDistrictAction = {
      id: 'sweep_stalled_blueprints',
      districtId: 'civic_core',
      districtName: 'Civic Core',
      masterplanDistrict: 'civic_square',
      structure: firstStalled.structure,
      minDay: 8,
      priority: 100,
      title: 'Clear Stalled Blueprints',
      reason: `Sweep ${stalledBlueprintCount} unreachable or blocked blueprint${stalledBlueprintCount === 1 ? '' : 's'} with full resource refund so builders never deadlock.`,
    };
  } else if (biome === 'tundra' && day >= 10 && state.research?.unlocked?.electricity && heaters < 1) {
    nextRecommendedDistrictAction = {
      id: 'build_tundra_heater',
      districtId: 'residential_schoolhouse',
      districtName: 'Residential & Schoolhouse',
      masterplanDistrict: 'residential_row',
      structure: 'heater',
      minDay: 10,
      priority: 96,
      title: 'Install Tundra Electric Heater',
      reason: 'Keep enclosed living and research rooms warm through harsh tundra winters.',
    };
  } else if (biome === 'desert' && day >= 10 && coolers < 1 && passiveCoolers < 1) {
    const elec = Boolean(state.research?.unlocked?.electricity);
    nextRecommendedDistrictAction = {
      id: elec ? 'build_desert_cooler' : 'build_desert_passive_cooler',
      districtId: 'granary_cold_chain',
      districtName: 'Granary & Cold Chain',
      masterplanDistrict: 'storage_quarter',
      structure: elec ? 'cooler' : 'passive_cooler',
      minDay: 10,
      priority: 95,
      title: elec ? 'Install Desert Freezer Cooler' : 'Build Desert Passive Cooler',
      reason: 'Protect colonists and food reserves from desert heatwaves without stalling work.',
    };
  } else if (starport.techUnlocked && !starport.hullComplete) {
    const nextShipPart: StructureType =
      starport.reactor < 1
        ? 'ship_reactor'
        : starport.beams < 2
          ? 'ship_beam'
          : starport.engines < 2
            ? 'ship_engine'
            : starport.aiCores < 1
              ? 'ship_ai_core'
              : 'ship_casket';
    nextRecommendedDistrictAction = {
      id: `build_${nextShipPart}`,
      districtId: 'perimeter_citadel_starport',
      districtName: 'Perimeter Citadel & Starport',
      masterplanDistrict: 'defense_ring',
      structure: nextShipPart,
      minDay: 14,
      priority: 93,
      title: `Assemble ${STRUCTURES[nextShipPart]?.name ?? 'Starship Module'}`,
      reason: 'Connect remaining Modular Starship components onto the open hull spine.',
    };
  } else if (starport.techUnlocked && starport.hullComplete && !starport.launchActive) {
    nextRecommendedDistrictAction = {
      id: 'ignite_starship_launch',
      districtId: 'perimeter_citadel_starport',
      districtName: 'Perimeter Citadel & Starport',
      masterplanDistrict: 'defense_ring',
      structure: 'ship_reactor',
      minDay: 14,
      priority: 92,
      title: 'Ignite Modular Starship Launch',
      reason: 'All 5 modular starship systems are connected; verify +200W grid headroom and launch.',
    };
  } else if (
    (biome === 'tundra' || biome === 'desert') &&
    day >= 10 &&
    state.research?.unlocked?.electricity &&
    hydroponicsBasins < 2
  ) {
    nextRecommendedDistrictAction = {
      id: 'build_biome_hydroponics',
      districtId: 'granary_cold_chain',
      districtName: 'Granary & Cold Chain',
      masterplanDistrict: 'industrial_xeno',
      structure: 'hydroponics_basin',
      minDay: 10,
      priority: 90,
      title: 'Build Indoor Hydroponics Basin',
      reason: `Guarantee climate-proof year-round food harvests on ${biome} maps through extreme weather.`,
    };
  } else if (
    (biome === 'tundra' || biome === 'desert') &&
    day >= 10 &&
    state.research?.unlocked?.electricity &&
    hydroponicsBasins >= 1 &&
    sunLamps < 1
  ) {
    nextRecommendedDistrictAction = {
      id: 'build_biome_sun_lamp',
      districtId: 'granary_cold_chain',
      districtName: 'Granary & Cold Chain',
      masterplanDistrict: 'industrial_xeno',
      structure: 'sun_lamp',
      minDay: 10,
      priority: 88,
      title: 'Link Horticultural Sun Lamp',
      reason: 'Boost indoor Hydroponics Basins by +35% during daylight hours when grid reserves are safe.',
    };
  } else if (day >= 6 && !hasEnclosedSchoolDesk) {
    nextRecommendedDistrictAction = {
      id: 'build_children_schoolhouse',
      districtId: 'residential_schoolhouse',
      districtName: 'Residential & Schoolhouse',
      masterplanDistrict: 'children_schoolhouse',
      structure: 'school_desk',
      minDay: 6,
      priority: 86,
      title: "Build Indoor Children's Schoolhouse",
      reason: 'Establish an enclosed classroom and playroom facing North Schoolhouse Avenue.',
    };
  } else if (day >= 10 && (storageRooms < 2 || enclosedShelves < 4)) {
    nextRecommendedDistrictAction = {
      id: 'build_specialized_storage',
      districtId: 'granary_cold_chain',
      districtName: 'Granary & Cold Chain',
      masterplanDistrict: 'storage_quarter',
      structure: 'shelf',
      minDay: 10,
      priority: 82,
      title: 'Expand Specialized Storage Rooms',
      reason: 'Complete Granary Cold Storage, Armory Wardrobe Vault, and Materials Warehouse rooms.',
    };
  } else if (day >= 14 && hasAlienAccess && (xenoLab < 1 || zeroPointGen < 1 || xenoForge < 1 || synthKitchen < 1)) {
    const nextAlien: StructureType =
      zeroPointGen < 1 && baseGenerators < 3
        ? 'zero_point_gen'
        : xenoLab < 1
          ? 'xeno_lab'
          : zeroPointGen < 1
            ? 'zero_point_gen'
            : xenoForge < 1
              ? 'xeno_forge'
              : 'synth_kitchen';
    nextRecommendedDistrictAction = {
      id: `build_alien_${nextAlien}`,
      districtId: 'power_alien_grid',
      districtName: 'Power & Alien Grid',
      masterplanDistrict: 'industrial_xeno',
      structure: nextAlien,
      minDay: 14,
      priority: 80,
      title: `Construct ${STRUCTURES[nextAlien]?.name ?? 'Alien Facility'}`,
      reason: 'Deploy decoded physical Alien production and +5,000W Zero-Point power infrastructure with real costs.',
    };
  } else if (day >= 12 && masterplanReport.avenueCompletionPct < 50) {
    nextRecommendedDistrictAction = {
      id: 'pave_masterplan_avenues',
      districtId: 'civic_core',
      districtName: 'Civic Core',
      masterplanDistrict: 'civic_square',
      structure: state.research?.unlocked?.stonecutting ? 'stone_floor' : 'wood_floor',
      minDay: 12,
      priority: 76,
      title: 'Pave 2-Tile Masterplan Avenues',
      reason: 'Connect city districts along 2-tile wide stone boulevards without overwriting crops or walls.',
    };
  } else {
    const weakest = districts
      .filter((d) => d.missingChecks.length > 0 && d.status !== 'complete')
      .sort((a, b) => a.score - b.score || a.id.localeCompare(b.id))[0];
    if (weakest) {
      nextRecommendedDistrictAction = {
        id: `strengthen_${weakest.id}`,
        districtId: weakest.id,
        districtName: weakest.name,
        masterplanDistrict: weakest.masterplanDistrict,
        minDay: 10,
        priority: Math.max(20, 75 - Math.floor(weakest.score / 2)),
        title: `Strengthen ${weakest.name}`,
        reason: weakest.missingChecks[0],
      };
    }
  }

  const summary =
    `Civilization Readiness ${overallScore}/100 (${districtsReadyCount}/6 districts ready on ${biome} Day ${day}) · ` +
    `Stalled blueprints: ${stalledBlueprintCount}` +
    (nextRecommendedDistrictAction
      ? ` · Next: ${nextRecommendedDistrictAction.title}`
      : ' · All 6 districts complete');

  return {
    day,
    biome,
    overallScore,
    districtsReadyCount,
    districts,
    districtsById,
    masterplanReport,
    nextRecommendedDistrictAction,
    stalledBlueprintCount,
    stalledBlueprints,
    thermalResilience: {
      biome,
      heaters,
      coolers,
      passiveCoolers,
      hydroponicsBasins,
      sunLamps,
      resilient: thermalResilient,
    },
    alienGrid: {
      hasAlienAccess,
      xenoLab,
      xenoForge,
      zeroPointGen,
      synthKitchen,
      androidCradle,
      dreamDome,
      totalBuilt: alienTotalBuilt,
      zeroPointWatts,
    },
    starport,
    summary,
  };
}

