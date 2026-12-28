import { computeReachableTiles, isTileWalkable } from './pathfinding';
import { GameState, StructureType, Tile } from './types';

export type RoomKind =
  | 'prison'
  | 'hospital'
  | 'bedroom'
  | 'barracks'
  | 'tavern'
  | 'cafe'
  | 'entertainment'
  | 'kitchen'
  | 'dining'
  | 'lab'
  | 'workshop'
  | 'storage'
  | 'outdoors';

export interface RoomInfo {
  id: number;
  kind: RoomKind;
  impressiveness: number; // 0..100
  tileCount: number;
  size: number;
  isIndoors: boolean;
  enclosed: boolean;
  cleanliness: number; // 0..1 average (1 - filth)
  filthCount: number;
  bedCount: number;
  hasLight: boolean;
  hasHeat: boolean;
  hasHeater: boolean;
  hasCooler: boolean;
}

export interface HeatTile {
  x: number;
  y: number;
  radius: number;
}

// Keep construction mandates and usable bed counts tied to the same camp.
export function campAnchor(s: GameState, fires: Tile[] | undefined, stock: Tile[]) {
  const center = s.landing ?? { x: Math.floor(s.width / 2), y: Math.floor(s.height / 2) };
  const choices = fires ?? stock.filter(t => isTileWalkable(t));
  const d = (p: Tile) => (p.x - center.x) ** 2 + (p.y - center.y) ** 2;
  return choices.length ? choices.reduce((a,b) => d(b) < d(a) ? b : a) : center;
}

export interface ColonyIndex {
  gridVersion: number;
  width: number;
  height: number;
  structureCounts: Partial<Record<StructureType, number>>;
  structureTiles: Partial<Record<StructureType, Tile[]>>;
  shipModuleTiles: Tile[];
  workshopCount: number;
  productionStationCount: number;
  workshopTiles: Tile[];
  entertainmentCount: number;
  entertainmentTiles: Tile[];
  socialVenueTiles: Tile[];
  blueprints: Tile[];
  damagedStructures: Tile[];
  brokenMachineTiles: Tile[];
  designations: {
    chop: Tile[];
    mine: Tile[];
    harvest: Tile[];
    deconstruct: Tile[];
  };
  burningTiles: Tile[];
  fireTiles: Tile[];
  filthTiles: Tile[];
  growTiles: Tile[];
  riceTiles: Tile[];
  harvestTiles: Tile[];
  stockpileTiles: Tile[];
  berryTiles: Tile[];
  warmTiles: Tile[];
  heatTiles: HeatTile[];
  shelteredBeds: number;
  totalBeds: number;
  blueprintBeds: number;
  exposedBedCoords: Array<{ x: number; y: number }>;
  roomGrid: Int16Array; // 0 / -1 = outdoors, >0 = roomId
  rooms: Map<number, RoomInfo>;
  colonyCenterX: number;
  colonyCenterY: number;
}

let cachedIndex: ColonyIndex | null = null;
let cachedTilesRef: Tile[][] | null = null;

export function markGridDirty(state: GameState): void {
  state.gridVersion = (state.gridVersion ?? 0) + 1;
}

export function invalidateColonyIndex(): void {
  cachedIndex = null;
  cachedTilesRef = null;
}

function isWallOrDoor(tile: Tile): boolean {
  if (tile.natural === 'rock' || tile.natural === 'steel_ore') return true;
  if (!tile.structure) return false;
  const t = tile.structure.type;
  return t === 'wood_wall' || t === 'stone_wall' || t === 'door';
}

function getHeatRadius(st: StructureType): number {
  if (st === 'heater') return 7.5;
  if (st === 'campfire') return 6.2;
  if (st === 'torch') return 4.5;
  if (st === 'hearth_cafe') return 4.2;
  if (st === 'stove') return 3.8;
  return 0;
}

