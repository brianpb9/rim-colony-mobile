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
import type { GameState, Tile } from '../types';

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
