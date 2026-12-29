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
  insulation?: number;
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
  return t === 'wood_wall' || t === 'stone_wall' || t === 'bio_alloy_wall' || t === 'door';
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
          st === 'sun_lamp' ||
          st === 'xeno_lab' ||
          st === 'xeno_forge' ||
          st === 'android_cradle' ||
          st === 'synth_kitchen'
        ) {
          productionStationCount++;
          workshopTiles.push(t);
        } else if (st === 'research_bench' || st === 'multi_analyzer') {
          workshopTiles.push(t);
        }
        if (
          st === 'tavern_bar' ||
          st === 'hearth_cafe' ||
          st === 'game_hall' ||
          st === 'horseshoe_pin' ||
          st === 'dream_dome' ||
          st === 'school_desk'
        ) {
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
          st === 'game_hall' ||
          st === 'dream_dome' ||
          st === 'school_desk'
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
  const boundaryStamp = new Int32Array(w * h);
  const rooms = new Map<number, RoomInfo>();
  const queue = new Int32Array(w * h);
  let nextRoomId = 1;
  let stampCounter = 0;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (roomGrid[idx] !== 0) continue;
      if (isWallOrDoor(state.tiles[y][x])) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = idx;
      roomGrid[idx] = -2; // temp visited
      const curStamp = ++stampCounter;
      let touchesEdge = false;
      let beds = 0;
      let medBeds = 0;
      let prisonBeds = 0;
      let tables = 0;
      let horseshoePins = 0;
      let tavernBars = 0;
      let hearthCafes = 0;
      let gameHalls = 0;
      let schoolDesks = 0;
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
      let wallScoreSum = 0;
      let wallCount = 0;
      let bioAlloyWallCount = 0;
      let doorBoundaryCount = 0;

      const recordBoundaryTile = (ni: number, bt: Tile) => {
        if (boundaryStamp[ni] === curStamp) return;
        boundaryStamp[ni] = curStamp;
        const bst = bt.structure?.type;
        if (bst === 'bio_alloy_wall') {
          wallScoreSum += 0.98;
          bioAlloyWallCount++;
        } else if (bst === 'stone_wall' || bt.natural === 'rock' || bt.natural === 'steel_ore') {
          wallScoreSum += 0.9;
        } else if (bst === 'wood_wall') {
          wallScoreSum += 0.7;
        } else if (bst === 'door') {
          wallScoreSum += 0.65;
          doorBoundaryCount++;
        } else {
          wallScoreSum += 0.45;
        }
        wallCount++;
      };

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
          } else if (st === 'game_hall' || st === 'dream_dome') {
            gameHalls++;
            hasLight = true;
          } else if (st === 'school_desk') {
            schoolDesks++;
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
            st === 'sun_lamp' ||
            st === 'xeno_lab' ||
            st === 'xeno_forge' ||
            st === 'android_cradle' ||
            st === 'synth_kitchen'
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
              st === 'sun_lamp' ||
              st === 'xeno_lab' ||
              st === 'xeno_forge' ||
              st === 'android_cradle' ||
              st === 'synth_kitchen'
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
            st === 'wood_generator' ||
            st === 'chemfuel_generator' ||
            st === 'wind_turbine' ||
            st === 'watermill_generator' ||
            st === 'geothermal_generator' ||
            st === 'vanometric_cell' ||
            st === 'zero_point_gen' ||
            st === 'grav_pad' ||
            st === 'phase_gate' ||
            st === 'power_switch' ||
            st === 'ship_reactor' ||
            st === 'ship_beam' ||
            st === 'ship_engine' ||
            st === 'ship_ai_core' ||
            st === 'ship_casket'
          ) {
            powerUtility++;
            if (
              st === 'ship_reactor' ||
              st === 'ship_engine' ||
              st === 'ship_ai_core' ||
              st === 'ship_casket' ||
              st === 'wood_generator' ||
              st === 'chemfuel_generator' ||
              st === 'geothermal_generator' ||
              st === 'vanometric_cell' ||
              st === 'zero_point_gen' ||
              st === 'grav_pad' ||
              st === 'phase_gate'
            ) {
              hasLight = true;
            }
          }
          if (tile.structure.quality === 'masterwork') masterworks++;
        }

        // 4-neighbor expansion
        if (cx + 1 < w) {
          const ni = cur + 1;
          const nt = state.tiles[cy][cx + 1];
          if (isWallOrDoor(nt)) {
            recordBoundaryTile(ni, nt);
          } else if (roomGrid[ni] === 0) {
            roomGrid[ni] = -2;
            queue[tail++] = ni;
          }
        }
        if (cx - 1 >= 0) {
          const ni = cur - 1;
          const nt = state.tiles[cy][cx - 1];
          if (isWallOrDoor(nt)) {
            recordBoundaryTile(ni, nt);
          } else if (roomGrid[ni] === 0) {
            roomGrid[ni] = -2;
            queue[tail++] = ni;
          }
        }
        if (cy + 1 < h) {
          const ni = cur + w;
          const nt = state.tiles[cy + 1][cx];
          if (isWallOrDoor(nt)) {
            recordBoundaryTile(ni, nt);
          } else if (roomGrid[ni] === 0) {
            roomGrid[ni] = -2;
            queue[tail++] = ni;
          }
        }
        if (cy - 1 >= 0) {
          const ni = cur - w;
          const nt = state.tiles[cy - 1][cx];
          if (isWallOrDoor(nt)) {
            recordBoundaryTile(ni, nt);
          } else if (roomGrid[ni] === 0) {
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
        else if (gameHalls > 0 || schoolDesks > 0) kind = 'entertainment';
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
        const solidWalls = Math.max(0, wallCount - doorBoundaryCount);
        let insulation = wallCount > 0 ? wallScoreSum / wallCount : 0.7;
        if (bioAlloyWallCount > 0 && solidWalls > 0 && bioAlloyWallCount >= solidWalls) {
          // Sealed Bio-Alloy Citadel envelope retains >= 0.95 thermal insulation
          insulation = Math.max(0.96, (bioAlloyWallCount * 0.98 + doorBoundaryCount * 0.85) / Math.max(1, wallCount));
        }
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
                schoolDesks * 8 +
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
          insulation: Number(insulation.toFixed(3)),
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

function hashGeyserCoord(seed: number, a: number, b: number): number {
  let h = (seed ^ Math.imul(a + 0x9e3779b9, 2654435761) ^ Math.imul(b + 0x85ebca6b, 374761393)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function isEligibleSteamGeyserTile(state: GameState, x: number, y: number): boolean {
  const w = state.width ?? 0;
  const h = state.height ?? 0;
  if (x < 2 || y < 2 || x > w - 3 || y > h - 3) return false;
  const t = state.tiles[y]?.[x];
  if (!t || t.terrain === 'water') return false;
  if (t.natural === 'rock' || t.natural === 'steel_ore') return false;
  if (t.structure && t.structure.type !== 'geothermal_generator' && !isTileWalkable(t)) {
    return false;
  }
  return true;
}

const steamGeyserCache = new WeakMap<
  GameState,
  { version: number; seed: number; w: number; h: number; geysers: ReadonlyArray<{ x: number; y: number }> }
>();

/**
 * Pure deterministic Steam Geyser locator derived solely from `state.mapSeed`
 * and walkable non-water map geometry (ZERO mapGen RNG drift, ZERO state mutation).
 * Always selects up to 3 distinct tiles in radius [9, 17] from map center.
 */
export function getSteamGeysers(state: GameState): Array<{ x: number; y: number }> {
  const w = state.width ?? 0;
  const h = state.height ?? 0;
  if (w < 6 || h < 6 || !Array.isArray(state.tiles) || state.tiles.length < h) {
    return [];
  }
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  const seed =
    typeof state.mapSeed === 'number' && Number.isFinite(state.mapSeed)
      ? Math.trunc(state.mapSeed)
      : 1337;
  const version = state.gridVersion ?? 0;
  const cached = steamGeyserCache.get(state);
  if (cached && cached.version === version && cached.seed === seed && cached.w === w && cached.h === h) {
    return cached.geysers.map((g) => ({ x: g.x, y: g.y }));
  }

  const baseAngle = (hashGeyserCoord(seed, 0, 0) / 4294967296) * Math.PI * 2;
  const sectorInner: Array<{ x: number; y: number; score: number } | null> = [null, null, null];
  const sectorFull: Array<{ x: number; y: number; score: number } | null> = [null, null, null];

  const minX = Math.max(2, cx - 17);
  const maxX = Math.min(w - 3, cx + 17);
  const minY = Math.max(2, cy - 17);
  const maxY = Math.min(h - 3, cy + 17);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const distSq = dx * dx + dy * dy;
      if (distSq < 81 || distSq > 289) continue; // exact radius [9, 17]
      if (!isEligibleSteamGeyserTile(state, x, y)) continue;

      let angle = Math.atan2(dy, dx) - baseAngle;
      if (angle < 0) angle += Math.PI * 2;
      if (angle >= Math.PI * 2) angle -= Math.PI * 2;
      const sectorFloat = (angle / (Math.PI * 2)) * 3;
      const sector = Math.min(2, Math.floor(sectorFloat));
      const inSector = sectorFloat - sector;
      const score = hashGeyserCoord(seed, x, y);

      const curFull = sectorFull[sector];
      if (!curFull || score < curFull.score || (score === curFull.score && (y < curFull.y || (y === curFull.y && x < curFull.x)))) {
        sectorFull[sector] = { x, y, score };
      }
      if (inSector >= 0.16 && inSector <= 0.84) {
        const curInner = sectorInner[sector];
        if (!curInner || score < curInner.score || (score === curInner.score && (y < curInner.y || (y === curInner.y && x < curInner.x)))) {
          sectorInner[sector] = { x, y, score };
        }
      }
    }
  }

  const picked: Array<{ x: number; y: number }> = [];
  for (let s = 0; s < 3; s++) {
    const win = sectorInner[s] ?? sectorFull[s];
    if (win) picked.push({ x: win.x, y: win.y });
  }

  // Fallback if any 120-deg sector lacked eligible land (e.g. massive lake or custom small test map)
  if (picked.length < 3) {
    const extras: Array<{ x: number; y: number; score: number }> = [];
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const distSq = dx * dx + dy * dy;
        if (distSq < 81 || distSq > 289) continue;
        if (!isEligibleSteamGeyserTile(state, x, y)) continue;
        if (picked.some((p) => p.x === x && p.y === y)) continue;
        extras.push({ x, y, score: hashGeyserCoord(seed ^ 0x517cc1b7, x, y) });
      }
    }
    extras.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
    for (let i = 0; i < extras.length && picked.length < 3; i++) {
      const c = extras[i];
      if (picked.every((p) => Math.hypot(p.x - c.x, p.y - c.y) >= 5)) {
        picked.push({ x: c.x, y: c.y });
      }
    }
    for (let i = 0; i < extras.length && picked.length < 3; i++) {
      const c = extras[i];
      if (!picked.some((p) => p.x === c.x && p.y === c.y)) {
        picked.push({ x: c.x, y: c.y });
      }
    }
  }

  steamGeyserCache.set(state, {
    version,
    seed,
    w,
    h,
    geysers: picked.map((g) => ({ x: g.x, y: g.y })),
  });
  return picked;
}