export function getColonyIndex(state: GameState): ColonyIndex {
  const gv = state.gridVersion ?? 0;
  if (
    cachedIndex &&
    cachedTilesRef === state.tiles &&
    cachedIndex.gridVersion === gv &&
    cachedIndex.width === state.width &&
    cachedIndex.height === state.height
  ) {
    return cachedIndex;
  }

  const w = state.width;
  const h = state.height;
  const structureCounts: Partial<Record<StructureType, number>> = {};
  const structureTiles: Partial<Record<StructureType, Tile[]>> = {};
  const shipModuleTiles: Tile[] = [];
  const workshopTiles: Tile[] = [];
  const entertainmentTiles: Tile[] = [];
  const socialVenueTiles: Tile[] = [];
  let productionStationCount = 0;
  const blueprints: Tile[] = [];
  const damagedStructures: Tile[] = [];
  const brokenMachineTiles: Tile[] = [];
  const designations = {
    chop: [] as Tile[],
    mine: [] as Tile[],
    harvest: [] as Tile[],
    deconstruct: [] as Tile[],
  };
  const fireTiles: Tile[] = [];
  const filthTiles: Tile[] = [];
  const growTiles: Tile[] = [];
  const riceTiles: Tile[] = [];
  const harvestTiles: Tile[] = [];
  const stockpileTiles: Tile[] = [];
  const berryTiles: Tile[] = [];
  const warmTiles: Tile[] = [];
  const heatTiles: HeatTile[] = [];
  const colonistBedCoords: number[] = [];
  let blueprintBeds = 0;

  let sumX = 0;
  let sumY = 0;
  let centerCount = 0;

  for (let y = 0; y < h; y++) {
    const row = state.tiles[y];
    for (let x = 0; x < w; x++) {
      const t = row[x];
      if (t.structure) {
        const st = t.structure.type;
        structureCounts[st] = (structureCounts[st] ?? 0) + 1;
        let arr = structureTiles[st];
        if (!arr) {
          arr = [];
          structureTiles[st] = arr;
        }
        arr.push(t);
        if (
          st === 'ship_reactor' ||
          st === 'ship_beam' ||
          st === 'ship_engine' ||
          st === 'ship_ai_core' ||
          st === 'ship_casket'
        ) {
          shipModuleTiles.push(t);
        }
        if (
          st === 'forge' ||
          st === 'mill' ||
          st === 'loom' ||
          st === 'sewing_table' ||
          st === 'herb_bench' ||
          st === 'stonecutter' ||
          st === 'machining_table' ||
          st === 'butcher_table' ||
          st === 'nutrient_paste' ||
          st === 'brewery' ||
          st === 'hydroponics_basin' ||
          st === 'biofuel_refinery' ||
          st === 'fabrication_bench' ||
          st === 'electric_smelter' ||
          st === 'deep_drill' ||
          st === 'drug_lab' ||
          st === 'art_bench' ||
          st === 'sun_lamp'
        ) {
          productionStationCount++;
          workshopTiles.push(t);
        } else if (st === 'research_bench' || st === 'multi_analyzer') {
          workshopTiles.push(t);
        }
        if (st === 'tavern_bar' || st === 'hearth_cafe' || st === 'game_hall' || st === 'horseshoe_pin') {
          entertainmentTiles.push(t);
          socialVenueTiles.push(t);
        } else if (st === 'table') {
          socialVenueTiles.push(t);
        }
        if (t.structure.hp < t.structure.maxHp * 0.96) {
          damagedStructures.push(t);
        }
        if (t.structure.brokenDown) {
          brokenMachineTiles.push(t);
        }
        const heatRadius = getHeatRadius(st);
        if (heatRadius > 0) {
          warmTiles.push(t);
          heatTiles.push({ x, y, radius: heatRadius });
        }
        if (st === 'bed' || st === 'med_bed') {
          colonistBedCoords.push(y * w + x);
        }
        if (
          st === 'bed' ||
          st === 'med_bed' ||
          st === 'table' ||
          st === 'campfire' ||
          st === 'stove' ||
          st === 'research_bench' ||
          st === 'tavern_bar' ||
          st === 'hearth_cafe' ||
          st === 'game_hall'
        ) {
          sumX += x + 0.5;
          sumY += y + 0.5;
          centerCount++;
        }
      }
      if (t.blueprint) {
        blueprints.push(t);
        if (t.blueprint.structure === 'bed' || t.blueprint.structure === 'med_bed') {
          blueprintBeds++;
        }
      }
      if (t.designation !== 'none') {
        designations[t.designation].push(t);
      }
      if ((t.fire ?? 0) > 0.05) fireTiles.push(t);
      if ((t.filth ?? 0) >= 0.35) filthTiles.push(t);
      if (t.zone === 'grow' && !t.zonePolicy) growTiles.push(t);
      if (t.natural === 'crop_rice') {
        riceTiles.push(t); // Plants still mature after the zone is removed.
        if (t.zone === 'grow' && t.zonePolicy !== 'paused') harvestTiles.push(t);
      }
      if (t.zone === 'stockpile') {
        if (!t.zonePolicy && isTileWalkable(t) && t.terrain !== 'water') stockpileTiles.push(t);
        if (centerCount < 4) {
          sumX += x + 0.5;
          sumY += y + 0.5;
          centerCount++;
        }
      }
      if (t.natural === 'berry_bush') berryTiles.push(t);
    }
  }

  // Lightweight flood-fill Room Detection (enclosed spaces 1 <= size <= 400 tiles)
  const roomGrid = new Int16Array(w * h); // 0 = unassigned, -1 = outdoors, >0 = roomId
  const rooms = new Map<number, RoomInfo>();
  const queue = new Int32Array(w * h);
  let nextRoomId = 1;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (roomGrid[idx] !== 0) continue;
      if (isWallOrDoor(state.tiles[y][x])) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = idx;
      roomGrid[idx] = -2; // temp visited
      let touchesEdge = false;
      let beds = 0;
      let medBeds = 0;
      let prisonBeds = 0;
      let tables = 0;
      let horseshoePins = 0;
      let tavernBars = 0;
      let hearthCafes = 0;
      let gameHalls = 0;
      let productionStations = 0;
      let stoves = 0;
      let campfires = 0;
      let researchBenches = 0;
      let powerUtility = 0;
      let floors = 0;
      let shelves = 0;
      let stockpileCount = 0;
      let masterworks = 0;
      let filthCount = 0;
      let cleanlinessSum = 0;
      let hasLight = false;
      let hasHeat = false;
      let hasCooler = false;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur / w) | 0;
        if (cx === 0 || cy === 0 || cx === w - 1 || cy === h - 1) {
          touchesEdge = true;
        }
        const tile = state.tiles[cy][cx];
        if (tile.terrain === 'wood_floor' || tile.terrain === 'stone_floor') floors++;
        if (tile.zone === 'stockpile') stockpileCount++;
        const fVal = Math.max(0, Math.min(1, tile.filth ?? 0));
        cleanlinessSum += 1 - fVal;
        if (fVal >= 0.35) filthCount++;

        if (tile.structure) {
          const st = tile.structure.type;
          if (st === 'bed') beds++;
          else if (st === 'med_bed') medBeds++;
          else if (st === 'prison_bed') prisonBeds++;
          else if (st === 'table') tables++;
          else if (st === 'horseshoe_pin') horseshoePins++;
          else if (st === 'tavern_bar') {
            tavernBars++;
            hasLight = true;
          } else if (st === 'hearth_cafe') {
            hearthCafes++;
            hasLight = true;
            hasHeat = true;
          } else if (st === 'game_hall') {
            gameHalls++;
            hasLight = true;
          } else if (
            st === 'forge' ||
            st === 'mill' ||
            st === 'loom' ||
            st === 'sewing_table' ||
            st === 'herb_bench' ||
            st === 'stonecutter' ||
            st === 'machining_table' ||
            st === 'butcher_table' ||
            st === 'nutrient_paste' ||
            st === 'brewery' ||
            st === 'hydroponics_basin' ||
            st === 'biofuel_refinery' ||
            st === 'fabrication_bench' ||
            st === 'electric_smelter' ||
            st === 'deep_drill' ||
            st === 'drug_lab' ||
            st === 'art_bench' ||
            st === 'sun_lamp'
          ) {
            productionStations++;
            if (
              st === 'machining_table' ||
              st === 'nutrient_paste' ||
              st === 'brewery' ||
              st === 'hydroponics_basin' ||
              st === 'biofuel_refinery' ||
              st === 'fabrication_bench' ||
              st === 'electric_smelter' ||
              st === 'deep_drill' ||
              st === 'drug_lab' ||
              st === 'sun_lamp'
            ) {
              hasLight = true;
            }
          } else if (st === 'stove') {
            stoves++;
            hasLight = true;
            hasHeat = true;
          } else if (st === 'campfire') {
            campfires++;
            hasLight = true;
            hasHeat = true;
          } else if (st === 'research_bench' || st === 'multi_analyzer') {
            researchBenches++;
            hasLight = true;
          } else if (st === 'shelf' || st === 'tool_cabinet') {
            shelves++;
          } else if (st === 'lamp') {
            hasLight = true;
          } else if (st === 'torch') {
            hasLight = true;
            hasHeat = true;
          } else if (st === 'heater') {
            hasLight = true;
            hasHeat = true;
          } else if (st === 'cooler') {
            hasCooler = true;
          } else if (
            st === 'battery' ||
            st === 'solar_panel' ||
            st === 'ship_reactor' ||
            st === 'ship_beam' ||
            st === 'ship_engine' ||
            st === 'ship_ai_core' ||
            st === 'ship_casket'
          ) {
            powerUtility++;
            if (st === 'ship_reactor' || st === 'ship_engine' || st === 'ship_ai_core' || st === 'ship_casket') {
              hasLight = true;
            }
          }
          if (tile.structure.quality === 'masterwork') masterworks++;
        }

        // 4-neighbor expansion
        if (cx + 1 < w) {
          const ni = cur + 1;
          if (roomGrid[ni] === 0 && !isWallOrDoor(state.tiles[cy][cx + 1])) {
            roomGrid[ni] = -2;
            queue[tail++] = ni;
          }
        }
        if (cx - 1 >= 0) {
          const ni = cur - 1;
          if (roomGrid[ni] === 0 && !isWallOrDoor(state.tiles[cy][cx - 1])) {
            roomGrid[ni] = -2;
            queue[tail++] = ni;
          }
        }
        if (cy + 1 < h) {
          const ni = cur + w;
          if (roomGrid[ni] === 0 && !isWallOrDoor(state.tiles[cy + 1][cx])) {
            roomGrid[ni] = -2;
            queue[tail++] = ni;
          }
        }
        if (cy - 1 >= 0) {
          const ni = cur - w;
          if (roomGrid[ni] === 0 && !isWallOrDoor(state.tiles[cy - 1][cx])) {
            roomGrid[ni] = -2;
            queue[tail++] = ni;
          }
        }
      }

      if (touchesEdge || tail > 400 || tail < 1) {
        for (let i = 0; i < tail; i++) roomGrid[queue[i]] = -1;
      } else {
        const rid = nextRoomId++;
        for (let i = 0; i < tail; i++) roomGrid[queue[i]] = rid;

        let kind: RoomKind = 'workshop';
        if (prisonBeds > 0) kind = 'prison';
        else if (medBeds > 0) kind = 'hospital';
        else if (beds === 1) kind = 'bedroom';
        else if (beds >= 2) kind = 'barracks';
        else if (tavernBars > 0) kind = 'tavern';
        else if (hearthCafes > 0) kind = 'cafe';
        else if (gameHalls > 0) kind = 'entertainment';
        else if (productionStations > 0) kind = 'workshop';
        else if (stoves > 0 || (campfires > 0 && tables === 0)) kind = 'kitchen';
        else if (tables > 0 || horseshoePins > 0) kind = 'dining';
        else if (researchBenches > 0) kind = 'lab';
        else if (powerUtility > 0) kind = 'workshop';
        else if (shelves > 0 || stockpileCount > 0 || hasCooler) kind = 'storage';
        else kind = 'workshop';

        const floorRatio = floors / Math.max(1, tail);
        const cleanliness = Number((cleanlinessSum / Math.max(1, tail)).toFixed(2));
        const bedCount = beds + medBeds + prisonBeds;
        const impressiveness = Math.max(
          5,
          Math.min(
            100,
            Math.round(
              16 +
                Math.min(28, tail * 1.6) +
                floorRatio * 22 +
                (hasLight ? 6 : 0) +
                shelves * 6 +
                tavernBars * 10 +
                hearthCafes * 9 +
                gameHalls * 9 +
                productionStations * 3 +
                masterworks * 14 -
                filthCount * 8 -
                Math.round((1 - cleanliness) * 14)
            )
          )
        );
        rooms.set(rid, {
          id: rid,
          kind,
          impressiveness,
          tileCount: tail,
          size: tail,
          isIndoors: true,
          enclosed: true,
          cleanliness,
          filthCount,
          bedCount,
          hasLight,
          hasHeat,
          hasHeater: hasHeat,
          hasCooler,
        });
      }
    }
  }

  const anchor = campAnchor(state, structureTiles.campfire, stockpileTiles);
  const accessible = colonistBedCoords.length ? computeReachableTiles(state, anchor.x, anchor.y) : null;
  let shelteredBeds = 0;
  const exposedBedCoords: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < colonistBedCoords.length; i++) {
    const flat = colonistBedCoords[i];
    if (roomGrid[flat] > 0 && accessible?.[flat] && !(state.tiles[(flat / w) | 0][flat % w].fire)) {
      shelteredBeds++;
    } else {
      exposedBedCoords.push({ x: flat % w, y: (flat / w) | 0 });
    }
  }

  cachedIndex = {
    gridVersion: gv,
    width: w,
    height: h,
    structureCounts,
    structureTiles,
    shipModuleTiles,
    workshopCount: workshopTiles.length,
    productionStationCount,
    workshopTiles,
    entertainmentCount: entertainmentTiles.length,
    entertainmentTiles,
    socialVenueTiles,
    blueprints,
    damagedStructures,
    brokenMachineTiles,
    designations,
    burningTiles: fireTiles,
    fireTiles,
    filthTiles,
    growTiles,
    riceTiles,
    harvestTiles,
    stockpileTiles,
    berryTiles,
    warmTiles,
    heatTiles,
    shelteredBeds,
    totalBeds: colonistBedCoords.length,
    blueprintBeds,
    exposedBedCoords,
    roomGrid,
    rooms,
    colonyCenterX: centerCount > 0 ? sumX / centerCount : w / 2,
    colonyCenterY: centerCount > 0 ? sumY / centerCount : h / 2,
  };
  cachedTilesRef = state.tiles;
  return cachedIndex;
}

export function getRoomAt(state: GameState, tx: number, ty: number): RoomInfo | null {
  const idx = getColonyIndex(state);
  const x = Math.max(0, Math.min(idx.width - 1, Math.floor(tx)));
  const y = Math.max(0, Math.min(idx.height - 1, Math.floor(ty)));
  const rid = idx.roomGrid[y * idx.width + x];
  if (rid <= 0) return null;
  return idx.rooms.get(rid) ?? null;
}

export function isTileEnclosed(state: GameState, tx: number, ty: number): boolean {
  return getRoomAt(state, tx, ty) !== null;
}

export function isTileIndoors(state: GameState, tx: number, ty: number): boolean {
  return isTileEnclosed(state, tx, ty);
}