/** Pure read-only check whether tile (tx, ty) is one of the map's deterministic Steam Geysers. */
export function isSteamGeyserTile(state: GameState, tx: number, ty: number): boolean {
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return false;
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  const geysers = getSteamGeysers(state);
  for (let i = 0; i < geysers.length; i++) {
    if (geysers[i].x === ix && geysers[i].y === iy) return true;
  }
  return false;
}

/**
 * Pure read-only riverbank proximity check: returns true if at least one `'water'`
 * tile exists within Chebyshev distance `<= maxDist` (default 2) of `(tx, ty)`.
 */
export function isNearWaterTile(state: GameState, tx: number, ty: number, maxDist = 2): boolean {
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return false;
  const ix = Math.floor(tx);
  const iy = Math.floor(ty);
  const w = state.width ?? 0;
  const h = state.height ?? 0;
  if (ix < 0 || iy < 0 || ix >= w || iy >= h || !Array.isArray(state.tiles)) return false;
  const radius = Math.max(1, Math.floor(maxDist));
  for (let dy = -radius; dy <= radius; dy++) {
    const ny = iy + dy;
    if (ny < 0 || ny >= h) continue;
    const row = state.tiles[ny];
    if (!row) continue;
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = ix + dx;
      if (nx < 0 || nx >= w) continue;
      if (row[nx]?.terrain === 'water') return true;
    }
  }
  return false;
}


