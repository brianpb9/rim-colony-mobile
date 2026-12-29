import { campAnchor, getColonyIndex, isTileEnclosed, markGridDirty } from '../colonyIndex';
import { ROOM_PREFABS, STRUCTURES, WEAPONS } from '../constants';
import {
  applyToolAtTile,
  getAmbientTemperature,
  getColonyPower,
  getColonyPowerBreakdown,
  getModularShipChecklist,
  getSteamGeysers,
  getWindTurbineOutput,
  isSteamGeyserTile,
  prefabCost,
  startShipLaunch,
} from '../engine';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { canColonyReach, findNearestWalkable, isTileWalkable } from '../pathfinding';
import { isWorkTileBlacklisted } from '../systems/civilizationMissionDirector';
import type { GameState, Pawn, StructureType, Tile } from '../types';
import type { Goal, Point } from './planTypes';
import {
  EXPANSION_SHAPES,
  accessibleDorm,
  accessibleExpansionRoom,
  cabinSurvey,
  expansionRoomCost,
  expansionShape,
  findExpansionPlot,
  findSites,
  safeTrees,
  validSite,
  withinArea,
  type ExpansionRoomKind,
} from './projectSites';
import { getCivDirectives } from './adviser';
import { emitLiving, handsFreeActive } from './living';
import { reportedSide } from './readiness';
import { analyzeAllRooms, getColonyCouples, getRoomTemperature, type RoomDynamicsReport } from './roomDynamics';
import { ensureHallRoofSupport } from './structuralSupport';
import {
  GRAND_BLUEPRINTS,
  UPGRADE_COSTS,
  computeWallUpgradeBatch,
  createInitialArchitecturalEvolutionState,
  determineArchitectureTier,
  planNextCivilizationExpansion,
  type ArchitecturalEvolutionState,
  type ArchitectureTier,
  type CivilizationSnapshot,
  type GrandBlueprintCell,
  type GrandBlueprintId,
  type UpgradeableTile,
} from '../systems/architecturalEvolution';
import {
  assignMasterArchitect,
  computeColonyCivicPride,
  createArchitectCleanerNightlifeState,
  planColonyRoadNetwork,
  type ArchitectCleanerNightlifeState,
} from '../systems/architectCleanerNightlife';
import {
  evaluateUnburiedFallenMood,
  planAutonomousBurial,
  planAutonomousPrisonAndCaptives,
  type UnburiedBodyRecord,
} from '../systems/governmentCivilWar';
import {
  planMayorAndCivicLandmarks,
  type CivicBlueprintCell,
  type CivicLandmarkId,
  type EngagedCoupleSnapshot,
} from '../systems/mayorPetsAndCivDrive';
import {
  computeCityMasterplan,
  findMasterplanAvenuePavingTiles,
  isMasterplanAvenueTile,
  isPrimaryAvenueTile,
  isTileInMasterplanDistrict,
  overlapsMasterplanAvenue,
  scoreMasterplanPlot,
  type MasterplanDistrictId,
} from '../systems/cityMasterplan';

// The receipt survives a reload or a changed layout. A player's cancellation
// cannot be mistaken for permission to buy another house.
export interface Neighborhood extends Point {
  walk: Point[];
  paid: number;
  decision: string;
  completed?: number;
}
type Cell = Point & {structure:StructureType};
const annex = ROOM_PREFABS.find(p=>p.id==='lantern_annex')!;
const tag = 'lantern-annex';
type Review = {next:number; demand:number; note:string; trees?:Point[]};
const survey = new WeakMap<GameState,Review>();

function permitted(s:GameState) {
  const policy=s.autonomy?.policy;
  return !!policy && !s.autonomy?.withdrawn?.dorm && !s.gameOver && !s.victory &&
    (policy.overrides.dorm ?? (handsFreeActive(s) && s.autopilot?.enabled ? 'delegate':policy.mode))==='delegate';
}
function goalDelegated(s: GameState, goal: Goal): boolean {
  const policy = s.autonomy?.policy;
  if (!policy || !handsFreeActive(s) || s.gameOver || s.victory || s.autonomy?.withdrawn?.[goal]) return false;
  return (policy.overrides[goal] ?? 'delegate') === 'delegate';
}
function unsafe(s:GameState) {
  const temp=getAmbientTemperature(s);
  return !!s.defense || !!s.pendingEvent || !!s.pendingRaidNegotiation || !!getColonyIndex(s).fireTiles.length ||
    temp<=4 || temp>=40 || s.pawns.some(p=>!p.dead && isAtCamp(p) && (p.faction==='colony'
      ? p.downed || p.hp<35 || p.bleeding>.05 || p.food<22
      : (p.faction==='animal'||p.faction==='raider') && !p.downed && !p.fleeing));
}
function unsafeForCivilization(s: GameState): boolean {
  const idx = getColonyIndex(s);
  const temp = getAmbientTemperature(s);
  const hasIndoorHeat = idx.heatTiles.length > 0 || (idx.structureCounts.heater ?? 0) > 0;
  const extremeTemp =
    s.day >= 10 && s.biome === 'tundra'
      ? idx.shelteredBeds < 1 || !hasIndoorHeat
      : s.day >= 10 && s.biome === 'desert'
        ? idx.shelteredBeds < 1 && temp >= 44
        : s.biome === 'tundra'
          ? s.weather.type === 'cold_snap' || temp <= -18 || !idx.heatTiles.length
          : s.biome === 'desert'
            ? temp >= 44
            : temp <= 4 || temp >= 40;
  return (
    !!s.defense ||
    !!s.pendingEvent ||
    !!s.pendingRaidNegotiation ||
    !!idx.fireTiles.length ||
    extremeTemp ||
    s.pawns.some(
      (p) =>
        !p.dead &&
        isAtCamp(p) &&
        (p.faction === 'colony'
          ? p.downed || p.hp < 35 || p.bleeding > 0.05 || p.food < 22
          : (p.faction === 'animal' || p.faction === 'raider') && !p.downed && !p.fleeing)
    )
  );
}
export function neighborhoodOnHold(s:GameState) {
  return !permitted(s) || unsafe(s);
}
export function pauseNeighborhood(s:GameState) {
  survey.delete(s);
  clearStuckBlueprintTracker(s);
  pauseExpansionWaves(s);
  pauseCivilizationBuilds(s);
  if (!s.neighborhood && !s.lanternLane) return;
  for(const p of s.pawns) {
    const {type,targetX:x,targetY:y}=p.job;
    if(type!=='build'||x==null||y==null)continue;
    const id=s.tiles[y]?.[x]?.blueprint?.projectId;
    if(id===tag&&!permitted(s)||id===laneTag&&laneOnHold(s)) {
      p.job={type:'idle',label:'Idle'};
      p.path=[];
      p.idleWaitUntil=0;
    }
  }
}

const paved=(t:Tile)=>t.terrain==='wood_floor'||t.terrain==='stone_floor';
function free(t:Tile|undefined, trees=false):boolean {
  return !!t && !t.structure && !t.blueprint && !t.zonePolicy && !t.cropPlan && !t.fire &&
    (t.natural==='none'||trees&&t.natural==='tree') && t.zone==='none' && t.designation==='none' &&
    t.terrain!=='water';
}
const offsets=[[1,0],[-1,0],[0,1],[0,-1]];

// ============================================================================
// Wave 47 Track 1 — P0 Stuck / Unreachable Blueprint Sweeper & Cardinal Path Guard
// ============================================================================

export const STUCK_BLUEPRINT_SWEEP_MIN_DAY = 8;
export const STUCK_BLUEPRINT_TIMEOUT_SEC = 75;
export const BLUEPRINT_AVOID_TTL_SEC = 300;

interface BlueprintWatchEntry {
  structure: StructureType;
  progress: number;
  lastChangedAt: number;
}

export interface SweptBlueprintRecord {
  x: number;
  y: number;
  structure: StructureType;
  reason: 'unreachable_pocket' | 'stalled_timeout';
  refunded: Partial<Record<string, number>>;
}

export interface StuckBlueprintSweepResult {
  swept: number;
  cancelled: SweptBlueprintRecord[];
}

const blueprintProgressWatch = new WeakMap<GameState, Map<string, BlueprintWatchEntry>>();
const blueprintAvoidUntil = new WeakMap<GameState, Map<string, number>>();
let sweeperChronicleSeq = 0;

/** Clears per-state stuck-blueprint tracking and avoid-set WeakMaps (called on pause/reset). */
export function clearStuckBlueprintTracker(s: GameState): void {
  blueprintProgressWatch.delete(s);
  blueprintAvoidUntil.delete(s);
}

/** True when (x, y) is temporarily avoided after an unreachable or stalled blueprint was swept there. */
export function isBlueprintTileAvoided(s: GameState, x: number, y: number): boolean {
  const map = blueprintAvoidUntil.get(s);
  if (!map) return false;
  const key = `${x},${y}`;
  const until = map.get(key);
  if (until === undefined) return false;
  if (s.gameTime >= until) {
    map.delete(key);
    return false;
  }
  return true;
}

function resolveWalkableCampOrigin(s: GameState, fromPoint?: Point): Point | null {
  const idx = getColonyIndex(s);
  const raw = fromPoint ?? campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const rx = Math.max(0, Math.min(s.width - 1, Math.floor(raw.x)));
  const ry = Math.max(0, Math.min(s.height - 1, Math.floor(raw.y)));
  const tile = s.tiles[ry]?.[rx];
  if (tile && tile.terrain !== 'water' && isTileWalkable(tile, 'colony')) {
    return { x: rx, y: ry };
  }
  for (const [dx, dy] of offsets) {
    const nt = s.tiles[ry + dy]?.[rx + dx];
    if (nt && nt.terrain !== 'water' && isTileWalkable(nt, 'colony')) {
      return { x: nt.x, y: nt.y };
    }
  }
  const awake = s.pawns.find((p) => {
    if (p.faction !== 'colony' || p.dead || !isAtCamp(p)) return false;
    const pt = s.tiles[Math.floor(p.y)]?.[Math.floor(p.x)];
    return Boolean(pt && pt.terrain !== 'water' && isTileWalkable(pt, 'colony'));
  });
  if (awake) {
    return { x: Math.floor(awake.x), y: Math.floor(awake.y) };
  }
  const near = findNearestWalkable(s, rx, ry, 'colony');
  const nx = Math.max(0, Math.min(s.width - 1, Math.floor(near.x)));
  const ny = Math.max(0, Math.min(s.height - 1, Math.floor(near.y)));
  const nt = s.tiles[ny]?.[nx];
  if (nt && nt.terrain !== 'water' && isTileWalkable(nt, 'colony')) {
    return { x: nx, y: ny };
  }
  return null;
}

/**
 * Verifies tile (x, y) has at least `minOpen` walkable, non-water cardinal neighbor(s)
 * in the exact same 4-connected colony walkable region as camp center (or `fromPoint`).
 * Eliminates sealed pockets trapped between walls, workbenches, rocks, or disconnected corners.
 */
export function hasReachableWalkableCardinalNeighbor(
  s: GameState,
  x: number,
  y: number,
  fromPoint?: Point,
  options?: { minOpen?: number; rejectSolidBlueprintNeighbors?: boolean }
): boolean {
  const minOpen = options?.minOpen ?? 1;
  const rejectSolidBp = Boolean(options?.rejectSolidBlueprintNeighbors);
  const origin = resolveWalkableCampOrigin(s, fromPoint);
  let open = 0;
  for (const [dx, dy] of offsets) {
    const nx = x + dx;
    const ny = y + dy;
    const nt = s.tiles[ny]?.[nx];
    if (!nt) continue;
    if (nt.terrain === 'water') continue;
    if (nt.natural === 'rock' || nt.natural === 'steel_ore') continue;
    if ((nt.fire ?? 0) > 0) continue;
    if (!isTileWalkable(nt, 'colony')) continue;
    if (rejectSolidBp && nt.blueprint && !STRUCTURES[nt.blueprint.structure]?.walkable) continue;
    if (origin && !canColonyReach(s, origin.x, origin.y, nx, ny, false)) continue;
    open++;
    if (open >= minOpen) return true;
  }
  return false;
}

function recordSweeperChronicle(
  s: GameState,
  title: string,
  detail: string,
  x: number,
  y: number,
  actorId?: string
): void {
  const id = `w47-sweep-${++sweeperChronicleSeq}-${Math.floor(s.gameTime)}`;
  if (!s.eventHistory) s.eventHistory = [];
  s.eventHistory.unshift({
    id,
    day: s.day,
    hour: s.hour,
    severity: 'warn',
    title,
    detail,
    actorIds: actorId ? [actorId] : [],
    focusX: x,
    focusY: y,
  });
  if (s.eventHistory.length > 60) s.eventHistory.length = 60;

  if (!s.eventLog) s.eventLog = [];
  const hh = String(Math.floor(s.hour) % 24).padStart(2, '0');
  const mm = String(Math.floor((s.hour % 1) * 60)).padStart(2, '0');
  s.eventLog.unshift(`D${s.day} ${hh}:${mm} — ${title}: ${detail}`);
  if (s.eventLog.length > 24) s.eventLog.length = 24;

  if (actorId) {
    emitLiving(s, {
      kind: 'decision',
      actor: actorId,
      plan: id,
      action: 'cancel',
      choice: title,
      text: detail,
      why: 'Prevent stuck or sealed construction blueprints from blocking colony planners.',
      x,
      y,
    });
  }
}

/**
 * P0 Stuck / Unreachable Blueprint Sweeper (Day >= 8 hands-free / autopilot):
 * Tracks every active blueprint's (x, y, structure) progress & last-change timestamp in a WeakMap.
 * Cancels any blueprint with exact material refund (zero freebies) and adds (x, y) to a 300s
 * avoid-set whenever:
 *  - It has NO walkable path-reachable cardinal neighbor from camp center (sealed pocket!), OR
 *  - Its progress has stayed unchanged (including 0) for >= 75 sim seconds while >= 1 awake
 *    non-drafted builder exists during calm conditions.
 */
export function sweepStuckUnreachableBlueprints(s: GameState): StuckBlueprintSweepResult {
  if (
    s.day < STUCK_BLUEPRINT_SWEEP_MIN_DAY ||
    s.gameOver ||
    s.victory ||
    !s.autonomy ||
    !handsFreeActive(s) ||
    s.care?.active?.kind === 'trader'
  ) {
    return { swept: 0, cancelled: [] };
  }

  const idx = getColonyIndex(s);
  let watchMap = blueprintProgressWatch.get(s);
  if (!watchMap) {
    watchMap = new Map<string, BlueprintWatchEntry>();
    blueprintProgressWatch.set(s, watchMap);
  }
  let avoidMap = blueprintAvoidUntil.get(s);
  if (!avoidMap) {
    avoidMap = new Map<string, number>();
    blueprintAvoidUntil.set(s, avoidMap);
  }

  // Prune expired avoid entries
  for (const [k, until] of avoidMap.entries()) {
    if (s.gameTime >= until) avoidMap.delete(k);
  }

  const liveKeys = new Set<string>();
  for (const t of idx.blueprints) {
    liveKeys.add(`${t.x},${t.y}`);
  }
  for (const k of Array.from(watchMap.keys())) {
    if (!liveKeys.has(k)) watchMap.delete(k);
  }

  if (idx.blueprints.length === 0) {
    return { swept: 0, cancelled: [] };
  }

  const awakeBuilders = s.pawns.filter(
    (p) =>
      p.faction === 'colony' &&
      !p.dead &&
      !p.downed &&
      !p.drafted &&
      isAtCamp(p) &&
      p.roles.builder &&
      p.priorities?.builder !== 0 &&
      p.mentalBreakUntil <= s.gameTime &&
      p.job.type !== 'sleep' &&
      p.job.type !== 'tend' &&
      p.job.type !== 'rescue'
  );
  const calmForTimeout =
    !s.defense &&
    !s.pendingEvent &&
    !s.pendingRaidNegotiation &&
    !idx.fireTiles.length &&
    !s.pawns.some(
      (p) => !p.dead && !p.downed && !p.fleeing && isAtCamp(p) && (p.faction === 'raider' || p.faction === 'animal')
    );

  const cancelled: SweptBlueprintRecord[] = [];
  const brokenCivProjectIds = new Set<string>();
  const brokenWaveIds = new Set<string>();
  const bpSnapshot = idx.blueprints.slice();

  for (const tile of bpSnapshot) {
    const bp = tile.blueprint;
    if (!bp) continue;
    const key = `${tile.x},${tile.y}`;
    const prog = Number.isFinite(bp.progress) ? bp.progress : 0;
    let rec = watchMap.get(key);
    if (!rec || rec.structure !== bp.structure || prog > rec.progress + 1e-4) {
      rec = { structure: bp.structure, progress: prog, lastChangedAt: s.gameTime };
      watchMap.set(key, rec);
    }

    const unreachable =
      tile.terrain === 'water' ||
      tile.natural === 'rock' ||
      tile.natural === 'steel_ore' ||
      !hasReachableWalkableCardinalNeighbor(s, tile.x, tile.y);
    const stalledSec = s.gameTime - rec.lastChangedAt;
    const stalledTimeout =
      calmForTimeout && awakeBuilders.length >= 1 && stalledSec >= STUCK_BLUEPRINT_TIMEOUT_SEC;

    if (!unreachable && !stalledTimeout) continue;

    const structType = bp.structure;
    const projectId = bp.projectId;
    const structDef = STRUCTURES[structType];
    const refunded: Partial<Record<string, number>> = { ...(structDef?.cost ?? {}) };
    const cancelledOk = applyToolAtTile(s, tile.x, tile.y, { category: 'orders', action: 'cancel' }, true);
    if (!cancelledOk) continue;

    watchMap.delete(key);
    avoidMap.set(key, s.gameTime + BLUEPRINT_AVOID_TTL_SEC);

    for (const p of s.pawns) {
      if (p.job.type === 'build' && p.job.targetX === tile.x && p.job.targetY === tile.y) {
        p.job = { type: 'idle', label: 'Idle' };
        p.path = [];
        p.idleWaitUntil = 0;
      }
    }

    if (projectId) {
      const cLedger = civLedgers.get(s);
      if (cLedger?.active?.id === projectId) {
        brokenCivProjectIds.add(projectId);
      }
      if (projectId.startsWith('wave-')) {
        brokenWaveIds.add(projectId);
      }
      if (
        projectId === tag &&
        s.neighborhood &&
        s.neighborhood.completed == null
      ) {
        s.neighborhood = undefined;
      }
      if (
        projectId === 'workroom-sewing' &&
        s.autoIndustry?.site?.x === tile.x &&
        s.autoIndustry?.site?.y === tile.y
      ) {
        delete s.autoIndustry.site;
      }
      if (projectId === 'milestone-irrigator' && s.milestones?.irrigator && !s.milestones.irrigator.done) {
        delete s.milestones.irrigator;
      }
      if (projectId === 'milestone-ship_reactor' && s.milestones?.ship_reactor && !s.milestones.ship_reactor.done) {
        delete s.milestones.ship_reactor;
      }
    }

    const displayName = structDef?.name ?? 'Structure';
    const reason: SweptBlueprintRecord['reason'] = unreachable ? 'unreachable_pocket' : 'stalled_timeout';
    const title = unreachable ? 'Cleared Blocked Blueprint' : 'Cleared Stalled Blueprint';
    const detail = unreachable
      ? `Cancelled unreachable ${displayName} blueprint at (${tile.x}, ${tile.y}) with no open path and refunded full materials.`
      : `Cancelled stalled ${displayName} blueprint at (${tile.x}, ${tile.y}) after ${Math.floor(stalledSec)}s without progress and refunded full materials.`;
    recordSweeperChronicle(s, title, detail, tile.x, tile.y, awakeBuilders[0]?.id);
    cancelled.push({ x: tile.x, y: tile.y, structure: structType, reason, refunded });
  }

  // Cleanly release any parent civ-* or wave-* order whose blueprint tile was just swept (without permanent veto)
  if (brokenCivProjectIds.size > 0) {
    const cLedger = civLedgers.get(s);
    if (cLedger?.active && brokenCivProjectIds.has(cLedger.active.id)) {
      const stillPending = cLedger.active.orders.some((cell) => {
        const t = s.tiles[cell.y]?.[cell.x];
        return t?.blueprint?.projectId === cLedger.active!.id;
      });
      if (!stillPending) {
        cLedger.active = null;
      } else {
        // Refund remaining unstarted blueprints of the broken multi-tile order so it never deadlocks
        for (const cell of cLedger.active.orders) {
          const t = s.tiles[cell.y]?.[cell.x];
          if (t?.blueprint?.projectId === cLedger.active.id && (t.blueprint.progress ?? 0) <= 0) {
            applyToolAtTile(s, cell.x, cell.y, { category: 'orders', action: 'cancel' }, true);
            watchMap.delete(`${cell.x},${cell.y}`);
          }
        }
        cLedger.active = null;
      }
    }
  }
  if (brokenWaveIds.size > 0) {
    const eLedger = expansionLedgers.get(s);
    if (eLedger) {
      for (const w of eLedger.waves) {
        if (brokenWaveIds.has(w.id) && w.status === 'building') {
          for (const cell of w.orders) {
            const t = s.tiles[cell.y]?.[cell.x];
            if (t?.blueprint?.projectId === w.id && (t.blueprint.progress ?? 0) <= 0) {
              applyToolAtTile(s, cell.x, cell.y, { category: 'orders', action: 'cancel' }, true);
              watchMap.delete(`${cell.x},${cell.y}`);
            }
          }
          w.status = 'cancelled';
        }
      }
    }
  }

  return { swept: cancelled.length, cancelled };
}
// A short, continuous boardwalk, starting immediately outside each door.
// Reserve good soil, stockpiles, explicit clearings and the room itself.
function connect(s:GameState, from:Tile, plot:Point, radius:number) {
  const start=s.tiles[from.y+1]?.[from.x];
  const end=s.tiles[plot.y+4]?.[plot.x+1];
  const pass=(t:Tile|undefined)=>!!t && (free(t)||t===start&&t.structure?.type==='campfire');
  if(!start||!pass(start)||!free(end)||!withinArea(s,start,radius))return;
  const queue=[[start]], seen=new Set([start]);
  for(const path of queue) {
    const t=path[path.length-1];
    if(t===end)return path.filter(t=>free(t)).map(({x,y})=>({x,y}));
    if(path.length>=16)continue;
    for(const [dx,dy] of offsets) {
      const x=t.x+dx,y=t.y+dy;
      if(x>=plot.x&&x<plot.x+4&&y>=plot.y&&y<plot.y+4)continue;
      const next=s.tiles[y]?.[x];
      if(pass(next)&&!seen.has(next)&&withinArea(s,next,radius)) {
        seen.add(next);
        queue.push([...path,next]);
      }
    }
  }
}

function cells(site:Point,walk:Point[]):Cell[] {
  return [...annex.cells.map(({dx,dy,structure})=>({x:site.x+dx,y:site.y+dy,structure})),
    ...walk.map(({x,y})=>({x,y,structure:'wood_floor' as const}))];
}
function findPlot(s:GameState,door:Tile,radius:number) {
  // Prefer a common frontage and at least a one-tile alley. When the farm
  // occupies that side, compare offsets behind the dorm or across the lane.
  const plots:{x:number;y:number;score:number}[]=[];
  for(let dy=-10;dy<=10;dy++)for(let dx=-10;dx<=10;dx++) {
    const x=door.x-1+dx,y=door.y-3+dy;
    if(x<1||y<1||x+4>=s.width||y+4>=s.height)continue;
    const score=Math.abs(dx)+Math.abs(dy)+(dy===0?0:dx===0?2:5);
    plots.push({x,y,score});
  }
  plots.sort((a,b)=>a.score-b.score);
  const fits=cabinSurvey(s,radius);
  let future;
  for(const plot of plots) {
    const {x,y}=plot;
    const inside=(pt:Point)=>pt.x>=x&&pt.x<x+4&&pt.y>=y&&pt.y<y+4;
    if(!annex.cells.every(c=>{
      const t=s.tiles[y+c.dy][x+c.dx];
      return free(t,true)&&t.terrain!=='rich_soil'&&!paved(t)&&offsets.every(([dx,dy])=>{
        const other=s.tiles[t.y+dy][t.x+dx];
        return !other.structure || !['wood_wall','stone_wall','door'].includes(other.structure.type);
      });
    })||s.pawns.some(p=>isAtCamp(p)&&inside(p)))continue;
    if(!fits(plot))continue;
    const walk=connect(s,door,plot,radius);
    if(!walk||walk.some(t=>s.groundItems.some(a=>Math.floor(a.x)===t.x&&Math.floor(a.y)===t.y)))continue;
    const trees=annex.cells.map(c=>s.tiles[y+c.dy][x+c.dx]).filter(t=>t.natural==='tree');
    if(!trees.length)return {x,y,walk,trees};
    if(trees.length<=2 && (!future || trees.length<future.trees.length))future={x,y,walk,trees};
  }
  return future;
}
function progress(s:GameState,n:Neighborhood) {
  if(!Array.isArray(n.walk)||n.walk.length>16||!Number.isInteger(n.x)||!Number.isInteger(n.y)||
     n.walk.some(p=>!p||!Number.isInteger(p.x)||!Number.isInteger(p.y)))return;
  const orders=cells(n,n.walk);
  let done=0,pending=0;
  for(const {x,y,structure} of orders) {
    const t=s.tiles[y]?.[x];
    if(!t)continue;
    if(structure==='wood_floor'?paved(t):t.structure?.type===structure)done++;
    else if(t.blueprint?.projectId===tag&&t.blueprint.structure===structure)pending++;
  }
  return {done,pending,total:orders.length,ready:done===orders.length&&accessibleDorm(s,n,'cabin')&&
    isTileEnclosed(s,n.x+1,n.y+1)};
}
export function neighborhoodStatus(s:GameState):string {
  if(s.lanternLane)return laneStatus(s,s.lanternLane);
  const n=s.neighborhood;
  if(!n) return !permitted(s)?'Lantern Annex · Delegate housing or place a room yourself.':
    survey.get(s)?.note ?? 'Lantern Annex · Shelter and food come first.';
  const q=progress(s,n);
  if(!q||q.done+q.pending<q.total)return 'Lantern Annex · Layout changed. No automatic replacement.';
  if(q.ready)return 'Lantern Annex · Sheltered bed, torch and '+n.walk.length+'-tile path.';
  return 'Lantern Annex · '+q.done+'/'+q.total+' built · '+(neighborhoodOnHold(s)?'On hold':q.pending?'Building':'Check the doorway');
}
export function neighborhoodDemand(s:GameState) {
  const q=survey.get(s);
  return q && !s.neighborhood && q.next>=s.gameTime && permitted(s) && !unsafe(s) ? q.demand : 0;
}
// Reorder only the already eligible trees on an ordinary restock. No extra
// designations, no expansion of the work area or override of cancelled trees.
export function preferPlotTimber(s:GameState,trees:Point[]) {
  const plot=survey.get(s)?.trees;
  if(!plot?.length || !neighborhoodDemand(s))return trees;
  const rank=(t:Point)=>Number(plot.some(p=>p.x===t.x&&p.y===t.y));
  return trees.sort((a,b)=>rank(b)-rank(a));
}
export function stepNeighborhood(s:GameState) {
  // P0 Deadlock Killer (Day >= 8): sweep unreachable or stalled blueprints before any planner runs.
  if (s.day >= STUCK_BLUEPRINT_SWEEP_MIN_DAY && s.autonomy && handsFreeActive(s)) {
    sweepStuckUnreachableBlueprints(s);
  }
  // Emergency wall-breach repair runs first before any expansion or annex checks.
  const preIdx = getColonyIndex(s);
  if (s.autonomy && handsFreeActive(s) && preIdx.totalBeds - preIdx.shelteredBeds > 0) {
    if (stepCivilizationArchitect(s)) return;
  }
  if(s.autonomy && (s.lanternLane || s.day>=3&&s.pawns.length>=5))stepLane(s);
  const waveBlocksCiv = (wave: SettlementWave | null) =>
    !!wave &&
    (wave.status === 'building' ||
      (wave.status === 'clearing' &&
        wave.clearingTrees.some((pt) => s.tiles[pt.y]?.[pt.x]?.natural === 'tree')));
  if(s.lanternLane) {
    if(s.lanternLane.completed!=null && (!s.lanternLane.hall || s.lanternLane.hall.completed!=null)) {
      if (waveBlocksCiv(stepSettlementExpansion(s))) return;
      if (s.autonomy && handsFreeActive(s)) stepCivilizationArchitect(s);
    }
    return;
  }
  if(!s.autonomy)return;
  if(s.neighborhood?.completed!=null) {
    if (waveBlocksCiv(stepSettlementExpansion(s))) return;
    if (handsFreeActive(s)) stepCivilizationArchitect(s);
    return;
  }
  if(s.day>=3 && !s.neighborhood && (getColonyIndex(s).structureCounts.research_bench??0)>0 &&
     (s.research.unlocked.medicine_craft || s.day>=5 || s.pawns.filter(p=>p.faction==='colony'&&!p.dead).length>=5)) {
    if(waveBlocksCiv(stepSettlementExpansion(s))) return;
  }
  if(handsFreeActive(s) && stepCivilizationArchitect(s)) return;
  if((survey.get(s)?.next??0)>s.gameTime)return;
  if(!permitted(s))return;
  const review:Review={next:s.gameTime+(s.neighborhood?1:4),demand:0,note:'Lantern Annex · Shelter and food come first.'};
  survey.set(s,review);
  const n=s.neighborhood;
  if(n) {
    if(progress(s,n)?.ready) {
      n.completed=s.gameTime;
      const bed=s.tiles[n.y+1][n.x+1].structure;
      const actor=bed?.history?.builtById;
      if(actor)emitLiving(s,{kind:'effect',actor,plan:tag,decision:n.decision,action:'build',
        text:'The Lantern Annex is ready. A plank walk connects both homes.',
        before:'Paid blueprints',after:'One sheltered bed and a lit entrance',x:n.x+1,y:n.y+1});
    }
    return;
  }
  if(s.day<2 || unsafe(s))return;
  const {projects,policy}=s.autonomy, i=getColonyIndex(s);
  const residents=s.pawns.filter(p=>p.faction==='colony'&&!p.dead);
  if(residents.length<3 || i.shelteredBeds!==residents.length ||
     i.blueprints.length || !i.structureCounts.table || s.resources.meal<residents.length*2 ||
     projects.some(p=>p.goal==='dorm'&&!['operational','used'].includes(p.status) ||
       p.goal!=='wood'&&(p.status==='gathering'||p.status==='building'||p.status==='proposed'||p.pledge?.repair)))return;
  const worker=residents.find(p=>availableForAssignment(s,p)&&!p.drafted&&p.roles.builder&&p.priorities?.builder!==0);
  const door=i.structureTiles.door?.find(t=>s.tiles[t.y-2]?.[t.x]?.structure?.type==='bed' &&
    isTileEnclosed(s,t.x,t.y-2));
  if(!door||!worker)return;
  if(i.structureTiles.door?.some(t=>s.tiles[t.y-2]?.[t.x]?.structure?.type==='bed'&&
    s.tiles[t.y-2]?.[t.x+1]?.structure?.type==='torch'&&s.tiles[t.y-1]?.[t.x]?.terrain==='wood_floor'&&
    s.tiles[t.y-1]?.[t.x+1]?.terrain==='wood_floor')){
    review.note='Lantern Annex · A furnished room is already in use.';
    return;
  }
  const site=findPlot(s,door,policy.radius);
  if(!site){review.note='Lantern Annex · Leave a clear 4×4 plot and a path from the dorm.';return}
  const orders=cells(site,site.walk.filter(t=>!paved(s.tiles[t.y][t.x])));
  const cost=(prefabCost(annex).wood??0)+(orders.length-annex.cells.length)*(STRUCTURES.wood_floor.cost.wood??0);
  const reserve=Math.max(policy.reserve,30);
  review.demand=cost+reserve;
  review.trees=site.trees;
  review.note='Lantern Annex · '+Math.floor(s.resources.wood)+'/'+review.demand+' wood including reserve.';
  if(site.trees.length) {
    review.note='Lantern Annex · Waiting for '+(site.trees.length===1?'one tree':site.trees.length+' trees')+' to be cleared.';
    return;
  }
  if(s.resources.wood<review.demand || projects.some(p=>p.status==='gathering'))return;
  // All inputs are validated above in this tick. Roll back only our own
  // unstarted orders if a new construction rule rejects any individual tile.
  const placed:Cell[]=[];
  for(const order of orders) {
    const {x,y,structure}=order;
    if(!applyToolAtTile(s,x,y,{category:'build',structure},true)) {
      for(const pt of placed)applyToolAtTile(s,pt.x,pt.y,{category:'orders',action:'cancel'},true);
      return;
    }
    s.tiles[y][x].blueprint!.projectId=tag;
    placed.push(order);
  }
  const decision=emitLiving(s,{kind:'decision',actor:worker.id,plan:tag,action:'build',
    text:'We set aside '+cost+' wood for a spare bedroom and a plank walk.',
    choice:'Lantern Annex',alternative:'Keep sharing the dorm',why:'Every sheltered bed is taken.',
    next:'Build the room and connect both doors.',x:site.x+1,y:site.y+1});
  s.neighborhood={x:site.x,y:site.y,walk:site.walk,paid:cost,decision};
}

// Two finite improvements for established settlements, including those founded
// before Lantern Annex. No extra logging quota, clearing or replacement orders.
const laneTag='lantern-lane';
type PaidAddition={orders:Cell[];decision:string;paid:number;completed?:number};
export type LanternLane=PaidAddition&{hall?:PaidAddition};
const laneChecks=new WeakMap<GameState,number>();
const asCell=(t:Point,structure:StructureType):Cell=>({x:t.x,y:t.y,structure});
const laneGrant=(s:GameState)=>handsFreeActive(s)&&!!s.autopilot?.enabled&&permitted(s);
export function laneOnHold(s:GameState){
  return !laneGrant(s)||unsafe(s);
}
function laneProgress(s:GameState,q:PaidAddition){
  if(!Array.isArray(q.orders)||!q.orders.length||q.orders.length>32)return;
  let done=0;
  for(const cell of q.orders){
    if(!cell||!Number.isInteger(cell.x)||!Number.isInteger(cell.y))return;
    const t=s.tiles[cell.y]?.[cell.x];
    if(!t)return;
    if(cell.structure==='wood_floor'?paved(t):t.structure?.type===cell.structure)done++;
    else if(t.blueprint?.projectId!==laneTag||t.blueprint.structure!==cell.structure)return;
  }
  return {done,total:q.orders.length};
}
function laneStatus(s:GameState,lane:LanternLane){
  const q=lane.hall??lane,p=laneProgress(s,q);
  const name=lane.hall?'Games hall':'Lantern Lane';
  if(!p)return name+' · Layout changed. No automatic replacement.';
  if(p.done===p.total)return lane.hall?'Lantern Lane · Games hall open beside the lit path.':
    'Lantern Lane · Homes connected by a lighted walk.';
  return name+' · '+p.done+'/'+p.total+' built · '+(laneOnHold(s)?'On hold':'Building');
}
function laneRoute(s:GameState,doors:Tile[],radius:number){
  const clear=(t?:Tile):t is Tile=>!!t&&free(t)&&t.terrain!=='rich_soil'&&!isTileEnclosed(s,t.x,t.y)&&
    withinArea(s,t,radius)&&!s.groundItems.some(g=>Math.floor(g.x)===t.x&&Math.floor(g.y)===t.y);
  // Leave an existing shade tree intact at a threshold. The original tile
  // stays walkable, so the boardwalk can meet it from the side.
  const starts=doors.map(d=>s.tiles[d.y+1]?.[d.x]).filter(t=>t&&(
    t.natural==='tree'&&free(t,true)&&withinArea(s,t,radius)&&!isTileEnclosed(s,t.x,t.y)&&t.terrain!=='rich_soil'||clear(t)));
  if(starts.length<2)return;
  const walkways:Tile[][]=[];
  for(let i=0;i<starts.length-1;i++){
    const start=starts[i],queue=[[start]],seen=new Set([start]);
    for(const path of queue){
      const last=path[path.length-1];
      if(starts.slice(i+1).includes(last))walkways.push(path);
      if(path.length>=20)continue;
      const previous=path[path.length-2];
      // Continue straight when equally short routes exist.
      const steps=previous?[[last.x-previous.x,last.y-previous.y],...offsets]:offsets;
      const neighbors=steps.map(([dx,dy])=>s.tiles[last.y+dy]?.[last.x+dx]).filter(Boolean);
      for(const next of neighbors.sort((a,b)=>Number(paved(b))-Number(paved(a)))){
        if(next&&!seen.has(next)&&(clear(next)||starts.includes(next))){queue.push([...path,next]);seen.add(next)}
      }
    }
  }
  // Extend a route before adding lighting to an already paved pair.
  const cost=(w:Tile[])=>w.length+(w.every(paved)?20:0);
  for(const path of walkways.sort((a,b)=>cost(a)-cost(b))){
    const lamps:Tile[]=[];
    const count=path.length>=7?2:1;
    for(const fraction of count===1?[.5]:[.2,.8]){
      const prefer=fraction*(path.length-1);
      const nearby=path.map((t,i)=>({t,d:Math.abs(i-prefer)})).sort((a,b)=>a.d-b.d);
      const spot=nearby.flatMap(({t})=>offsets.map(([x,y])=>s.tiles[t.y+y]?.[t.x+x])).find(t=>
        clear(t)&&!paved(t)&&!path.includes(t)&&!starts.includes(t)&&
        lamps.every(l=>Math.hypot(l.x-t.x,l.y-t.y)>=4)&&
        !offsets.some(([x,y])=>s.tiles[t.y+y]?.[t.x+x]?.structure?.type==='door'));
      if(spot)lamps.push(spot);
    }
    if(lamps.length)return [...path.filter(t=>!paved(t)&&clear(t)).map(t=>asCell(t,'wood_floor')),
      ...lamps.map(t=>asCell(t,'torch'))];
  }
}
function stepLane(s:GameState){
  const lane=s.lanternLane;
  if(!laneGrant(s)||lane?.hall?.completed!=null||(laneChecks.get(s)??0)>s.gameTime)return;
  const pending=lane?.hall??lane;
  laneChecks.set(s,s.gameTime+(pending&&pending.completed==null?1:6));
  if(pending){
    const q=laneProgress(s,pending);
    if(!q||q.done<q.total)return;
    if(pending.completed==null){
      const anchor=pending.orders.find(c=>c.structure===(lane?.hall?'horseshoe_pin':'torch'))!;
      if(!anchor||lane?.hall&&!isTileEnclosed(s,anchor.x,anchor.y))return;
      pending.completed=s.gameTime;
      const actor=s.tiles[anchor.y][anchor.x].structure?.history?.builtById;
      if(actor)emitLiving(s,{kind:'effect',actor,plan:laneTag,decision:pending.decision,action:'build',
        text:lane?.hall?'The games hall is open for evening matches.':'Torches now light the walk between homes.',
        x:anchor.x,y:anchor.y,before:'Paid orders',after:lane?.hall?'Games hall':'Lit boardwalk'});
      return;
    }
    if(s.gameTime-pending.completed<20||!Number.isFinite(pending.completed))return;
  }
  if(s.neighborhood&&(!s.neighborhood.completed||!progress(s,s.neighborhood)?.ready))return;
  const a=s.autonomy!,idx=getColonyIndex(s),residents=s.pawns.filter(p=>p.faction==='colony'&&!p.dead);
  if(residents.length<5||idx.shelteredBeds<residents.length||!idx.structureCounts.table||
    s.resources.meal<residents.length*2||idx.blueprints.length||unsafe(s)||s.weaponOrders?.items?.length||
    s.productionQueue?.orders?.length||s.pawns.some(p=>p.sewingRequest)||
    idx.damagedStructures.some(t=>t.structure&&t.structure.hp<t.structure.maxHp*.5)||
    a.projects.some(p=>p.status==='building'||p.status==='gathering'||p.status==='proposed'||p.pledge?.repair||
      p.status==='blocked'&&['dorm','campfire','farm'].includes(p.goal)))return;
  const radius=a.policy.radius,surplus=s.resources.wood-Math.max(60,a.policy.reserve,a.policy.woodTarget);
  if(surplus<(lane?90:8))return;
  const doors=(idx.structureTiles.door??[]).filter(d=>s.tiles[d.y-2]?.[d.x]?.structure?.type==='bed'&&
    isTileEnclosed(s,d.x,d.y-2)&&withinArea(s,d,radius)).slice(0,8);
  if(doors.length<2)return;
  let orders:Cell[]|undefined;
  if(!lane)orders=laneRoute(s,doors,radius);
  else if(!idx.structureCounts.horseshoe_pin){
    for(const d of doors){
      const site=findPlot(s,d,radius);
      if(!site||site.trees.length)continue;
      const layout=cells(site,site.walk.filter(t=>!paved(s.tiles[t.y][t.x])));
      if(layout.some(t=>s.tiles[t.y][t.x].terrain==='rich_soil'||!withinArea(s,t,radius)))continue;
      // Reuse the vetted cabin footprint with accessible recreation instead
      // of another bed. The pin and torch are both walkable.
      orders=layout.map(c=>c.structure==='bed'?asCell(c,'horseshoe_pin'):c);
      break;
    }
  }
  if(!orders?.length||orders.length>32)return;
  const cost=orders.reduce((sum,c)=>sum+(STRUCTURES[c.structure].cost.wood??0),0);
  if(!(surplus>=cost))return;
  const worker=residents.find(p=>availableForAssignment(s,p)&&!p.drafted&&p.roles.builder&&p.priorities?.builder!==0&&
    p.mentalBreakUntil<=s.gameTime&&canColonyReach(s,p.x,p.y,orders![0].x,orders![0].y));
  if(!worker)return;
  const placed:Cell[]=[];
  for(const c of orders){
    if(!applyToolAtTile(s,c.x,c.y,{category:'build',structure:c.structure},true)){
      for(const t of placed)applyToolAtTile(s,t.x,t.y,{category:'orders',action:'cancel'},true);
      return;
    }
    s.tiles[c.y][c.x].blueprint!.projectId=laneTag;placed.push(c);
  }
  const decision=emitLiving(s,{kind:'decision',actor:worker.id,plan:laneTag,action:'build',
    x:orders[0].x,y:orders[0].y,text:'Set aside '+cost+' wood for '+(lane?'a shared games hall.':'a lit walk between homes.'),
    choice:lane?'Games hall':'Lantern Lane',why:'Everyone has shelter and meals are stocked.'});
  const receipt={orders,decision,paid:cost};
  if(lane)lane.hall=receipt;else s.lanternLane=receipt;
}

// ============================================================================
// Multi-Wave Natural Settlement Expansion (RF-187, RF-229, RF-172, RF-269)
// ============================================================================

export interface SettlementWave {
  id: string;
  waveNumber: number;
  kind: ExpansionRoomKind;
  site: Point;
  orders: Cell[];
  paid: { wood: number; steel: number; stone: number };
  beneficiaryIds: string[];
  status: 'clearing' | 'building' | 'completed' | 'cancelled';
  clearingTrees: Point[];
  markedTrees: Point[];
  decision: string;
  reason: string;
  createdAt: number;
  completedAt?: number;
}

export interface SettlementGrowthSummary {
  colonistCount: number;
  shelteredBeds: number;
  enclosedRooms: number;
  barracksCount: number;
  privateBedroomCount: number;
  coupleBedroomCount: number;
  clinicCount: number;
  cellarCount: number;
  unhousedCouples: Array<[string, string]>;
  overcrowdedRoomIds: number[];
  activeWave: SettlementWave | null;
  completedWaves: SettlementWave[];
  vetoedKinds: ExpansionRoomKind[];
  nextRecommendedKind: ExpansionRoomKind | null;
  nextReason: string;
  blocker?: string;
}

interface ExpansionLedger {
  serial: number;
  nextCheck: number;
  waves: SettlementWave[];
  vetoedKinds: Set<ExpansionRoomKind>;
}

const expansionLedgers = new WeakMap<GameState, ExpansionLedger>();

function getExpansionLedger(s: GameState): ExpansionLedger {
  let ledger = expansionLedgers.get(s);
  if (!ledger) {
    ledger = { serial: 0, nextCheck: 0, waves: [], vetoedKinds: new Set() };
    expansionLedgers.set(s, ledger);
  }
  return ledger;
}

export function getSettlementWaves(s: GameState): SettlementWave[] {
  return getExpansionLedger(s).waves.slice();
}

export function vetoExpansionWaveKind(s: GameState, kind: ExpansionRoomKind): void {
  const ledger = getExpansionLedger(s);
  ledger.vetoedKinds.add(kind);
  for (const w of ledger.waves) {
    if (w.kind === kind && (w.status === 'clearing' || w.status === 'building')) {
      cancelSettlementWave(s, w.id);
    }
  }
}

export function expansionWaveOnHold(s: GameState): boolean {
  return !permitted(s) || unsafe(s);
}

function releaseWaveClearingMarks(s: GameState, wave: SettlementWave): void {
  let changed = false;
  for (const pt of wave.markedTrees) {
    const t = s.tiles[pt.y]?.[pt.x];
    if (t?.designation === 'chop') {
      t.designation = 'none';
      changed = true;
    }
  }
  wave.markedTrees = [];
  if (changed) markGridDirty(s);
}

function pauseExpansionWaves(s: GameState): void {
  const ledger = expansionLedgers.get(s);
  if (!ledger) return;
  for (const w of ledger.waves) {
    if (w.status === 'clearing' && !permitted(s)) {
      releaseWaveClearingMarks(s, w);
      w.status = 'cancelled';
    }
  }
  if (!permitted(s)) {
    for (const p of s.pawns) {
      const { type, targetX: x, targetY: y } = p.job;
      if (type !== 'build' || x == null || y == null) continue;
      const pid = s.tiles[y]?.[x]?.blueprint?.projectId;
      if (pid && pid.startsWith('wave-')) {
        p.job = { type: 'idle', label: 'Idle' };
        p.path = [];
        p.idleWaitUntil = 0;
      }
    }
  }
}

export function cancelSettlementWave(s: GameState, waveId: string, refund = true): boolean {
  const ledger = getExpansionLedger(s);
  const wave = ledger.waves.find((w) => w.id === waveId);
  if (!wave || wave.status === 'completed' || wave.status === 'cancelled') return false;
  releaseWaveClearingMarks(s, wave);
  for (const c of wave.orders) {
    const t = s.tiles[c.y]?.[c.x];
    if (t?.blueprint?.projectId === wave.id) {
      if (refund) applyToolAtTile(s, c.x, c.y, { category: 'orders', action: 'cancel' }, true);
      else delete t.blueprint.projectId;
    }
  }
  wave.status = 'cancelled';
  ledger.vetoedKinds.add(wave.kind);
  return true;
}

function waveProgress(s: GameState, wave: SettlementWave): { done: number; pending: number; total: number; intact: boolean } {
  let done = 0;
  let pending = 0;
  for (const c of wave.orders) {
    const t = s.tiles[c.y]?.[c.x];
    if (!t) return { done, pending, total: wave.orders.length, intact: false };
    const built =
      c.structure === 'wood_floor' || c.structure === 'stone_floor'
        ? paved(t)
        : t.structure?.type === c.structure;
    if (built) done++;
    else if (t.blueprint?.projectId === wave.id && t.blueprint.structure === c.structure) pending++;
  }
  return {
    done,
    pending,
    total: wave.orders.length,
    intact: done + pending === wave.orders.length,
  };
}

function claimCoupleBeds(s: GameState, wave: SettlementWave): void {
  if (wave.kind !== 'couple_room' || wave.beneficiaryIds.length < 2) return;
  const bedCells = wave.orders.filter((c) => c.structure === 'bed');
  for (let i = 0; i < Math.min(bedCells.length, wave.beneficiaryIds.length); i++) {
    const t = s.tiles[bedCells[i].y]?.[bedCells[i].x];
    if (t?.structure?.type === 'bed') {
      t.structure.claimedBy = wave.beneficiaryIds[i];
    }
  }
}

function selectNextExpansionCandidate(s: GameState): {
  kind: ExpansionRoomKind;
  beneficiaryIds: string[];
  reason: string;
  blocker?: string;
} | null {
  const ledger = getExpansionLedger(s);
  const idx = getColonyIndex(s);
  const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const rooms = analyzeAllRooms(s);
  const couples = getColonyCouples(s);

  // Identify couples that do NOT yet have a dedicated couple bedroom.
  const unhousedCouples = couples.filter(([a, b]) => {
    const hasCoupleRoom = rooms.some(
      (r) =>
        r.dynamicFunction === 'couple_bedroom' &&
        r.occupantIds.includes(a.id) &&
        r.occupantIds.includes(b.id)
    );
    const hasPlannedCoupleRoom = ledger.waves.some(
      (w) =>
        w.kind === 'couple_room' &&
        w.status !== 'cancelled' &&
        w.beneficiaryIds.includes(a.id) &&
        w.beneficiaryIds.includes(b.id)
    );
    return !hasCoupleRoom && !hasPlannedCoupleRoom;
  });

  // Priority 1: Dedicated Clinic / Medical Room once Field Medicine is unlocked and no med_bed exists (RF-187).
  // Defer optional clinic expansion while endgame Ship Reactor is unlocked and awaiting construction.
  const reactorPending = Boolean(s.research.unlocked.starship) && !(idx.structureCounts.ship_reactor ?? 0);
  if (
    !reactorPending &&
    s.research.unlocked.medicine_craft &&
    !(idx.structureCounts.med_bed ?? 0) &&
    !ledger.vetoedKinds.has('clinic') &&
    !ledger.waves.some((w) => w.kind === 'clinic' && w.status !== 'cancelled')
  ) {
    return {
      kind: 'clinic',
      beneficiaryIds: residents.map((p) => p.id),
      reason: 'Field Medicine is unlocked and basics are safe; build a dedicated clinic room with a Med Bed.',
    };
  }

  // Priority 2: Private Couple Bedroom for bonded lovers/spouses sharing a barracks (RF-187).
  if (unhousedCouples.length > 0 && !ledger.vetoedKinds.has('couple_room')) {
    const [a, b] = unhousedCouples[0];
    return {
      kind: 'couple_room',
      beneficiaryIds: [a.id, b.id],
      reason: `${a.name} and ${b.name} are partners sharing a dorm; build a private couple bedroom.`,
    };
  }

  // Priority 3: Passive Stone Storage Cellar in hot climates, after spoilage, or for established
  // Day 10+ Frontier Town colonies with stone surplus & core production/social districts (RF-269 / Wave 11).
  const hasCellarOrCooler =
    (idx.structureCounts.cooler ?? 0) > 0 ||
    rooms.some((r) => r.dynamicFunction === 'cellar_storage' || r.dynamicFunction === 'cold_storage');
  const hotCellarNeed =
    residents.length >= 6 ||
    (s.biome === 'desert' &&
      s.day >= 5 &&
      (idx.structureCounts.research_bench ?? 0) > 0 &&
      (s.foodWatch?.spoiled ?? 0) >= 3);
  const eraTownCellarReady =
    s.day >= 10 &&
    s.resources.stone >= 75 &&
    idx.productionStationCount >= 2 &&
    ((idx.structureCounts.hearth_cafe ?? 0) > 0 || (idx.structureCounts.tavern_bar ?? 0) > 0);
  if (
    !hasCellarOrCooler &&
    !ledger.vetoedKinds.has('storage_cellar') &&
    !ledger.waves.some((w) => w.kind === 'storage_cellar' && w.status !== 'cancelled') &&
    ((hotCellarNeed &&
      (s.biome === 'desert' || s.season === 'summer' || (s.foodWatch?.spoiled ?? 0) > 0)) ||
      eraTownCellarReady)
  ) {
    return {
      kind: 'storage_cellar',
      beneficiaryIds: residents.map((p) => p.id),
      reason: eraTownCellarReady
        ? 'Colony has core workshops and a social venue; build an insulated stone cellar ready for Cold Cellar cooling.'
        : 'Warm conditions threaten rations; build an insulated stone cellar with shelves for passive preservation.',
    };
  }

  // Priority 4: Multi-Wave Private Quarters for larger settlements (6 / 9 / 12 colonists) with crowded barracks (RF-187, RF-229).
  const completedPrivate = ledger.waves.filter(
    (w) => w.kind === 'private_quarter' && w.status === 'completed'
  ).length;
  const maxPrivateWaves = residents.length >= 6 ? Math.floor(residents.length / 3) : 0;
  const hasCrowdedBarracks = rooms.some(
    (r) => r.dynamicFunction === 'barracks' && (r.crowding >= 0.4 || r.privacy <= 0.45)
  );
  const deferExtraCabinsForTavern =
    Boolean(s.autopilot?.enabled) &&
    s.day >= 4 &&
    s.day <= 7 &&
    completedPrivate >= 1 &&
    idx.productionStationCount >= 2 &&
    !(idx.structureCounts.tavern_bar ?? 0) &&
    s.resources.steel >= 18;
  if (
    residents.length >= 6 &&
    completedPrivate < maxPrivateWaves &&
    hasCrowdedBarracks &&
    !deferExtraCabinsForTavern &&
    !ledger.vetoedKinds.has('private_quarter')
  ) {
    return {
      kind: 'private_quarter',
      beneficiaryIds: residents.map((p) => p.id),
      reason: `Wave ${completedPrivate + 2}: relieve barracks crowding for ${residents.length} colonists with a private cabin.`,
    };
  }

  // Priority 5: Long-horizon Town -> Frontier Power housing growth (Day 6+ with active research desk)
  // so established Autopilot colonies graduate beyond 1-2 tiny shacks and spend real surplus on private cabins,
  // while yielding after the first private cabin so District 1 (Production Hall) & District 2 (Tavern/Cafe/Game Hall)
  // are constructed before spamming extra bedroom boxes!
  const irrigatorPending =
    Boolean(s.research.unlocked.irrigation) && !(idx.structureCounts.irrigator ?? 0) && Boolean(s.autopilot?.enabled);
  const surplusWood = s.resources.wood >= 160;
  const hasCoreProductionDistrict = idx.productionStationCount >= 2;
  const hasCoreSocialDistrict =
    ((idx.structureCounts.tavern_bar ?? 0) > 0 &&
      ((idx.structureCounts.hearth_cafe ?? 0) > 0 || s.resources.stone < 10) &&
      (idx.structureCounts.game_hall ?? 0) > 0) ||
    ((idx.structureCounts.hearth_cafe ?? 0) > 0 && s.resources.steel < 24);
  const privateRoomCount = rooms.filter((r) => r.dynamicFunction === 'private_bedroom').length;
  const yieldForDistrictVariety =
    s.day >= 4 &&
    (completedPrivate >= 1 || privateRoomCount >= 1) &&
    (!hasCoreProductionDistrict || !hasCoreSocialDistrict) &&
    (s.resources.wood >= 60 || !(idx.structureCounts.tavern_bar ?? 0));
  // Day 12+ Architectural Evolution: yield tiny 4x4 repeating boxes once stone masonry
  // is unlocked and surplus stone exists so the Civilization Architect builds 7x7 Grand Estates.
  const yieldForGrandEstates =
    s.day >= 12 &&
    Boolean(s.research.unlocked.stonecutting) &&
    s.resources.stone >= 140 &&
    (completedPrivate >= 1 || privateRoomCount >= 1);
  const targetTownPrivate =
    surplusWood && residents.length >= 4
      ? Math.min(6, Math.max(2, Math.floor(residents.length * 0.75)))
      : s.day >= 14
        ? Math.min(4, Math.max(2, Math.floor(residents.length / 2)))
        : Math.min(2, Math.max(1, Math.floor(residents.length / 3)));
  const survivalYieldForForgeOrTurrets =
    Boolean(s.autopilot?.enabled) &&
    (s.difficulty === 'classic' || s.biome === 'desert' || s.biome === 'tundra') &&
    ((!(idx.structureCounts.forge ?? 0) &&
      s.resources.steel >= 45 &&
      (s.day >= 4 || Boolean(s.research.unlocked.armory))) ||
      (Boolean(s.research.unlocked.precision_turrets) &&
        hasSteadyElectricGrid(s) &&
        (idx.structureCounts.turret ?? 0) < 2));
  if (
    !reactorPending &&
    !irrigatorPending &&
    !yieldForDistrictVariety &&
    !yieldForGrandEstates &&
    !survivalYieldForForgeOrTurrets &&
    s.day >= 6 &&
    (idx.structureCounts.research_bench ?? 0) > 0 &&
    completedPrivate < targetTownPrivate &&
    (rooms.length < 2 || privateRoomCount < targetTownPrivate) &&
    !ledger.vetoedKinds.has('private_quarter') &&
    !ledger.waves.some((w) => w.kind === 'private_quarter' && (w.status === 'clearing' || w.status === 'building'))
  ) {
    return {
      kind: 'private_quarter',
      beneficiaryIds: residents.map((p) => p.id),
      reason: `Town phase growth: build a private cabin to expand housing beyond the starter dorm.`,
    };
  }

  return null;
}

/** Pure diagnostic report of multi-wave settlement growth, room dynamics, and next wave blockers. */
export function analyzeSettlementGrowth(s: GameState): SettlementGrowthSummary {
  const idx = getColonyIndex(s);
  const ledger = getExpansionLedger(s);
  const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const rooms = analyzeAllRooms(s);
  const couples = getColonyCouples(s);

  const unhousedCouples = couples
    .filter(
      ([a, b]) =>
        !rooms.some(
          (r) =>
            r.dynamicFunction === 'couple_bedroom' &&
            r.occupantIds.includes(a.id) &&
            r.occupantIds.includes(b.id)
        )
    )
    .map(([a, b]): [string, string] => [a.id, b.id]);

  const activeWave =
    ledger.waves.find((w) => w.status === 'clearing' || w.status === 'building') ?? null;
  const completedWaves = ledger.waves.filter((w) => w.status === 'completed');
  const next = selectNextExpansionCandidate(s);

  let blocker: string | undefined;
  if (next) {
    if (!permitted(s)) blocker = 'Housing delegation disabled or vetoed by player.';
    else if (unsafe(s)) blocker = 'Wait for threats, injuries, and extreme weather to clear.';
    else if (idx.shelteredBeds < residents.length) blocker = 'Cover basic sheltered beds for every resident first.';
    else if (s.resources.meal < residents.length * 2) blocker = 'Stock at least 2 meals per resident first.';
    else {
      const pol = s.autonomy!.policy;
      const cost = expansionRoomCost(next.kind);
      const woodReserve = Math.max(pol.reserve, 25);
      if (s.resources.wood < cost.wood + woodReserve) {
        blocker = `Need ${Math.ceil(cost.wood + woodReserve - s.resources.wood)} more wood (keeping ${woodReserve} reserve).`;
      } else if (cost.steel > 0 && s.resources.steel < cost.steel + 10) {
        blocker = `Need ${Math.ceil(cost.steel + 10 - s.resources.steel)} more steel (keeping 10 reserve).`;
      } else if (cost.stone > 0 && s.resources.stone < cost.stone + 15) {
        blocker = `Need ${Math.ceil(cost.stone + 15 - s.resources.stone)} more stone (keeping 15 reserve).`;
      } else {
        const trees = safeTrees(s, pol.radius);
        const plot = findExpansionPlot(s, next.kind, pol.radius, trees);
        if (!plot) blocker = 'No clear or clearable 4×4 site within work radius.';
      }
    }
  }

  return {
    colonistCount: residents.length,
    shelteredBeds: idx.shelteredBeds,
    enclosedRooms: rooms.length,
    barracksCount: rooms.filter((r) => r.dynamicFunction === 'barracks').length,
    privateBedroomCount: rooms.filter((r) => r.dynamicFunction === 'private_bedroom').length,
    coupleBedroomCount: rooms.filter((r) => r.dynamicFunction === 'couple_bedroom').length,
    clinicCount: rooms.filter((r) => r.dynamicFunction === 'clinic').length,
    cellarCount: rooms.filter((r) => r.dynamicFunction === 'cellar_storage' || r.dynamicFunction === 'cold_storage').length,
    unhousedCouples,
    overcrowdedRoomIds: rooms.filter((r) => r.crowding >= 0.55).map((r) => r.roomId),
    activeWave,
    completedWaves,
    vetoedKinds: Array.from(ledger.vetoedKinds),
    nextRecommendedKind: next?.kind ?? null,
    nextReason: next?.reason ?? 'Current housing and specialized rooms match colony needs.',
    blocker,
  };
}

/**
 * Drives Wave 2+ natural settlement expansion (couple bedrooms, dedicated clinics,
 * passive stone cellars, private quarters) while strictly respecting player vetoes,
 * work radius, wood/steel/stone reserves, and tree-clearance fallback.
 */
export function stepSettlementExpansion(s: GameState): SettlementWave | null {
  if (!s.autonomy || s.gameOver || s.victory) return null;
  const ledger = getExpansionLedger(s);

  // 1. Progress or validate any active wave first.
  const active = ledger.waves.find((w) => w.status === 'clearing' || w.status === 'building');
  if (active) {
    if (!permitted(s)) {
      pauseExpansionWaves(s);
      return active;
    }
    if (active.status === 'clearing') {
      if (unsafe(s)) return active;
      const remainingTrees = active.clearingTrees.filter((pt) => s.tiles[pt.y]?.[pt.x]?.natural === 'tree');
      if (remainingTrees.length > 0) {
        // Ensure our marked trees remain designated if wood delegation is still active.
        const pol = s.autonomy.policy;
        const woodDelegated =
          !s.autonomy.withdrawn?.wood &&
          (pol.overrides.wood ?? (handsFreeActive(s) && s.autopilot?.enabled ? 'delegate' : pol.mode)) === 'delegate';
        if (!woodDelegated) {
          releaseWaveClearingMarks(s, active);
          active.status = 'cancelled';
          return active;
        }
        // Respect player cancellation of any marked tree!
        const playerCancelled = active.markedTrees.some(
          (pt) => s.tiles[pt.y]?.[pt.x]?.natural === 'tree' && s.tiles[pt.y]?.[pt.x]?.designation !== 'chop'
        );
        if (playerCancelled) {
          releaseWaveClearingMarks(s, active);
          active.status = 'cancelled';
          ledger.vetoedKinds.add(active.kind);
          return active;
        }
        return active;
      }
      // All clearing trees felled -> re-validate resources and place paid blueprints!
      releaseWaveClearingMarks(s, active);
      const pol = s.autonomy.policy;
      const cost = expansionRoomCost(active.kind);
      const woodReserve = Math.max(pol.reserve, 25);
      if (
        s.resources.wood < cost.wood + woodReserve ||
        (cost.steel > 0 && s.resources.steel < cost.steel + 10) ||
        (cost.stone > 0 && s.resources.stone < cost.stone + 15)
      ) {
        return active;
      }
      const placed: Cell[] = [];
      for (const c of active.orders) {
        if (!applyToolAtTile(s, c.x, c.y, { category: 'build', structure: c.structure }, true)) {
          for (const prev of placed) applyToolAtTile(s, prev.x, prev.y, { category: 'orders', action: 'cancel' }, true);
          active.status = 'cancelled';
          return active;
        }
        s.tiles[c.y][c.x].blueprint!.projectId = active.id;
        placed.push(c);
      }
      active.paid = cost;
      active.status = 'building';
      return active;
    }

    // active.status === 'building'
    const prog = waveProgress(s, active);
    if (!prog.intact) {
      // Player cancelled or modified blueprints -> respect takeover, never auto-replace!
      active.status = 'cancelled';
      ledger.vetoedKinds.add(active.kind);
      return active;
    }
    if (prog.done === prog.total && accessibleExpansionRoom(s, active.site, active.kind)) {
      active.status = 'completed';
      active.completedAt = s.gameTime;
      claimCoupleBeds(s, active);
      const anchor = active.orders[0];
      const builtBy = anchor ? s.tiles[anchor.y]?.[anchor.x]?.structure?.history?.builtById : undefined;
      if (builtBy) {
        emitLiving(s, {
          kind: 'effect',
          actor: builtBy,
          plan: active.id,
          decision: active.decision,
          action: 'build',
          text: `${expansionShape(active.kind).label} completed and ready for use.`,
          before: 'Expansion blueprint',
          after: expansionShape(active.kind).label,
          x: active.site.x + 1,
          y: active.site.y + 1,
        });
      }
      return active;
    }
    return active;
  }

  // 2. Throttle new expansion proposals slightly during normal stepping.
  if (s.gameTime < ledger.nextCheck) return null;
  ledger.nextCheck = s.gameTime + 2;

  if (!permitted(s) || unsafeForCivilization(s) || s.day < 2) return null;

  const idx = getColonyIndex(s);
  const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  if (residents.length < 3 || idx.shelteredBeds < residents.length) return null;
  if (s.resources.meal < residents.length * 2 || idx.blueprints.length > 0) return null;
  if (
    s.autonomy.projects.some(
      (p) =>
        p.status === 'gathering' ||
        p.status === 'building' ||
        (p.status === 'blocked' && ['dorm', 'campfire', 'farm'].includes(p.goal))
    )
  ) {
    return null;
  }
  // Yield discretionary Wave 2+ rooms while an endgame Ship Reactor or active milestone build is pending.
  if (milestoneYieldActive(s)) {
    return null;
  }

  const next = selectNextExpansionCandidate(s);
  if (!next) return null;

  const pol = s.autonomy.policy;
  const cost = expansionRoomCost(next.kind);
  const woodReserve = Math.max(pol.reserve, 25);
  const needsDefenseSteel =
    Boolean(s.autopilot?.enabled) &&
    s.day >= 6 &&
    s.day <= 12 &&
    cost.steel > 0 &&
    ((Boolean(s.research.unlocked.armory) && residents.some((p) => (p.age ?? 18) >= 18 && !p.hasArmor)) ||
      ((Boolean(s.research.unlocked.precision_turrets) || s.research.activeTech === 'precision_turrets') &&
        !(idx.structureCounts.turret ?? 0)));
  const expansionSteelReserve = needsDefenseSteel ? 45 : 10;
  if (
    s.resources.wood < cost.wood + woodReserve ||
    (cost.steel > 0 && s.resources.steel < cost.steel + expansionSteelReserve) ||
    (cost.stone > 0 && s.resources.stone < cost.stone + 15)
  ) {
    return null;
  }

  const builder = residents.find(
    (p) =>
      availableForAssignment(s, p) &&
      !p.drafted &&
      p.mentalBreakUntil <= s.gameTime &&
      p.roles.builder &&
      p.priorities?.builder !== 0
  );
  if (!builder) return null;

  const woodDelegated =
    !s.autonomy.withdrawn?.wood &&
    (pol.overrides.wood ?? (handsFreeActive(s) && s.autopilot?.enabled ? 'delegate' : pol.mode)) === 'delegate';
  const allowedTrees = woodDelegated ? safeTrees(s, pol.radius) : [];
  const plot = findExpansionPlot(s, next.kind, pol.radius, allowedTrees);
  if (!plot) return null;

  const shape = expansionShape(next.kind);
  const orders: Cell[] = shape.cells.map((c) => ({
    x: plot.site.x + c.dx,
    y: plot.site.y + c.dy,
    structure: c.structure,
  }));
  const waveId = `wave-${next.kind}-${++ledger.serial}`;
  const waveNumber = ledger.waves.filter((w) => w.status === 'completed').length + 2;

  // Tree-clearance fallback (RF-172): clear plot trees first before paying for blueprints!
  if (plot.needsClearance && plot.trees.length > 0) {
    if (!woodDelegated) return null;
    const markedTrees: Point[] = [];
    for (const pt of plot.trees) {
      const tile = s.tiles[pt.y]?.[pt.x];
      if (tile?.natural === 'tree' && tile.designation === 'none') {
        if (applyToolAtTile(s, pt.x, pt.y, { category: 'orders', action: 'chop' }, true)) {
          markedTrees.push(pt);
        }
      }
    }
    const decision = emitLiving(s, {
      kind: 'decision',
      actor: builder.id,
      plan: waveId,
      action: 'chop',
      text: `Clearing ${plot.trees.length} tree(s) on the plot for ${shape.label}.`,
      choice: `Clear plot for ${shape.label}`,
      why: next.reason,
      x: plot.site.x + 1,
      y: plot.site.y + 1,
    });
    const wave: SettlementWave = {
      id: waveId,
      waveNumber,
      kind: next.kind,
      site: plot.site,
      orders,
      paid: { wood: 0, steel: 0, stone: 0 },
      beneficiaryIds: next.beneficiaryIds,
      status: 'clearing',
      clearingTrees: plot.trees,
      markedTrees,
      decision,
      reason: next.reason,
      createdAt: s.gameTime,
    };
    ledger.waves.push(wave);
    return wave;
  }

  // Clear plot ready -> place paid blueprints atomically!
  const placed: Cell[] = [];
  for (const c of orders) {
    if (!applyToolAtTile(s, c.x, c.y, { category: 'build', structure: c.structure }, true)) {
      for (const prev of placed) applyToolAtTile(s, prev.x, prev.y, { category: 'orders', action: 'cancel' }, true);
      return null;
    }
    s.tiles[c.y][c.x].blueprint!.projectId = waveId;
    placed.push(c);
  }

  const decision = emitLiving(s, {
    kind: 'decision',
    actor: builder.id,
    plan: waveId,
    action: 'build',
    text: `Set aside ${cost.wood} wood${cost.steel ? `, ${cost.steel} steel` : ''}${cost.stone ? `, ${cost.stone} stone` : ''} for ${shape.label}.`,
    choice: shape.label,
    why: next.reason,
    x: plot.site.x + 1,
    y: plot.site.y + 1,
  });

  const wave: SettlementWave = {
    id: waveId,
    waveNumber,
    kind: next.kind,
    site: plot.site,
    orders,
    paid: cost,
    beneficiaryIds: next.beneficiaryIds,
    status: 'building',
    clearingTrees: [],
    markedTrees: [],
    decision,
    reason: next.reason,
    createdAt: s.gameTime,
  };
  ledger.waves.push(wave);
  return wave;
}

// ============================================================================
// Multi-Phase Autonomous Civilization Architect (Camp -> Homestead -> Town -> Frontier Power)
// + Honest Breached Shelter Wall Repair & Hard-Biome Defense/Thermal Progression
// ============================================================================

export type CivilizationPhase = 'camp' | 'homestead' | 'town' | 'frontier_power';

export interface CivilizationPhaseStatus {
  phase: CivilizationPhase;
  phaseNumber: 1 | 2 | 3 | 4;
  label: string;
  biome: GameState['biome'];
  completedObjectives: string[];
  pendingObjectives: string[];
  nextAction: string | null;
  milestoneYielding: boolean;
  metrics: {
    colonists: number;
    shelteredBeds: number;
    enclosedRooms: number;
    growTiles: number;
    hasCampfire: boolean;
    hasTable: boolean;
    hasDesk: boolean;
    hasStove: boolean;
    hasShelf: boolean;
    hasWorkshop: boolean;
    hasProductionHall: boolean;
    productionStations: number;
    hasClinic: boolean;
    hasColdCellar: boolean;
    hasSolar: boolean;
    hasBattery: boolean;
    hasClimateControl: boolean;
    defensiveCover: number;
    stoneWalls: number;
    turrets: number;
    traps: number;
    hasRecreation: boolean;
    hasSocialVenue: boolean;
    socialVenues: number;
    powerMarginW: number;
    hasShipReactor: boolean;
  };
}

interface CivBuildOrder {
  id: string;
  key: string;
  label: string;
  orders: Cell[];
  decision: string;
  createdAt: number;
  lastProgressAt?: number;
  lastProgressScore?: number;
}

interface CivLedger {
  serial: number;
  nextCheck: number;
  nextStockpileExpandAt: number;
  nextGatherCheckAt: number;
  active: CivBuildOrder | null;
  vetoedKeys: Set<string>;
  completedKeys: Set<string>;
  breachCooldownUntil: Map<string, number>;
  shipCooldownUntil: Map<string, number>;
  acnState: ArchitectCleanerNightlifeState;
  archEvoState: ArchitecturalEvolutionState;
  steelReinforcedWalls: Set<string>;
}

const civLedgers = new WeakMap<GameState, CivLedger>();

function getCivLedger(s: GameState): CivLedger {
  let ledger = civLedgers.get(s);
  if (!ledger) {
    ledger = {
      serial: 0,
      nextCheck: 0,
      nextStockpileExpandAt: 0,
      nextGatherCheckAt: 0,
      active: null,
      vetoedKeys: new Set(),
      completedKeys: new Set(),
      breachCooldownUntil: new Map(),
      shipCooldownUntil: new Map(),
      acnState: createArchitectCleanerNightlifeState(s.mapSeed ?? 4301),
      archEvoState: createInitialArchitecturalEvolutionState(),
      steelReinforcedWalls: new Set(),
    };
    civLedgers.set(s, ledger);
  }
  return ledger;
}

export function hasActiveBreachRepair(s: GameState): boolean {
  return getColonyIndex(s).blueprints.some((t) => t.blueprint?.projectId?.startsWith('civ-breach-'));
}

function pauseCivilizationBuilds(s: GameState): void {
  const ledger = civLedgers.get(s);
  if (ledger) {
    ledger.nextCheck = 0;
    ledger.nextStockpileExpandAt = 0;
    ledger.nextGatherCheckAt = 0;
  }
  if (handsFreeActive(s)) return;
  for (const p of s.pawns) {
    const { type, targetX: x, targetY: y } = p.job;
    if (type !== 'build' || x == null || y == null) continue;
    const pid = s.tiles[y]?.[x]?.blueprint?.projectId;
    if (pid && pid.startsWith('civ-')) {
      p.job = { type: 'idle', label: 'Idle' };
      p.path = [];
      p.idleWaitUntil = 0;
    }
  }
}

function milestoneYieldActive(s: GameState): boolean {
  const idx = getColonyIndex(s);
  const irrigatorReady =
    Boolean(s.research.unlocked.irrigation) &&
    !(idx.structureCounts.irrigator ?? 0) &&
    Boolean(s.autopilot?.enabled) &&
    (idx.structureCounts.solar_panel ?? 0) > 0 &&
    (idx.structureCounts.battery ?? 0) > 0 &&
    idx.growTiles.length >= 4;
  return Boolean(
    (s.milestones?.irrigator && !s.milestones.irrigator.done) ||
      (s.milestones?.ship_reactor && !s.milestones.ship_reactor.done) ||
      irrigatorReady ||
      (s.research.unlocked.starship && !(idx.structureCounts.ship_reactor ?? 0))
  );
}

function findBreachedShelterCells(s: GameState, radius: number): Cell[] | null {
  const idx = getColonyIndex(s);
  if (idx.totalBeds - idx.shelteredBeds <= 0) return null;
  const exposed = (idx.structureTiles.bed ?? []).filter((t) => !isTileEnclosed(s, t.x, t.y));
  const isWallOrDoor = (t?: Tile) =>
    t?.structure?.type === 'wood_wall' || t?.structure?.type === 'stone_wall' || t?.structure?.type === 'door';

  for (const bed of exposed) {
    const wallTiles: Tile[] = [];
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const t = s.tiles[bed.y + dy]?.[bed.x + dx];
        if (t && isWallOrDoor(t)) wallTiles.push(t);
      }
    }
    if (wallTiles.length < 7) continue;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let stoneCount = 0;
    let woodCount = 0;
    let hasDoor = false;
    for (const wt of wallTiles) {
      if (wt.x < minX) minX = wt.x;
      if (wt.x > maxX) maxX = wt.x;
      if (wt.y < minY) minY = wt.y;
      if (wt.y > maxY) maxY = wt.y;
      if (wt.structure?.type === 'stone_wall') stoneCount++;
      else if (wt.structure?.type === 'wood_wall') woodCount++;
      else if (wt.structure?.type === 'door') hasDoor = true;
    }

    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    if (w < 3 || h < 3 || w > 7 || h > 6) continue;
    if (!(bed.x > minX && bed.x < maxX && bed.y > minY && bed.y < maxY)) continue;

    const gaps: Tile[] = [];
    let intactPerimeter = 0;
    let perimeterTotal = 0;
    let blockedGap = false;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const onEdge = x === minX || x === maxX || y === minY || y === maxY;
        if (!onEdge) continue;
        perimeterTotal++;
        const t = s.tiles[y]?.[x];
        if (!t) {
          blockedGap = true;
          break;
        }
        if (isWallOrDoor(t)) {
          intactPerimeter++;
          continue;
        }
        if (
          t.structure ||
          t.blueprint ||
          t.fire ||
          t.terrain === 'water' ||
          t.natural !== 'none' ||
          t.designation !== 'none' ||
          t.zone !== 'none' ||
          !withinArea(s, t, radius) ||
          s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)
        ) {
          blockedGap = true;
          break;
        }
        gaps.push(t);
      }
      if (blockedGap) break;
    }
    if (blockedGap || gaps.length === 0 || gaps.length > 4 || intactPerimeter < perimeterTotal - 4) continue;

    const wallType: StructureType =
      stoneCount > woodCount && s.resources.stone >= gaps.length * 5 ? 'stone_wall' : 'wood_wall';
    let doorGap: Tile | undefined;
    if (!hasDoor) {
      // Pick a non-corner gap on the south/perimeter edge to restore doorway access.
      doorGap =
        gaps.find((g) => g.y === maxY && g.x > minX && g.x < maxX) ??
        gaps.find((g) => !(g.x === minX && g.y === minY) && !(g.x === maxX && g.y === minY) && !(g.x === minX && g.y === maxY) && !(g.x === maxX && g.y === maxY)) ??
        gaps[0];
    }
    return gaps.map((g) => ({
      x: g.x,
      y: g.y,
      structure: g === doorGap ? ('door' as const) : wallType,
    }));
  }
  return null;
}

const INDOOR_WALL_BREACH_ANCHORS: ReadonlySet<StructureType> = new Set([
  'bed',
  'med_bed',
  'prison_bed',
  'table',
  'shelf',
  'tavern_bar',
  'hearth_cafe',
  'game_hall',
  'stove',
  'research_bench',
  'sewing_table',
  'loom',
  'mill',
  'forge',
  'herb_bench',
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
  'electric_smelter',
  'drug_lab',
  'art_bench',
  'heater',
  'cooler',
]);

/**
 * Universal breached-building wall detector: scans ALL colony buildings (Production Halls,
 * Taverns, Cafes, Indoor Depots, Clinics, workshops, and large halls up to 16x16) for
 * missing wall/door perimeter holes and returns 1-4 real-cost wall/door patch cells.
 */
export function findBreachedColonyWallCells(s: GameState, radius: number): Cell[] | null {
  const idx = getColonyIndex(s);
  const isWallOrDoor = (t?: Tile) =>
    t?.structure?.type === 'wood_wall' || t?.structure?.type === 'stone_wall' || t?.structure?.type === 'door';
  const isBuildableGap = (t?: Tile): t is Tile =>
    Boolean(
      t &&
        !t.structure &&
        !t.blueprint &&
        !t.fire &&
        t.terrain !== 'water' &&
        t.natural === 'none' &&
        t.designation === 'none' &&
        t.zone === 'none' &&
        withinArea(s, t, radius) &&
        !s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === t.x && Math.floor(p.y) === t.y)
    );
  const isIndoorAnchor = (t?: Tile) => Boolean(t?.structure && INDOOR_WALL_BREACH_ANCHORS.has(t.structure.type));
  const isIndoorHint = (t?: Tile) => Boolean(t && (paved(t) || isIndoorAnchor(t)));
  const stoneUnitCost = STRUCTURES.stone_wall.cost.stone ?? 5;

  // Pass 1: Ray-seeded wall-component perimeter scan around any unenclosed indoor anchor (up to 16x16 halls).
  const exposedAnchors: Tile[] = [];
  for (const type of INDOOR_WALL_BREACH_ANCHORS) {
    const tiles = idx.structureTiles[type];
    if (!tiles) continue;
    for (const t of tiles) {
      if (!isTileEnclosed(s, t.x, t.y)) exposedAnchors.push(t);
    }
  }

  const seenBoxes = new Set<string>();
  const rayDirs: ReadonlyArray<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const anchor of exposedAnchors) {
    const seedWalls: Tile[] = [];
    for (const [dx, dy] of rayDirs) {
      for (let step = 1; step <= 12; step++) {
        const t = s.tiles[anchor.y + dy * step]?.[anchor.x + dx * step];
        if (!t) break;
        if (isWallOrDoor(t)) {
          seedWalls.push(t);
          break;
        }
      }
    }
    if (seedWalls.length < 3) continue;

    // Trace the connected wall/door perimeter component belonging to this room.
    const visited = new Set<number>();
    const queue: Tile[] = [];
    const wallTiles: Tile[] = [];
    for (const sw of seedWalls) {
      const k = sw.y * s.width + sw.x;
      if (visited.has(k)) continue;
      visited.add(k);
      queue.push(sw);
    }
    while (queue.length > 0 && wallTiles.length < 96) {
      const cur = queue.shift()!;
      wallTiles.push(cur);
      for (const [dx, dy] of rayDirs) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (Math.abs(nx - anchor.x) > 14 || Math.abs(ny - anchor.y) > 14) continue;
        const nt = s.tiles[ny]?.[nx];
        if (!nt || !isWallOrDoor(nt)) continue;
        const nk = ny * s.width + nx;
        if (visited.has(nk)) continue;
        visited.add(nk);
        queue.push(nt);
      }
    }
    if (wallTiles.length < 8) continue;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let stoneCount = 0;
    let woodCount = 0;
    let hasDoor = false;
    for (const wt of wallTiles) {
      if (wt.x < minX) minX = wt.x;
      if (wt.x > maxX) maxX = wt.x;
      if (wt.y < minY) minY = wt.y;
      if (wt.y > maxY) maxY = wt.y;
      if (wt.structure?.type === 'stone_wall') stoneCount++;
      else if (wt.structure?.type === 'wood_wall') woodCount++;
      else if (wt.structure?.type === 'door') hasDoor = true;
    }

    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    if (w < 4 || h < 4 || w > 16 || h > 16) continue;
    if ((w - 2) * (h - 2) < 4) continue;
    if (!(anchor.x > minX && anchor.x < maxX && anchor.y > minY && anchor.y < maxY)) continue;

    const boxKey = `${minX},${minY},${maxX},${maxY}`;
    if (seenBoxes.has(boxKey)) continue;
    seenBoxes.add(boxKey);

    const gaps: Tile[] = [];
    let intactPerimeter = 0;
    let perimeterTotal = 0;
    let blockedGap = false;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const onEdge = x === minX || x === maxX || y === minY || y === maxY;
        if (!onEdge) continue;
        perimeterTotal++;
        const t = s.tiles[y]?.[x];
        if (!t) {
          blockedGap = true;
          break;
        }
        if (isWallOrDoor(t)) {
          intactPerimeter++;
          continue;
        }
        if (!isBuildableGap(t)) {
          blockedGap = true;
          break;
        }
        gaps.push(t);
      }
      if (blockedGap) break;
    }
    if (
      blockedGap ||
      gaps.length === 0 ||
      gaps.length > 4 ||
      intactPerimeter < perimeterTotal - 4 ||
      intactPerimeter / Math.max(1, perimeterTotal) < 0.75
    ) {
      continue;
    }

    const wallType: StructureType =
      stoneCount >= woodCount && stoneCount > 0 && s.resources.stone >= gaps.length * stoneUnitCost
        ? 'stone_wall'
        : 'wood_wall';
    let doorGap: Tile | undefined;
    if (!hasDoor) {
      doorGap =
        gaps.find((g) => g.y === maxY && g.x > minX && g.x < maxX) ??
        gaps.find(
          (g) =>
            !(g.x === minX && g.y === minY) &&
            !(g.x === maxX && g.y === minY) &&
            !(g.x === minX && g.y === maxY) &&
            !(g.x === maxX && g.y === maxY)
        ) ??
        gaps[0];
    }
    return gaps.map((g) => ({
      x: g.x,
      y: g.y,
      structure: g === doorGap ? ('door' as const) : wallType,
    }));
  }

  return null;
}

/**
 * Wave 47 Track 1 — Organized Grid City Scorer (lower score = better plot):
 * Rewards plots aligned to tidy city avenue bands around camp center, leaving >= 1-2
 * walkable avenue tiles between buildings, and orienting doorways onto shared street
 * frontages or paved avenues rather than cramped chaotic clutter.
 */
export function scoreGridCityPlot(
  s: GameState,
  x: number,
  y: number,
  width: number,
  height: number,
  home: Point
): number {
  const idx = getColonyIndex(s);
  const doorDx = Math.floor((width - 1) / 2);
  const doorX = x + doorDx;
  const doorY = y + height - 1;
  const entryY = doorY + 1;
  const dist = Math.hypot(doorX - home.x, doorY - home.y);

  let score = dist * 1.15;

  // 1. Keep the central 2-tile cross avenue through camp center unobstructed.
  const crossesMainNS = x <= home.x + 1 && x + width - 1 >= home.x;
  const crossesMainEW = y <= home.y + 1 && y + height - 1 >= home.y;
  if (crossesMainNS && dist < 11) score += 9;
  if (crossesMainEW && dist < 11) score += 9;

  // 2. Reward doorways facing an existing paved avenue or aligned on a shared street row!
  const entryTile = s.tiles[entryY]?.[doorX];
  const entry2Tile = s.tiles[entryY + 1]?.[doorX];
  const entryWalkable1 = Boolean(entryTile && entryTile.terrain !== 'water' && isTileWalkable(entryTile, 'colony'));
  const entryWalkable2 = Boolean(entry2Tile && entry2Tile.terrain !== 'water' && isTileWalkable(entry2Tile, 'colony'));
  if (entryWalkable1 && entryWalkable2) {
    score -= 8; // >= 2-tile wide walkable avenue in front of door!
  }
  if (
    (entryTile && paved(entryTile)) ||
    (entry2Tile && paved(entry2Tile)) ||
    (s.tiles[entryY]?.[doorX - 1] && paved(s.tiles[entryY][doorX - 1])) ||
    (s.tiles[entryY]?.[doorX + 1] && paved(s.tiles[entryY][doorX + 1]))
  ) {
    score -= 9; // Door opens directly onto a paved avenue!
  }

  // 3. Reward shared street-row alignment with existing colony building doors or tidy 7-tile grid bands.
  const existingDoors = idx.structureTiles.door ?? [];
  const sharesStreetRow = existingDoors.some(
    (d) => d.y + 1 === entryY && Math.abs(d.x - doorX) >= width && Math.abs(d.x - doorX) <= 18
  );
  const sharesColumnBand = existingDoors.some(
    (d) => Math.abs(d.x - doorX) <= 1 && Math.abs(d.y - doorY) >= height + 2 && Math.abs(d.y - doorY) <= 16
  );
  if (sharesStreetRow) score -= 10;
  if (sharesColumnBand) score -= 6;
  const rowBandMod = Math.abs((entryY - home.y) % 7);
  if (rowBandMod === 0 || rowBandMod === 1) score -= 4;

  // 4. Reward >= 2-tile walkable avenue spacing around exterior perimeter walls (avoid cramped 1-tile alleys).
  let ring2WallHits = 0;
  const isBuildingWall = (t?: Tile) =>
    t?.structure?.type === 'wood_wall' ||
    t?.structure?.type === 'stone_wall' ||
    t?.structure?.type === 'bio_alloy_wall' ||
    t?.structure?.type === 'door';
  for (let gx = x - 2; gx <= x + width + 1; gx++) {
    if (isBuildingWall(s.tiles[y - 2]?.[gx])) ring2WallHits++;
    if (isBuildingWall(s.tiles[y + height + 1]?.[gx])) ring2WallHits++;
  }
  for (let gy = y - 1; gy <= y + height; gy++) {
    if (isBuildingWall(s.tiles[gy]?.[x - 2])) ring2WallHits++;
    if (isBuildingWall(s.tiles[gy]?.[x + width + 1])) ring2WallHits++;
  }
  if (ring2WallHits === 0) {
    score -= 6; // Clean 2-tile breathing room on all sides!
  } else {
    score += Math.min(10, ring2WallHits * 1.5);
  }

  return score;
}

function findSpaciousHallPlot(
  s: GameState,
  radius: number,
  builder: { x: number; y: number },
  width = 5,
  height = 5,
  maxSearchRadius = 18,
  districtRole?: MasterplanDistrictId
): Point | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const maxR = Math.min(radius, maxSearchRadius);
  const doorDx = Math.floor((width - 1) / 2);
  const doorDy = height - 1;
  const masterplan = s.day >= 3 ? computeCityMasterplan(s) : null;
  const candidates: Array<{ x: number; y: number; score: number; aveOverlap: number }> = [];

  for (let y = Math.max(2, home.y - maxR); y <= Math.min(s.height - height - 2, home.y + maxR - height); y++) {
    for (let x = Math.max(2, home.x - maxR); x <= Math.min(s.width - width - 2, home.x + maxR - width); x++) {
      const doorX = x + doorDx;
      const doorY = y + doorDy;
      const entryY = doorY + 1;
      const dist = Math.hypot(doorX - home.x, doorY - home.y);
      if (dist < 3.0 || dist > maxR) continue;
      const entry = s.tiles[entryY]?.[doorX];
      if (!entry || !free(entry) || !withinArea(s, entry, radius)) continue;

      let clear = true;
      for (let dy = 0; dy < height && clear; dy++) {
        for (let dx = 0; dx < width; dx++) {
          const t = s.tiles[y + dy]?.[x + dx];
          if (
            !t ||
            !free(t) ||
            t.terrain === 'rich_soil' ||
            paved(t) ||
            isBlueprintTileAvoided(s, t.x, t.y) ||
            !withinArea(s, t, radius) ||
            s.groundItems.some((g) => Math.floor(g.x) === t.x && Math.floor(g.y) === t.y) ||
            s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === t.x && Math.floor(p.y) === t.y)
          ) {
            clear = false;
            break;
          }
          // Keep at least a 1-tile alley around other walls/doors/tables.
          if (
            (dx === 0 || dx === width - 1 || dy === 0 || dy === height - 1) &&
            offsets.some(([ox, oy]) => {
              const n = s.tiles[t.y + oy]?.[t.x + ox];
              return (
                n?.structure?.type === 'wood_wall' ||
                n?.structure?.type === 'stone_wall' ||
                n?.structure?.type === 'bio_alloy_wall' ||
                n?.structure?.type === 'door' ||
                n?.structure?.type === 'table'
              );
            })
          ) {
            clear = false;
            break;
          }
        }
      }
      if (!clear) continue;
      let primaryAveOverlap = 0;
      if (masterplan) {
        for (let dy = 0; dy < height && primaryAveOverlap === 0; dy++) {
          for (let dx = 0; dx < width; dx++) {
            if (isPrimaryAvenueTile(masterplan, x + dx, y + dy)) {
              primaryAveOverlap++;
              break;
            }
          }
        }
        if (primaryAveOverlap > 0) continue;
      }
      const aveOverlap = masterplan ? overlapsMasterplanAvenue(masterplan, x, y, width, height) : 0;
      let score = s.day < 3 ? dist : scoreGridCityPlot(s, x, y, width, height, home);
      if (masterplan) {
        if (districtRole) {
          const mpScore = scoreMasterplanPlot(masterplan, districtRole, x, y, width, height);
          score -= mpScore * 0.75;
        }
        if (aveOverlap > 0) {
          score += 400 + aveOverlap * 60;
        }
      }
      candidates.push({ x, y, score, aveOverlap });
    }
  }
  candidates.sort(
    (a, b) =>
      (a.aveOverlap === 0 ? 0 : 1) - (b.aveOverlap === 0 ? 0 : 1) ||
      a.score - b.score ||
      a.y - b.y ||
      a.x - b.x
  );
  const nonAvenue = candidates.filter((c) => c.aveOverlap === 0);
  const searchPool = nonAvenue.length > 0 ? nonAvenue.slice(0, 24) : candidates.slice(0, 18);
  for (const c of searchPool) {
    const entryX = c.x + doorDx;
    const entryY = c.y + height;
    if (
      canColonyReach(s, builder.x, builder.y, entryX, entryY, false) &&
      hasReachableWalkableCardinalNeighbor(s, entryX, c.y + doorDy, home)
    ) {
      return { x: c.x, y: c.y };
    }
  }
  return null;
}

type DistrictHallKind =
  | 'production_hall'
  | 'tavern_hall'
  | 'hearth_cafe_hall'
  | 'entertainment_hall'
  | 'town_hall';

function buildDistrictHallCells(
  site: Point,
  kind: DistrictHallKind,
  wall: 'wood_wall' | 'stone_wall'
): Cell[] {
  const shape = EXPANSION_SHAPES[kind];
  const floor: StructureType = wall === 'stone_wall' ? 'stone_floor' : 'wood_floor';
  return shape.cells.map((c) => ({
    x: site.x + c.dx,
    y: site.y + c.dy,
    structure:
      c.structure === 'wood_wall'
        ? wall
        : c.structure === 'wood_floor'
          ? floor
          : c.structure,
  }));
}

/**
 * Finds an open indoor floor tile inside a spacious enclosed room (preferring rooms
 * matching `preferredKinds`) that does NOT block a doorway or seal interior movement.
 */
function findIndoorDistrictSite(
  s: GameState,
  structure: StructureType,
  preferredKinds: ReadonlyArray<string>,
  radius: number,
  builder: { x: number; y: number }
): Point | null {
  const idx = getColonyIndex(s);
  const candidates: Array<{ x: number; y: number; score: number }> = [];
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const solid = !STRUCTURES[structure].walkable;

  for (let y = 1; y < s.height - 1; y++) {
    for (let x = 1; x < s.width - 1; x++) {
      const rid = idx.roomGrid[y * s.width + x];
      if (rid <= 0) continue;
      const room = idx.rooms.get(rid);
      if (!room || room.tileCount < 6) continue;
      // Never cram production benches or tavern counters into bedrooms/prisons/hospitals.
      if (room.kind === 'bedroom' || room.kind === 'barracks' || room.kind === 'prison' || room.kind === 'hospital') {
        continue;
      }
      // Enforce clean district zoning: social counters must never hijack a Production Hall workshop
      // (which would reclassify the workshop into a tavern/entertainment hall!), and workshops must
      // never clutter dedicated social venues or storage vaults.
      const isSocialCounter =
        structure === 'tavern_bar' ||
        structure === 'hearth_cafe' ||
        structure === 'game_hall' ||
        structure === 'school_desk';
      const isWorkshopStation =
        structure === 'forge' ||
        structure === 'mill' ||
        structure === 'loom' ||
        structure === 'sewing_table' ||
        structure === 'herb_bench' ||
        structure === 'stonecutter' ||
        structure === 'machining_table' ||
        structure === 'fabrication_bench' ||
        structure === 'electric_smelter' ||
        structure === 'biofuel_refinery';
      if (isSocialCounter && (room.kind === 'workshop' || room.kind === 'storage' || room.kind === 'kitchen')) {
        continue;
      }
      if (
        isWorkshopStation &&
        (room.kind === 'tavern' || room.kind === 'cafe' || room.kind === 'entertainment' || room.kind === 'storage')
      ) {
        continue;
      }
      const t = s.tiles[y][x];
      if (
        !t ||
        t.structure ||
        t.blueprint ||
        t.fire ||
        t.natural !== 'none' ||
        t.designation !== 'none' ||
        t.zone !== 'none' ||
        isBlueprintTileAvoided(s, x, y) ||
        !withinArea(s, t, radius)
      ) {
        continue;
      }
      if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
      if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;

      // Never place directly adjacent to a door or right next to a dining table seat.
      const nearDoor = offsets.some(([dx, dy]) => {
        const n = s.tiles[y + dy]?.[x + dx];
        return n?.structure?.type === 'door' || n?.blueprint?.structure === 'door';
      });
      if (nearDoor) continue;

      // Ensure at least 2 walkable interior neighbors so a non-walkable workstation stays accessible from aisles!
      let openNeighbors = 0;
      for (const [dx, dy] of offsets) {
        const n = s.tiles[y + dy]?.[x + dx];
        if (
          n &&
          idx.roomGrid[(y + dy) * s.width + (x + dx)] === rid &&
          !n.structure &&
          !n.blueprint
        ) {
          openNeighbors++;
        }
      }
      if (solid && openNeighbors < 2) continue;

      const preferred = preferredKinds.includes(room.kind);
      const dist = Math.hypot(x - home.x, y - home.y);
      const score = (preferred ? 0 : 18) - Math.min(12, room.tileCount) + dist * 0.4;
      candidates.push({ x, y, score });
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  for (const c of candidates.slice(0, 12)) {
    if (
      canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, { rejectSolidBlueprintNeighbors: true })
    ) {
      return { x: c.x, y: c.y };
    }
  }
  return null;
}

/** Finds an open accessible indoor tile inside an enclosed workshop / production hall. */
export function findIndoorWorkshopSite(
  s: GameState,
  structure: StructureType,
  radius: number,
  builder: { x: number; y: number }
): Point | null {
  return findIndoorDistrictSite(s, structure, ['workshop'], radius, builder);
}

const TOOL_CABINET_LINK_WORKSTATIONS: ReadonlyArray<StructureType> = [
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
  'xeno_lab',
  'xeno_forge',
  'android_cradle',
  'synth_kitchen',
];

/**
 * Finds an accessible tile within 5 tiles of built Production Hall workstations
 * so a Tool Cabinet grants its +12% workshop speed link bonus (prefers indoor workshop floor).
 */
function findToolCabinetLinkSite(
  s: GameState,
  radius: number,
  builder: { x: number; y: number }
): Point | null {
  const idx = getColonyIndex(s);
  const stations: Tile[] = [];
  for (const st of TOOL_CABINET_LINK_WORKSTATIONS) {
    for (const t of idx.structureTiles[st] ?? []) {
      if (t.structure && t.structure.hp > 0 && !t.fire && t.designation !== 'deconstruct') {
        stations.push(t);
      }
    }
  }
  if (stations.length === 0) return null;

  const candidates: Array<{ x: number; y: number; score: number }> = [];
  const seen = new Set<number>();
  for (const ws of stations) {
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        if (dx === 0 && dy === 0) continue;
        if (Math.hypot(dx, dy) > 5) continue;
        const x = ws.x + dx;
        const y = ws.y + dy;
        if (x < 1 || y < 1 || x >= s.width - 1 || y >= s.height - 1) continue;
        const key = y * s.width + x;
        if (seen.has(key)) continue;
        seen.add(key);

        const t = s.tiles[y]?.[x];
        if (
          !t ||
          t.structure ||
          t.blueprint ||
          t.fire ||
          t.natural !== 'none' ||
          t.designation !== 'none' ||
          t.zone !== 'none' ||
          t.zonePolicy ||
          t.terrain === 'water' ||
          t.terrain === 'rich_soil' ||
          isBlueprintTileAvoided(s, x, y) ||
          !withinArea(s, t, radius)
        ) {
          continue;
        }
        if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
        if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
        const nearDoor = offsets.some(([ox, oy]) => {
          const n = s.tiles[y + oy]?.[x + ox];
          return n?.structure?.type === 'door' || n?.blueprint?.structure === 'door';
        });
        if (nearDoor) continue;

        const rid = idx.roomGrid[key];
        const room = rid > 0 ? idx.rooms.get(rid) : undefined;
        if (room) {
          if (room.kind === 'bedroom' || room.kind === 'barracks' || room.kind === 'prison' || room.kind === 'hospital') {
            continue;
          }
          let openInterior = 0;
          for (const [ox, oy] of offsets) {
            const n = s.tiles[y + oy]?.[x + ox];
            if (n && idx.roomGrid[(y + oy) * s.width + (x + ox)] === rid && !n.structure && !n.blueprint) {
              openInterior++;
            }
          }
          if (openInterior < 2) continue;
        }

        let linkedCount = 0;
        let minDist = Infinity;
        for (const sTile of stations) {
          const d = Math.hypot(x - sTile.x, y - sTile.y);
          if (d <= 5) linkedCount++;
          if (d < minDist) minDist = d;
        }
        const inWorkshopRoom = room?.kind === 'workshop' ? -30 : room ? -8 : 0;
        const score = inWorkshopRoom - linkedCount * 8 + minDist * 1.2;
        candidates.push({ x, y, score });
      }
    }
  }

  candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  for (const c of candidates.slice(0, 18)) {
    if (
      canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, c.x, c.y, undefined, { rejectSolidBlueprintNeighbors: true })
    ) {
      return { x: c.x, y: c.y };
    }
  }
  return null;
}

/**
 * Finds an accessible tile within 5 tiles of a built Research Desk so a powered
 * Multi-Analyzer links cleanly for its +20% research speed boost.
 */
function findMultiAnalyzerLinkSite(
  s: GameState,
  radius: number,
  builder: { x: number; y: number }
): Point | null {
  const idx = getColonyIndex(s);
  const benches = (idx.structureTiles.research_bench ?? []).filter(
    (t) => t.structure && t.structure.hp > 0 && !t.fire && t.designation !== 'deconstruct'
  );
  if (benches.length === 0) return null;

  const benchRoomIds = new Set<number>();
  for (const b of benches) {
    const rid = idx.roomGrid[b.y * s.width + b.x];
    if (rid > 0) benchRoomIds.add(rid);
  }

  const candidates: Array<{ x: number; y: number; score: number }> = [];
  const seen = new Set<number>();
  for (const bench of benches) {
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        if (dx === 0 && dy === 0) continue;
        const dist = Math.hypot(dx, dy);
        if (dist > 5) continue;
        const x = bench.x + dx;
        const y = bench.y + dy;
        if (x < 1 || y < 1 || x >= s.width - 1 || y >= s.height - 1) continue;
        const key = y * s.width + x;
        if (seen.has(key)) continue;
        seen.add(key);

        const t = s.tiles[y]?.[x];
        if (
          !t ||
          t.structure ||
          t.blueprint ||
          t.fire ||
          t.natural !== 'none' ||
          t.designation !== 'none' ||
          t.zone !== 'none' ||
          t.zonePolicy ||
          t.terrain === 'water' ||
          t.terrain === 'rich_soil' ||
          isBlueprintTileAvoided(s, x, y) ||
          !withinArea(s, t, radius)
        ) {
          continue;
        }
        if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
        if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
        const nearDoor = offsets.some(([ox, oy]) => {
          const n = s.tiles[y + oy]?.[x + ox];
          return n?.structure?.type === 'door' || n?.blueprint?.structure === 'door';
        });
        if (nearDoor) continue;

        const rid = idx.roomGrid[key];
        const room = rid > 0 ? idx.rooms.get(rid) : undefined;
        if (room) {
          if (room.kind === 'bedroom' || room.kind === 'barracks' || room.kind === 'prison' || room.kind === 'hospital') {
            continue;
          }
          let openInterior = 0;
          for (const [ox, oy] of offsets) {
            const n = s.tiles[y + oy]?.[x + ox];
            if (n && idx.roomGrid[(y + oy) * s.width + (x + ox)] === rid && !n.structure && !n.blueprint) {
              openInterior++;
            }
          }
          if (openInterior < 2) continue;
        }

        const sameRoomBonus = rid > 0 && benchRoomIds.has(rid) ? -35 : room?.kind === 'workshop' ? -14 : room ? -6 : 0;
        const score = sameRoomBonus + dist * 1.5;
        candidates.push({ x, y, score });
      }
    }
  }

  candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  for (const c of candidates.slice(0, 18)) {
    if (
      canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, c.x, c.y, undefined, { rejectSolidBlueprintNeighbors: true })
    ) {
      return { x: c.x, y: c.y };
    }
  }
  return null;
}

/**
 * Finds 1-3 unpaved exterior tiles directly outside a completed enclosed hall doorway
 * leading toward camp center so completed frontier halls connect visually to town.
 */
function findHallEntryWalkway(
  s: GameState,
  radius: number,
  builder: { x: number; y: number },
  floor: 'wood_floor' | 'stone_floor',
  vetoedKeys: ReadonlySet<string>,
  completedKeys: ReadonlySet<string>
): { key: string; cells: Cell[] } | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const doors = (idx.structureTiles.door ?? []).filter((d) => withinArea(s, d, radius));

  const isEligibleTile = (t: Tile | undefined): t is Tile =>
    Boolean(
      t &&
        free(t) &&
        !paved(t) &&
        t.terrain !== 'rich_soil' &&
        !isTileEnclosed(s, t.x, t.y) &&
        withinArea(s, t, radius) &&
        !s.groundItems.some((g) => Math.floor(g.x) === t.x && Math.floor(g.y) === t.y) &&
        !s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === t.x && Math.floor(p.y) === t.y)
    );

  for (const d of doors) {
    const key = `walkway_${d.x}_${d.y}`;
    if (vetoedKeys.has(key) || completedKeys.has(key)) continue;

    // Identify whether this door belongs to a spacious enclosed hall (area >= 9) or clinic/cellar.
    let hallArea = 0;
    let exterior: Tile | undefined;
    for (const [dx, dy] of offsets) {
      const n = s.tiles[d.y + dy]?.[d.x + dx];
      if (!n) continue;
      const rid = idx.roomGrid[n.y * s.width + n.x];
      if (rid > 0) {
        const room = idx.rooms.get(rid);
        if (room && room.tileCount > hallArea) hallArea = room.tileCount;
      } else if (!exterior && !n.structure && !isTileEnclosed(s, n.x, n.y) && n.terrain !== 'water') {
        exterior = n;
      }
    }
    if (hallArea < 9 || !exterior) continue;
    // Skip if doorway threshold is already paved or blocked.
    if (paved(exterior) || !isEligibleTile(exterior)) continue;

    const path: Tile[] = [exterior];
    const used = new Set<string>([`${exterior.x},${exterior.y}`]);
    let cur = exterior;
    for (let step = 0; step < 2; step++) {
      const curDist = Math.abs(cur.x - home.x) + Math.abs(cur.y - home.y);
      const next = offsets
        .map(([dx, dy]) => s.tiles[cur.y + dy]?.[cur.x + dx])
        .filter((n): n is Tile => {
          if (!n || used.has(`${n.x},${n.y}`)) return false;
          if (Math.abs(n.x - home.x) + Math.abs(n.y - home.y) >= curDist) return false;
          return isEligibleTile(n);
        })
        .sort(
          (a, b) =>
            Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y)
        )[0];
      if (!next) break;
      path.push(next);
      used.add(`${next.x},${next.y}`);
      cur = next;
    }

    if (path.length > 0 && canColonyReach(s, builder.x, builder.y, path[0].x, path[0].y, true)) {
      return {
        key,
        cells: path.map((t) => ({ x: t.x, y: t.y, structure: floor })),
      };
    }
  }
  return null;
}

/** True when the colony already has an enclosed stone-walled storage room with a cooler (<5°C Cold Cellar). */
function hasEnclosedColdCellar(s: GameState, rooms: RoomDynamicsReport[]): boolean {
  const isStoneRoom = (roomId: number) => getRoomTemperature(s, roomId).insulation >= 0.8;
  if (rooms.some((r) => r.dynamicFunction === 'cold_storage' && isStoneRoom(r.roomId))) {
    return true;
  }
  const idx = getColonyIndex(s);
  for (const t of idx.structureTiles.cooler ?? []) {
    if (!t.structure || t.structure.hp <= 0 || t.fire || t.designation === 'deconstruct') continue;
    const rid = idx.roomGrid[t.y * s.width + t.x];
    if (rid > 0 && idx.rooms.get(rid)?.kind === 'storage' && isStoneRoom(rid)) {
      return true;
    }
  }
  return false;
}

/** Finds a safe indoor tile for a Freezer Cooler inside an existing enclosed stone storage cellar. */
function findStoneStorageCoolerSite(
  s: GameState,
  radius: number,
  builder: { x: number; y: number },
  rooms: RoomDynamicsReport[]
): Point | null {
  const idx = getColonyIndex(s);
  const stoneStorageIds = new Set(
    rooms
      .filter(
        (r) =>
          idx.rooms.get(r.roomId)?.kind === 'storage' &&
          r.dynamicFunction !== 'cold_storage' &&
          getRoomTemperature(s, r.roomId).insulation >= 0.8
      )
      .map((r) => r.roomId)
  );
  if (stoneStorageIds.size === 0) return null;

  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const candidates: Array<{ x: number; y: number; score: number }> = [];
  for (let y = 1; y < s.height - 1; y++) {
    for (let x = 1; x < s.width - 1; x++) {
      const rid = idx.roomGrid[y * s.width + x];
      if (!stoneStorageIds.has(rid)) continue;
      const t = s.tiles[y][x];
      if (
        !t ||
        t.structure ||
        t.blueprint ||
        t.fire ||
        t.natural !== 'none' ||
        t.designation !== 'none' ||
        (t.zone !== 'none' && t.zone !== 'stockpile') ||
        !withinArea(s, t, radius)
      ) {
        continue;
      }
      if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
      if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
      const nearDoor = offsets.some(([dx, dy]) => {
        const n = s.tiles[y + dy]?.[x + dx];
        return n?.structure?.type === 'door' || n?.blueprint?.structure === 'door';
      });
      if (nearDoor) continue;
      candidates.push({ x, y, score: Math.hypot(x - home.x, y - home.y) });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  for (const pt of candidates.slice(0, 8)) {
    if (validSite(s, 'cooler', pt, radius) && canColonyReach(s, builder.x, builder.y, pt.x, pt.y, true)) {
      return { x: pt.x, y: pt.y };
    }
  }
  return null;
}

/** 4×4 Stone Cold Cellar: stone walls + door + shelf + cooler + floor (storage room cooling to <5°C / 6.7× shelf life). */
function buildColdCellarCells(site: Point, useStoneFloor: boolean): Cell[] {
  const floor: StructureType = useStoneFloor ? 'stone_floor' : 'wood_floor';
  const result: Cell[] = [];
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 4; dx++) {
      const frame = dx === 0 || dy === 0 || dx === 3 || dy === 3;
      const isDoor = dy === 3 && dx === 1;
      const structure: StructureType = isDoor
        ? 'door'
        : frame
          ? 'stone_wall'
          : dy === 1 && dx === 1
            ? 'shelf'
            : dy === 1 && dx === 2
              ? 'cooler'
              : floor;
      result.push({ x: site.x + dx, y: site.y + dy, structure });
    }
  }
  return result;
}

/** 4×4 Infirmary Clinic room with Med Bed and torch (wood or stone walls). */
function buildClinicRoomCells(site: Point, useStone: boolean): Cell[] {
  const wall: StructureType = useStone ? 'stone_wall' : 'wood_wall';
  const floor: StructureType = useStone ? 'stone_floor' : 'wood_floor';
  return EXPANSION_SHAPES.clinic.cells.map((c) => ({
    x: site.x + c.dx,
    y: site.y + c.dy,
    structure:
      c.structure === 'wood_wall'
        ? wall
        : c.structure === 'wood_floor'
          ? floor
          : c.structure,
  }));
}

/** Target number of indoor storage/armory shelves scaling with colony population. */
export function targetIndoorShelfCount(pop: number): number {
  return Math.max(2, Math.ceil(Math.max(1, pop) / 2));
}

/** True when the colony already has an enclosed Indoor Supply & Armory Depot (enclosed room with shelves + indoor stockpile). */
export function hasIndoorSupplyDepot(s: GameState): boolean {
  const idx = getColonyIndex(s);
  const enclosedShelves = (idx.structureTiles.shelf ?? []).filter(
    (t) => t.structure && t.structure.hp > 0 && !t.fire && t.designation !== 'deconstruct' && isTileEnclosed(s, t.x, t.y)
  );
  if (enclosedShelves.length === 0) return false;
  const enclosedStockpiles = idx.stockpileTiles.filter(
    (t) => t.zone === 'stockpile' && !t.zonePolicy && !t.fire && isTileEnclosed(s, t.x, t.y)
  );
  return enclosedStockpiles.length >= 1 || enclosedShelves.length >= 2;
}

/** 5×4 Enclosed Indoor Supply & Armory Depot (walls + door + wood/stone floor + 2 shelf racks; interior floor designated as indoor stockpile on completion). */
function buildIndoorSupplyDepotCells(site: Point, useStone: boolean): Cell[] {
  const wall: StructureType = useStone ? 'stone_wall' : 'wood_wall';
  const floor: StructureType = useStone ? 'stone_floor' : 'wood_floor';
  const result: Cell[] = [];
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 5; dx++) {
      const frame = dx === 0 || dy === 0 || dx === 4 || dy === 3;
      const isDoor = dy === 3 && dx === 2;
      const structure: StructureType = isDoor
        ? 'door'
        : frame
          ? wall
          : dy === 1 && (dx === 1 || dx === 2)
            ? 'shelf'
            : floor;
      result.push({ x: site.x + dx, y: site.y + dy, structure });
    }
  }
  return result;
}

/** Marks interior floor tiles of a completed Indoor Supply & Armory Depot as indoor stockpile zones. */
function designateIndoorDepotStockpileTiles(s: GameState, orders: Cell[]): void {
  const door = orders.find((c) => c.structure === 'door');
  let changed = false;
  for (const cell of orders) {
    if (cell.structure !== 'wood_floor' && cell.structure !== 'stone_floor') continue;
    // Keep the immediate doorway threshold tile clear if there are other floor tiles.
    if (door && cell.x === door.x && cell.y === door.y - 1) continue;
    const t = s.tiles[cell.y]?.[cell.x];
    if (!t || t.structure || t.zone !== 'none' || !isTileEnclosed(s, t.x, t.y)) continue;
    t.zone = 'stockpile';
    t.zonePolicy = undefined;
    changed = true;
  }
  if (changed) markGridDirty(s);
}

/** Finds an accessible indoor floor/stockpile tile inside an enclosed storage/depot/workshop room for a shelf rack. */
function findIndoorShelfSite(
  s: GameState,
  radius: number,
  builder: { x: number; y: number }
): Point | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const candidates: Array<{ x: number; y: number; score: number }> = [];

  for (let y = 1; y < s.height - 1; y++) {
    for (let x = 1; x < s.width - 1; x++) {
      const rid = idx.roomGrid[y * s.width + x];
      if (rid <= 0) continue;
      const room = idx.rooms.get(rid);
      if (!room || room.tileCount < 4) continue;
      if (
        room.kind === 'bedroom' ||
        room.kind === 'barracks' ||
        room.kind === 'prison' ||
        room.kind === 'hospital' ||
        room.kind === 'dining' ||
        room.kind === 'tavern' ||
        room.kind === 'cafe' ||
        room.kind === 'entertainment'
      ) {
        continue;
      }
      const t = s.tiles[y][x];
      if (
        !t ||
        t.structure ||
        t.blueprint ||
        t.fire ||
        t.natural !== 'none' ||
        t.designation !== 'none' ||
        (t.zone !== 'none' && t.zone !== 'stockpile') ||
        t.zonePolicy ||
        isBlueprintTileAvoided(s, x, y) ||
        !withinArea(s, t, radius)
      ) {
        continue;
      }
      if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
      const nearDoor = offsets.some(([dx, dy]) => {
        const n = s.tiles[y + dy]?.[x + dx];
        return n?.structure?.type === 'door' || n?.blueprint?.structure === 'door';
      });
      if (nearDoor) continue;
      // Prefer rooms already serving as storage/depot, then workshops, keeping empty floor tiles ahead of stockpile tiles.
      const isStorageRoom = room.kind === 'storage';
      const score = (isStorageRoom ? 0 : 12) + (t.zone === 'stockpile' ? 3 : 0) + Math.hypot(x - home.x, y - home.y) * 0.4;
      candidates.push({ x, y, score });
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  for (const c of candidates.slice(0, 12)) {
    if (
      canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, { rejectSolidBlueprintNeighbors: true })
    ) {
      return { x: c.x, y: c.y };
    }
  }
  return null;
}

// ============================================================================
// Wave 47 Track 1 — Growing Stockpiles, 3 Specialized Enclosed Storage Rooms,
// Rich Living Bedroom Furniture & Proactive Resource Designations
// ============================================================================

export const STOCKPILE_EXPAND_MIN_DAY = 8;
export const PROACTIVE_GATHERING_MIN_DAY = 4;

/** Target stockpile tile count scaling smoothly with colony population (`Math.min(42, 16 + pop * 4)`). */
export function targetColonyStockpileTiles(pop: number): number {
  return Math.min(42, 16 + Math.max(1, Math.floor(pop)) * 4);
}

export interface StockpileExpandResult {
  added: number;
  total: number;
  target: number;
}

/**
 * Day 8+ Automatic Stockpile Bay Expansion:
 * Expands `stockpile` tiles neatly up to `Math.min(42, 16 + pop * 4)` in enclosed
 * storage rooms first, then in contiguous outdoor warehouse bays adjacent to existing
 * stockpiles — NEVER overwriting structures, crops, crop plans, doors, paved avenues,
 * rich soil, or player-cleared/minimal single-tile fixtures (Suites 61/105/106/110 safe).
 */
export function expandColonyStockpiles(s: GameState, maxAddPerCall = 6): StockpileExpandResult {
  const idx = getColonyIndex(s);
  const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const target = targetColonyStockpileTiles(residents.length);
  const currentCount = idx.stockpileTiles.length;

  if (
    s.day < STOCKPILE_EXPAND_MIN_DAY ||
    s.gameOver ||
    s.victory ||
    !s.autonomy ||
    !handsFreeActive(s) ||
    s.autopilot?.enabled !== true ||
    s.care?.active?.kind === 'trader'
  ) {
    return { added: 0, total: currentCount, target };
  }
  const c = idx.structureCounts;
  if (
    !goalDelegated(s, 'dorm') ||
    !goalDelegated(s, 'table') ||
    residents.length < 2 ||
    idx.shelteredBeds < residents.length ||
    !(c.table ?? 0) ||
    !(c.research_bench ?? 0) ||
    unsafeForCivilization(s) ||
    milestoneYieldActive(s)
  ) {
    return { added: 0, total: currentCount, target };
  }
  // Protect minimal 1-tile player/test stockpile fixtures (Suites 105/106/110) until a real colony bay or depot exists.
  if (currentCount < 2 && !hasIndoorSupplyDepot(s)) {
    return { added: 0, total: currentCount, target };
  }
  if (currentCount >= target) {
    return { added: 0, total: currentCount, target };
  }

  const pol = s.autonomy.policy;
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const walkOrigin = resolveWalkableCampOrigin(s, home);
  let added = 0;

  // Priority 1: Fill open non-doorway floor tiles inside enclosed storage/cellar/warehouse rooms first,
  // reserving 1 free tile inside uncooled insulated stone cellars so a Freezer Cooler can still be installed.
  const roomHasCooler = new Set<number>();
  for (const ct of idx.structureTiles.cooler ?? []) {
    const crid = idx.roomGrid[ct.y * s.width + ct.x];
    if (crid > 0) roomHasCooler.add(crid);
  }
  for (const bp of idx.blueprints) {
    if (bp.blueprint?.structure === 'cooler') {
      const crid = idx.roomGrid[bp.y * s.width + bp.x];
      if (crid > 0) roomHasCooler.add(crid);
    }
  }
  const indoorByRoom = new Map<number, Array<{ t: Tile; score: number }>>();
  for (let y = 1; y < s.height - 1; y++) {
    for (let x = 1; x < s.width - 1; x++) {
      const rid = idx.roomGrid[y * s.width + x];
      if (rid <= 0) continue;
      const room = idx.rooms.get(rid);
      if (!room || room.kind !== 'storage') continue;
      const t = s.tiles[y][x];
      if (
        !t ||
        t.structure ||
        t.blueprint ||
        t.zone !== 'none' ||
        t.zonePolicy ||
        t.cropPlan ||
        t.crop ||
        t.natural !== 'none' ||
        t.designation !== 'none' ||
        t.terrain === 'water' ||
        (t.fire ?? 0) > 0 ||
        !withinArea(s, t, pol.radius)
      ) {
        continue;
      }
      const nearDoor = offsets.some(([dx, dy]) => {
        const n = s.tiles[y + dy]?.[x + dx];
        return n?.structure?.type === 'door' || n?.blueprint?.structure === 'door';
      });
      if (nearDoor) continue;
      if (walkOrigin && !canColonyReach(s, walkOrigin.x, walkOrigin.y, x, y, false)) continue;
      const list = indoorByRoom.get(rid) ?? [];
      list.push({ t, score: Math.hypot(x - home.x, y - home.y) });
      indoorByRoom.set(rid, list);
    }
  }
  const indoorCandidates: Array<{ t: Tile; score: number }> = [];
  for (const [rid, list] of indoorByRoom.entries()) {
    list.sort((a, b) => a.score - b.score || a.t.y - b.t.y || a.t.x - b.t.x);
    const reserveCoolerSlot = !roomHasCooler.has(rid) && getRoomTemperature(s, rid).insulation >= 0.8;
    const usable = reserveCoolerSlot ? list.slice(0, Math.max(0, list.length - 1)) : list;
    indoorCandidates.push(...usable);
  }
  indoorCandidates.sort((a, b) => a.score - b.score || a.t.y - b.t.y || a.t.x - b.t.x);
  for (const cand of indoorCandidates) {
    if (added >= maxAddPerCall || currentCount + added >= target) break;
    cand.t.zone = 'stockpile';
    cand.t.zonePolicy = undefined;
    added++;
  }

  // Priority 2: Expand neatly in contiguous rectangular exterior warehouse bays adjacent to existing stockpiles.
  const isSafeExteriorBayTile = (t: Tile | undefined): t is Tile => {
    if (!t) return false;
    if (t.x < 2 || t.y < 2 || t.x >= s.width - 2 || t.y >= s.height - 2) return false;
    if (
      t.structure ||
      t.blueprint ||
      t.zone !== 'none' ||
      t.zonePolicy ||
      t.cropPlan ||
      t.crop ||
      t.natural !== 'none' ||
      t.designation !== 'none' ||
      t.terrain === 'water' ||
      t.terrain === 'rich_soil' ||
      paved(t) ||
      (t.fire ?? 0) > 0 ||
      isTileEnclosed(s, t.x, t.y) ||
      !withinArea(s, t, pol.radius)
    ) {
      return false;
    }
    const nearSensitive = offsets.some(([dx, dy]) => {
      const n = s.tiles[t.y + dy]?.[t.x + dx];
      const st = n?.structure?.type ?? n?.blueprint?.structure;
      return st === 'door' || st === 'table' || st === 'bed' || st === 'med_bed' || n?.zone === 'grow';
    });
    if (nearSensitive) return false;
    if (walkOrigin && !canColonyReach(s, walkOrigin.x, walkOrigin.y, t.x, t.y, false)) return false;
    return true;
  };

  const exteriorStockTiles = idx.stockpileTiles.filter((t) => !isTileEnclosed(s, t.x, t.y));
  const baySeeds = exteriorStockTiles.slice();
  const seenBay = new Set<number>(baySeeds.map((t) => t.y * s.width + t.x));

  while (added < maxAddPerCall && currentCount + added < target && baySeeds.length > 0) {
    let bestTile: Tile | null = null;
    let bestScore = Infinity;

    for (const seed of baySeeds) {
      for (const [dx, dy] of offsets) {
        const nx = seed.x + dx;
        const ny = seed.y + dy;
        const key = ny * s.width + nx;
        if (seenBay.has(key)) continue;
        const nt = s.tiles[ny]?.[nx];
        if (!isSafeExteriorBayTile(nt)) continue;

        let stockNeighbors = 0;
        for (const [ox, oy] of offsets) {
          const adj = s.tiles[ny + oy]?.[nx + ox];
          if (adj?.zone === 'stockpile' && !adj.zonePolicy && !isTileEnclosed(s, adj.x, adj.y)) {
            stockNeighbors++;
          }
        }
        const dist = Math.hypot(nx - home.x, ny - home.y);
        // Strongly prefer filling rectangular corners (>=2 stock neighbors) to form neat warehouse bays!
        const score = -stockNeighbors * 12 + dist * 0.6;
        if (
          score < bestScore ||
          (score === bestScore && bestTile && (ny < bestTile.y || (ny === bestTile.y && nx < bestTile.x)))
        ) {
          bestScore = score;
          bestTile = nt;
        }
      }
    }

    if (!bestTile) break;
    bestTile.zone = 'stockpile';
    bestTile.zonePolicy = undefined;
    seenBay.add(bestTile.y * s.width + bestTile.x);
    baySeeds.push(bestTile);
    added++;
  }

  // Priority 3: If the original stockpile bay is boxed in by buildings/trees/crops, open a tidy
  // secondary rectangular warehouse bay (3x2 or 2x2) on open flat grass near camp within work radius.
  if (added < maxAddPerCall && currentCount + added < target) {
    const maxR = Math.min(pol.radius, 16);
    const bayShapes: ReadonlyArray<readonly [number, number]> = [
      [3, 2],
      [2, 2],
    ];
    let openedBay = false;
    for (const [bw, bh] of bayShapes) {
      if (openedBay) break;
      let bestOrigin: { x: number; y: number; dist: number } | null = null;
      for (let y = Math.max(2, home.y - maxR); y <= Math.min(s.height - bh - 2, home.y + maxR - bh); y++) {
        for (let x = Math.max(2, home.x - maxR); x <= Math.min(s.width - bw - 2, home.x + maxR - bw); x++) {
          const dist = Math.hypot(x + bw * 0.5 - home.x, y + bh * 0.5 - home.y);
          if (dist < 3.5 || dist > maxR) continue;
          let allClear = true;
          for (let dy = 0; dy < bh && allClear; dy++) {
            for (let dx = 0; dx < bw; dx++) {
              if (!isSafeExteriorBayTile(s.tiles[y + dy]?.[x + dx])) {
                allClear = false;
                break;
              }
            }
          }
          if (!allClear) continue;
          if (!bestOrigin || dist < bestOrigin.dist) {
            bestOrigin = { x, y, dist };
          }
        }
      }
      if (bestOrigin) {
        for (let dy = 0; dy < bh && added < maxAddPerCall && currentCount + added < target; dy++) {
          for (let dx = 0; dx < bw && added < maxAddPerCall && currentCount + added < target; dx++) {
            const tile = s.tiles[bestOrigin.y + dy]?.[bestOrigin.x + dx];
            if (!tile) continue;
            tile.zone = 'stockpile';
            tile.zonePolicy = undefined;
            added++;
          }
        }
        openedBay = true;
      }
    }
  }

  if (added > 0) {
    markGridDirty(s);
  }
  return { added, total: currentCount + added, target };
}

/** 1. Granary & Cold Storage (5×4 enclosed room + cooler + 2 shelves + indoor stockpile floor). */
function buildGranaryColdStorageCells(
  site: Point,
  useStone: boolean,
  includeCooler: boolean
): Cell[] {
  const wall: StructureType = useStone ? 'stone_wall' : 'wood_wall';
  const floor: StructureType = useStone ? 'stone_floor' : 'wood_floor';
  const result: Cell[] = [];
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 5; dx++) {
      const frame = dx === 0 || dy === 0 || dx === 4 || dy === 3;
      const isDoor = dy === 3 && dx === 2;
      const structure: StructureType = isDoor
        ? 'door'
        : frame
          ? wall
          : dy === 1 && dx === 1
            ? 'shelf'
            : dy === 1 && dx === 3
              ? includeCooler
                ? 'cooler'
                : 'shelf'
              : floor;
      result.push({ x: site.x + dx, y: site.y + dy, structure });
    }
  }
  return result;
}

/** 2. Armory & Wardrobe Vault (5×4 enclosed room + 3 shelf racks + torch + indoor stockpile floor). */
function buildArmoryWardrobeVaultCells(site: Point, useStone: boolean): Cell[] {
  const wall: StructureType = useStone ? 'stone_wall' : 'wood_wall';
  const floor: StructureType = useStone ? 'stone_floor' : 'wood_floor';
  const result: Cell[] = [];
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 5; dx++) {
      const frame = dx === 0 || dy === 0 || dx === 4 || dy === 3;
      const isDoor = dy === 3 && dx === 2;
      const structure: StructureType = isDoor
        ? 'door'
        : frame
          ? wall
          : dy === 1 && (dx === 1 || dx === 2 || dx === 3)
            ? 'shelf'
            : dy === 2 && dx === 1
              ? 'torch'
              : floor;
      result.push({ x: site.x + dx, y: site.y + dy, structure });
    }
  }
  return result;
}

/** 3. Materials Warehouse (6×5 enclosed hall + 2 shelves + torch + generous indoor stockpile bay). */
function buildMaterialsWarehouseCells(site: Point, useStone: boolean): Cell[] {
  const wall: StructureType = useStone ? 'stone_wall' : 'wood_wall';
  const floor: StructureType = useStone ? 'stone_floor' : 'wood_floor';
  const result: Cell[] = [];
  for (let dy = 0; dy < 5; dy++) {
    for (let dx = 0; dx < 6; dx++) {
      const frame = dx === 0 || dy === 0 || dx === 5 || dy === 4;
      const isDoor = dy === 4 && dx === 2;
      const structure: StructureType = isDoor
        ? 'door'
        : frame
          ? wall
          : dy === 1 && (dx === 1 || dx === 4)
            ? 'shelf'
            : dy === 1 && dx === 2
              ? 'torch'
              : floor;
      result.push({ x: site.x + dx, y: site.y + dy, structure });
    }
  }
  return result;
}

/** Compact 5×4 Materials Warehouse fallback when mature city avenues & buildings leave no 6×5 plot inside radius. */
function buildCompactMaterialsWarehouseCells(site: Point, useStone: boolean): Cell[] {
  const wall: StructureType = useStone ? 'stone_wall' : 'wood_wall';
  const floor: StructureType = useStone ? 'stone_floor' : 'wood_floor';
  const result: Cell[] = [];
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 5; dx++) {
      const frame = dx === 0 || dy === 0 || dx === 4 || dy === 3;
      const isDoor = dy === 3 && dx === 2;
      const structure: StructureType = isDoor
        ? 'door'
        : frame
          ? wall
          : dy === 1 && dx === 1
            ? 'shelf'
            : dy === 1 && dx === 3
              ? 'torch'
              : floor;
      result.push({ x: site.x + dx, y: site.y + dy, structure });
    }
  }
  return result;
}

export function hasGranaryColdStorage(s: GameState, rooms: RoomDynamicsReport[]): boolean {
  const ledger = civLedgers.get(s);
  if (ledger?.completedKeys.has('granary_cold_storage')) return true;
  if (hasEnclosedColdCellar(s, rooms)) {
    const idx = getColonyIndex(s);
    const hasIndoorStock = idx.stockpileTiles.some((t) => isTileEnclosed(s, t.x, t.y));
    if (hasIndoorStock) return true;
  }
  return false;
}

export function hasArmoryWardrobeVault(s: GameState): boolean {
  const ledger = civLedgers.get(s);
  if (ledger?.completedKeys.has('armory_wardrobe_vault')) return true;
  const idx = getColonyIndex(s);
  const shelvesByRoom = new Map<number, number>();
  for (const t of idx.structureTiles.shelf ?? []) {
    if (!t.structure || t.structure.hp <= 0 || t.fire || t.designation === 'deconstruct') continue;
    const rid = idx.roomGrid[t.y * s.width + t.x];
    if (rid > 0) shelvesByRoom.set(rid, (shelvesByRoom.get(rid) ?? 0) + 1);
  }
  for (const count of shelvesByRoom.values()) {
    if (count >= 3) return true;
  }
  return false;
}

export function hasMaterialsWarehouse(s: GameState): boolean {
  const ledger = civLedgers.get(s);
  if (ledger?.completedKeys.has('materials_warehouse')) return true;
  const idx = getColonyIndex(s);
  const stockByRoom = new Map<number, number>();
  for (const t of idx.stockpileTiles) {
    const rid = idx.roomGrid[t.y * s.width + t.x];
    if (rid > 0) stockByRoom.set(rid, (stockByRoom.get(rid) ?? 0) + 1);
  }
  for (const [rid, count] of stockByRoom.entries()) {
    const room = idx.rooms.get(rid);
    if (room && room.tileCount >= 9 && count >= 5) return true;
  }
  return false;
}

// ============================================================================
// Wave 48 Track 2 — Indoor Children's Schoolhouse & Playroom + Alien Facility Auto-Builder
// ============================================================================

export const CHILDREN_SCHOOLHOUSE_MIN_DAY = 6;
export const MASTERPLAN_AVENUE_PAVING_MIN_DAY = 12;
export const ALIEN_FACILITY_AUTO_MIN_DAY = 14;

function roleForExpansionKind(kind: ExpansionRoomKind): MasterplanDistrictId {
  if (kind === 'production_hall') return 'industrial_xeno';
  if (
    kind === 'tavern_hall' ||
    kind === 'hearth_cafe_hall' ||
    kind === 'entertainment_hall' ||
    kind === 'town_hall' ||
    kind === 'clinic'
  ) {
    return 'civic_square';
  }
  return 'residential_row';
}

/**
 * Enclosed 5x4 Indoor Children's Nursery, Schoolhouse & Playroom:
 * - South door at (2, 3) opening directly onto the 2-tile Masterplan Avenue
 * - Interior back row: shelf (books & toys), school_desk (study desk), table (crafts & play)
 * - Interior front row: lamp or torch + 2 open floor tiles (unobstructed playroom rug & doorway)
 */
export function buildChildrenSchoolhouseCells(
  site: Point,
  useStone: boolean,
  useLamp: boolean
): Cell[] {
  const wall: StructureType = useStone ? 'stone_wall' : 'wood_wall';
  const floor: StructureType = useStone ? 'stone_floor' : 'wood_floor';
  const light: StructureType = useLamp ? 'lamp' : 'torch';
  const result: Cell[] = [];
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 5; dx++) {
      const frame = dx === 0 || dy === 0 || dx === 4 || dy === 3;
      const isDoor = dy === 3 && dx === 2;
      let structure: StructureType;
      if (isDoor) structure = 'door';
      else if (frame) structure = wall;
      else if (dy === 1 && dx === 1) structure = 'shelf';
      else if (dy === 1 && dx === 2) structure = 'school_desk';
      else if (dy === 1 && dx === 3) structure = 'table';
      else if (dy === 2 && dx === 1) structure = light;
      else structure = floor;
      result.push({ x: site.x + dx, y: site.y + dy, structure });
    }
  }
  return result;
}

/**
 * Compact 4x4 Enclosed Indoor Children's Schoolhouse fallback for crowded/rocky terrain:
 * - South door at (1, 3) aligned with findSpaciousHallPlot doorDx = Math.floor((4 - 1) / 2) = 1
 * - Interior back row: school_desk + lamp/torch
 * - Interior front row: 2 open floor tiles keeping doorway & study desk unobstructed
 */
export function buildCompactChildrenSchoolhouseCells(
  site: Point,
  useStone: boolean,
  useLamp: boolean
): Cell[] {
  const wall: StructureType = useStone ? 'stone_wall' : 'wood_wall';
  const floor: StructureType = useStone ? 'stone_floor' : 'wood_floor';
  const light: StructureType = useLamp ? 'lamp' : 'torch';
  const result: Cell[] = [];
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 4; dx++) {
      const frame = dx === 0 || dy === 0 || dx === 3 || dy === 3;
      const isDoor = dy === 3 && dx === 1;
      let structure: StructureType;
      if (isDoor) structure = 'door';
      else if (frame) structure = wall;
      else if (dy === 1 && dx === 1) structure = 'school_desk';
      else if (dy === 1 && dx === 2) structure = light;
      else structure = floor;
      result.push({ x: site.x + dx, y: site.y + dy, structure });
    }
  }
  return result;
}

export function hasChildrenSchoolhouse(s: GameState): boolean {
  const ledger = civLedgers.get(s);
  if (
    ledger?.completedKeys.has('children_schoolhouse') ||
    ledger?.completedKeys.has('children_schoolhouse_desk')
  ) {
    return true;
  }
  const idx = getColonyIndex(s);
  for (const t of idx.structureTiles.school_desk ?? []) {
    if (
      t.structure &&
      t.structure.hp > 0 &&
      !t.fire &&
      t.designation !== 'deconstruct' &&
      isTileEnclosed(s, t.x, t.y)
    ) {
      return true;
    }
  }
  return false;
}

export interface AlienAscensionReadinessSnapshot {
  hasAccess: boolean;
  totalSalvage: number;
  unlockedCount: number;
  activeDecoding: boolean;
}

/**
 * Pure read-only passive reader for Alien Salvage & decoded blueprints stored under
 * `state.livingExpansion?.alienAscension` (or `wave46AlienAscension` / `wave45AlienAscension`)
 * as well as World #2+ Exoplanet carried Alien Blueprints under
 * `state.livingExpansion?.exoplanetCarryover?.decodedBlueprints` or `state.livingExpansion?.alienTech?.decodedBlueprints`.
 */
export function hasAlienSalvageOrTechUnlocked(s: GameState): AlienAscensionReadinessSnapshot {
  const rec = s as unknown as {
    livingExpansion?: {
      alienAscension?: unknown;
      exoplanetCarryover?: {
        decodedBlueprints?: unknown;
        carriedAlienBlueprints?: unknown;
        unlockedBlueprints?: unknown;
      };
      alienTech?: {
        decodedBlueprints?: unknown;
        carriedAlienBlueprints?: unknown;
        unlockedBlueprints?: unknown;
      };
    };
    wave46AlienAscension?: unknown;
    wave45AlienAscension?: unknown;
    alienAscension?: unknown;
  };

  const carriedSet = new Set<string>();
  const collectCarried = (container: unknown): void => {
    if (!container || typeof container !== 'object') return;
    const obj = container as Record<string, unknown>;
    for (const field of ['decodedBlueprints', 'carriedAlienBlueprints', 'unlockedBlueprints']) {
      const arr = obj[field];
      if (!Array.isArray(arr)) continue;
      for (const item of arr) {
        if (typeof item === 'string' && item.trim().length > 0) {
          carriedSet.add(item.trim().toLowerCase());
        }
      }
    }
  };
  collectCarried(rec.livingExpansion?.exoplanetCarryover);
  collectCarried(rec.livingExpansion?.alienTech);
  const carryoverUnlockedCount = carriedSet.size;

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
  if (!raw || typeof raw !== 'object') {
    return {
      hasAccess: carryoverUnlockedCount > 0,
      totalSalvage: 0,
      unlockedCount: carryoverUnlockedCount,
      activeDecoding: false,
    };
  }

  let obj = raw as Record<string, unknown>;
  if (obj.unlocked === false || obj.active === false) {
    return {
      hasAccess: carryoverUnlockedCount > 0,
      totalSalvage: 0,
      unlockedCount: carryoverUnlockedCount,
      activeDecoding: false,
    };
  }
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

  let totalSalvage = 0;
  if (Array.isArray(obj.sv)) {
    for (const v of obj.sv) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) totalSalvage += Math.floor(v);
    }
  } else if (obj.salvage && typeof obj.salvage === 'object') {
    for (const v of Object.values(obj.salvage as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) totalSalvage += Math.floor(v);
    }
  }

  let ascensionUnlockedCount = 0;
  if (Array.isArray(obj.unlockedTechs)) ascensionUnlockedCount += obj.unlockedTechs.length;
  else if (Array.isArray(obj.unlockedBlueprints)) ascensionUnlockedCount += obj.unlockedBlueprints.length;
  else if (Array.isArray(obj.decodedTechs)) ascensionUnlockedCount += obj.decodedTechs.length;
  else if (Array.isArray(obj.decodedBlueprints)) ascensionUnlockedCount += obj.decodedBlueprints.length;
  else if (Array.isArray(obj.u)) ascensionUnlockedCount += obj.u.length;

  const unlockedCount = Math.max(ascensionUnlockedCount, carryoverUnlockedCount);
  const activeDecoding = Boolean(obj.activeDecoding || obj.ad);
  const raidsDiscovered =
    typeof obj.totalRaidsDiscovered === 'number'
      ? obj.totalRaidsDiscovered
      : Array.isArray(obj.st) && typeof obj.st[0] === 'number'
        ? obj.st[0]
        : 0;

  return {
    hasAccess: totalSalvage > 0 || unlockedCount > 0 || activeDecoding || raidsDiscovered > 0,
    totalSalvage,
    unlockedCount,
    activeDecoding,
  };
}

/**
 * Finds an accessible, non-avenue tile inside the designated Masterplan district
 * (`industrial_xeno` or `civic_square`) for a physical Alien Production/Power/Civic facility.
 * Prefers indoor enclosed workshop/civic tiles inside the matching district first, then clean
 * non-avenue pads inside the district block with >= 2 reachable walkable cardinal neighbors.
 */
function findMasterplanFacilitySite(
  s: GameState,
  structure: StructureType,
  role: MasterplanDistrictId,
  radius: number,
  builder: { x: number; y: number },
  preferIndoors: boolean
): Point | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const masterplan = computeCityMasterplan(s);
  const solid = !STRUCTURES[structure].walkable;

  // 1. Prefer spacious indoor tiles in rooms located inside the target Masterplan district
  if (preferIndoors) {
    const indoorCandidates: Array<{ x: number; y: number; score: number }> = [];
    for (let y = 1; y < s.height - 1; y++) {
      for (let x = 1; x < s.width - 1; x++) {
        const rid = idx.roomGrid[y * s.width + x];
        if (rid <= 0) continue;
        const room = idx.rooms.get(rid);
        if (!room || room.tileCount < 6) continue;
        if (room.kind === 'bedroom' || room.kind === 'barracks' || room.kind === 'prison' || room.kind === 'hospital') {
          continue;
        }
        if (isMasterplanAvenueTile(masterplan, x, y)) continue;
        const t = s.tiles[y]?.[x];
        if (
          !t ||
          t.structure ||
          t.blueprint ||
          t.fire ||
          t.natural !== 'none' ||
          t.designation !== 'none' ||
          t.zone !== 'none' ||
          isBlueprintTileAvoided(s, x, y) ||
          !withinArea(s, t, radius)
        ) {
          continue;
        }
        if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
        if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
        const nearDoor = offsets.some(([dx, dy]) => {
          const n = s.tiles[y + dy]?.[x + dx];
          return n?.structure?.type === 'door' || n?.blueprint?.structure === 'door';
        });
        if (nearDoor) continue;

        let openNeighbors = 0;
        for (const [dx, dy] of offsets) {
          const n = s.tiles[y + dy]?.[x + dx];
          if (n && idx.roomGrid[(y + dy) * s.width + (x + dx)] === rid && !n.structure && !n.blueprint) {
            openNeighbors++;
          }
        }
        if (solid && openNeighbors < 2) continue;

        if (!isTileInMasterplanDistrict(masterplan, role, x, y)) continue;
        const preferredKind =
          role === 'industrial_xeno'
            ? room.kind === 'workshop' || room.kind === 'lab'
            : room.kind === 'tavern' || room.kind === 'cafe' || room.kind === 'entertainment' || room.kind === 'dining';
        const dist = Math.hypot(x - home.x, y - home.y);
        const score = (preferredKind ? -15 : 10) + dist * 0.5;
        indoorCandidates.push({ x, y, score });
      }
    }
    indoorCandidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
    for (const c of indoorCandidates.slice(0, 12)) {
      if (
        canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
        hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, { minOpen: 2, rejectSolidBlueprintNeighbors: true })
      ) {
        return { x: c.x, y: c.y };
      }
    }
  }

  // 2. Clean exterior pad strictly inside the target Masterplan district block (never overlapping 2-tile avenues!)
  const district = masterplan.districts[role];
  const exteriorCandidates: Array<{ x: number; y: number; score: number }> = [];
  for (const rect of district.rects) {
    for (let y = rect.y; y < rect.y + rect.height; y++) {
      for (let x = rect.x; x < rect.x + rect.width; x++) {
        if (isMasterplanAvenueTile(masterplan, x, y)) continue;
        const t = s.tiles[y]?.[x];
        if (
          !t ||
          !free(t) ||
          t.terrain === 'rich_soil' ||
          paved(t) ||
          isTileEnclosed(s, x, y) ||
          isBlueprintTileAvoided(s, x, y) ||
          !withinArea(s, t, radius)
        ) {
          continue;
        }
        if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
        if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
        const nearBlocker = offsets.some(([dx, dy]) => {
          const n = s.tiles[y + dy]?.[x + dx];
          const st = n?.structure?.type ?? n?.blueprint?.structure;
          return st === 'door' || st === 'table' || st === 'sewing_table';
        });
        if (nearBlocker) continue;
        const mpScore = scoreMasterplanPlot(masterplan, role, x, y, 1, 1);
        const dist = Math.hypot(x - home.x, y - home.y);
        exteriorCandidates.push({ x, y, score: dist - mpScore * 0.6 });
      }
    }
  }
  exteriorCandidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  for (const c of exteriorCandidates.slice(0, 20)) {
    if (
      canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, {
        minOpen: solid ? 2 : 1,
        rejectSolidBlueprintNeighbors: true,
      })
    ) {
      return { x: c.x, y: c.y };
    }
  }

  // 3. Crowded-map fallback: clean non-avenue exterior pad nearest the target district center within policy radius
  const fallbackR = Math.min(radius, 22);
  const fallbackCandidates: Array<{ x: number; y: number; score: number }> = [];
  for (let y = Math.max(2, home.y - fallbackR); y <= Math.min(s.height - 3, home.y + fallbackR); y++) {
    for (let x = Math.max(2, home.x - fallbackR); x <= Math.min(s.width - 3, home.x + fallbackR); x++) {
      if (isMasterplanAvenueTile(masterplan, x, y)) continue;
      if (isTileInMasterplanDistrict(masterplan, role, x, y)) continue; // already checked in Step 2
      const t = s.tiles[y]?.[x];
      if (
        !t ||
        !free(t) ||
        t.terrain === 'rich_soil' ||
        paved(t) ||
        isTileEnclosed(s, x, y) ||
        isBlueprintTileAvoided(s, x, y) ||
        !withinArea(s, t, radius)
      ) {
        continue;
      }
      if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
      if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
      const nearBlocker = offsets.some(([dx, dy]) => {
        const n = s.tiles[y + dy]?.[x + dx];
        const st = n?.structure?.type ?? n?.blueprint?.structure;
        return st === 'door' || st === 'table' || st === 'sewing_table';
      });
      if (nearBlocker) continue;
      const distToDistrict = Math.hypot(x - district.center.x, y - district.center.y);
      fallbackCandidates.push({ x, y, score: distToDistrict });
    }
  }
  fallbackCandidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  for (const c of fallbackCandidates.slice(0, 16)) {
    if (
      canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, {
        minOpen: solid ? 2 : 1,
        rejectSolidBlueprintNeighbors: true,
      })
    ) {
      return { x: c.x, y: c.y };
    }
  }

  // 4. Paved-courtyard fallback: allow clean non-avenue paved exterior pads (wood_floor/stone_floor)
  //    nearest the target district when enclosed workshops and unpaved ground are fully occupied.
  const pavedCandidates: Array<{ x: number; y: number; score: number }> = [];
  for (let y = Math.max(2, home.y - fallbackR); y <= Math.min(s.height - 3, home.y + fallbackR); y++) {
    for (let x = Math.max(2, home.x - fallbackR); x <= Math.min(s.width - 3, home.x + fallbackR); x++) {
      if (isMasterplanAvenueTile(masterplan, x, y)) continue;
      const t = s.tiles[y]?.[x];
      if (
        !t ||
        !free(t) ||
        !paved(t) ||
        isTileEnclosed(s, x, y) ||
        isBlueprintTileAvoided(s, x, y) ||
        !withinArea(s, t, radius)
      ) {
        continue;
      }
      if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
      if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
      const nearBlocker = offsets.some(([dx, dy]) => {
        const n = s.tiles[y + dy]?.[x + dx];
        const st = n?.structure?.type ?? n?.blueprint?.structure;
        return st === 'door' || st === 'table' || st === 'sewing_table';
      });
      if (nearBlocker) continue;
      const inDistrictBonus = isTileInMasterplanDistrict(masterplan, role, x, y) ? -12 : 0;
      const distToDistrict = Math.hypot(x - district.center.x, y - district.center.y);
      pavedCandidates.push({ x, y, score: distToDistrict + inDistrictBonus });
    }
  }
  pavedCandidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  for (const c of pavedCandidates.slice(0, 16)) {
    if (
      canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, {
        minOpen: solid ? 2 : 1,
        rejectSolidBlueprintNeighbors: true,
      })
    ) {
      return { x: c.x, y: c.y };
    }
  }

  return null;
}

/**
 * Finds a safe, open outdoor courtyard tile inside the `children_schoolhouse` district
 * for an adjacent outdoor play area (horseshoe_pin) without blocking doors or avenues.
 */
function findSchoolhousePlayYardSite(
  s: GameState,
  radius: number,
  builder: { x: number; y: number }
): Point | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const masterplan = computeCityMasterplan(s);
  const rect = masterplan.districts.children_schoolhouse.bounds;
  const candidates: Array<{ x: number; y: number; score: number }> = [];

  const seen = new Set<string>();
  const tryCollect = (x: number, y: number, bonus: number) => {
    const key = `${x},${y}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (x < 2 || y < 2 || x >= s.width - 2 || y >= s.height - 2) return;
    if (isMasterplanAvenueTile(masterplan, x, y)) return;
    const t = s.tiles[y]?.[x];
    if (
      !t ||
      !free(t) ||
      t.terrain === 'rich_soil' ||
      paved(t) ||
      isTileEnclosed(s, x, y) ||
      isBlueprintTileAvoided(s, x, y) ||
      !withinArea(s, t, radius)
    ) {
      return;
    }
    const nearDoor = offsets.some(([dx, dy]) => {
      const n = s.tiles[y + dy]?.[x + dx];
      return n?.structure?.type === 'door' || n?.blueprint?.structure === 'door';
    });
    if (nearDoor) return;
    const dist = Math.hypot(x - home.x, y - home.y);
    candidates.push({ x, y, score: dist - bonus });
  };

  for (let y = rect.y; y < rect.y + rect.height; y++) {
    for (let x = rect.x; x < rect.x + rect.width; x++) {
      tryCollect(x, y, 25);
    }
  }
  const desk = idx.structureTiles.school_desk?.[0];
  if (desk) {
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        tryCollect(desk.x + dx, desk.y + dy, 10 - Math.hypot(dx, dy));
      }
    }
  }
  candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  for (const c of candidates.slice(0, 18)) {
    if (
      canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, { minOpen: 2, rejectSolidBlueprintNeighbors: true })
    ) {
      return { x: c.x, y: c.y };
    }
  }
  return null;
}

export interface BedroomFurnishingPlan {
  key: string;
  structure: StructureType;
  site: Point;
  label: string;
  why: string;
}

/**
 * Day 10+ Rich Living Bedroom Furniture Planner:
 * Scans enclosed bedrooms & living shelters for missing paid real-cost furniture
 * (`lamp`/`torch`, `shelf`, `table`, `heater`/`cooler`, plus `end_table`/`dresser` if defined in STRUCTURES).
 */
export function findBedroomFurnishingPlan(
  s: GameState,
  radius: number,
  builder: { x: number; y: number },
  power: { generated: number; demand: number; powered: boolean },
  woodReserve: number,
  steelReserve: number,
  steelShield: number,
  vetoedKeys: ReadonlySet<string>
): BedroomFurnishingPlan | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const c = idx.structureCounts;
  const hasPowerGrid =
    Boolean(s.research.unlocked.electricity) &&
    (c.solar_panel ?? 0) >= 1 &&
    (c.battery ?? 0) >= 1 &&
    power.powered;
  const powerHeadroom = Math.max(
    power.generated - power.demand,
    420 * (c.solar_panel ?? 0) - power.demand
  );
  const ambientTemp = getAmbientTemperature(s);
  const needsHeat = s.biome === 'tundra' || s.season === 'winter' || s.season === 'autumn' || ambientTemp <= 14;
  const needsCool = s.biome === 'desert' || s.season === 'summer' || ambientTemp >= 28;
  const hasEndTableDef = 'end_table' in STRUCTURES;
  const hasDresserDef = 'dresser' in STRUCTURES;

  const livingRooms = Array.from(idx.rooms.values())
    .filter((r) => (r.kind === 'bedroom' || r.kind === 'barracks') && r.tileCount >= 4)
    .sort((a, b) => a.id - b.id);

  for (const room of livingRooms) {
    let hasLight = false;
    let hasShelf = false;
    let hasTable = false;
    let hasHeater = false;
    let hasCooler = false;
    let hasEndTable = false;
    let hasDresser = false;
    const openFloorTiles: Tile[] = [];

    for (let y = 1; y < s.height - 1; y++) {
      for (let x = 1; x < s.width - 1; x++) {
        if (idx.roomGrid[y * s.width + x] !== room.id) continue;
        const t = s.tiles[y][x];
        const st = t.structure?.type ?? t.blueprint?.structure;
        if (st === 'torch' || st === 'lamp') hasLight = true;
        else if (st === 'shelf') hasShelf = true;
        else if (st === 'table') hasTable = true;
        else if (st === 'heater') hasHeater = true;
        else if (st === 'cooler') hasCooler = true;
        else if (hasEndTableDef && (st as string) === 'end_table') hasEndTable = true;
        else if (hasDresserDef && (st as string) === 'dresser') hasDresser = true;

        if (
          !t.structure &&
          !t.blueprint &&
          !t.fire &&
          t.natural === 'none' &&
          t.designation === 'none' &&
          t.zone === 'none' &&
          !t.zonePolicy &&
          !isBlueprintTileAvoided(s, x, y) &&
          withinArea(s, t, radius) &&
          !s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)
        ) {
          const nearDoor = offsets.some(([dx, dy]) => {
            const n = s.tiles[y + dy]?.[x + dx];
            return n?.structure?.type === 'door' || n?.blueprint?.structure === 'door';
          });
          if (!nearDoor) {
            openFloorTiles.push(t);
          }
        }
      }
    }

    if (openFloorTiles.length === 0) continue;

    const pickRoomTile = (solid: boolean): Point | null => {
      for (const t of openFloorTiles) {
        if (solid) {
          let openAdj = 0;
          for (const [dx, dy] of offsets) {
            const nt = s.tiles[t.y + dy]?.[t.x + dx];
            if (nt && idx.roomGrid[(t.y + dy) * s.width + (t.x + dx)] === room.id && !nt.structure && !nt.blueprint) {
              openAdj++;
            }
          }
          if (openAdj < 2) continue;
        }
        if (
          canColonyReach(s, builder.x, builder.y, t.x, t.y, true) &&
          hasReachableWalkableCardinalNeighbor(s, t.x, t.y, home, { rejectSolidBlueprintNeighbors: true })
        ) {
          return { x: t.x, y: t.y };
        }
      }
      return null;
    };

    const tryItem = (
      structure: StructureType,
      keySuffix: string,
      label: string,
      why: string
    ): BedroomFurnishingPlan | null => {
      const def = STRUCTURES[structure];
      if (!def) return null;
      if (def.requiresTech && !s.research.unlocked[def.requiresTech]) return null;
      const key = `furnish_r${room.id}_${keySuffix}`;
      if (vetoedKeys.has(key)) return null;
      const wCost = def.cost.wood ?? 0;
      const sCost = def.cost.steel ?? 0;
      const stCost = def.cost.stone ?? 0;
      if (wCost > 0 && s.resources.wood < wCost + woodReserve) return null;
      if (sCost > 0 && s.resources.steel < sCost + steelReserve + steelShield) return null;
      if (stCost > 0 && s.resources.stone < stCost + 10) return null;
      const pUse = def.powerUse ?? def.powerDraw ?? 0;
      if (pUse > 0 && (!hasPowerGrid || powerHeadroom < pUse)) return null;
      const site = pickRoomTile(!def.walkable);
      if (!site) return null;
      return { key, structure, site, label, why };
    };

    // 1. Warm bedroom lighting (Standing Lamp when powered, else Torch)
    if (!hasLight) {
      const lamp = tryItem('lamp', 'lamp', 'Bedroom Standing Lamp', 'Illuminate enclosed living quarters with steady electric lighting.');
      if (lamp) return lamp;
      const torch = tryItem('torch', 'torch', 'Bedroom Hearth Torch', 'Light enclosed living quarters so colonists never sleep in darkness.');
      if (torch) return torch;
    }

    // 2. Bedroom wardrobe shelf rack (tidy living storage & beauty)
    if (!hasShelf) {
      const shelf = tryItem('shelf', 'shelf', 'Bedroom Storage Shelf', 'Furnish enclosed living quarters with a tidy wardrobe and storage shelf.');
      if (shelf) return shelf;
    }

    // 3. Optional end_table / dresser if defined in STRUCTURES
    if (hasEndTableDef && !hasEndTable) {
      const endTable = tryItem('end_table' as StructureType, 'end_table', 'Bedside End Table', 'Furnish bedroom with a bedside end table.');
      if (endTable) return endTable;
    }
    if (hasDresserDef && !hasDresser) {
      const dresser = tryItem('dresser' as StructureType, 'dresser', 'Bedroom Dresser', 'Furnish bedroom with a carved dresser.');
      if (dresser) return dresser;
    }

    // 4. Living dining/study table in spacious bedrooms/barracks (area >= 6)
    if (!hasTable && room.tileCount >= 6) {
      const table = tryItem('table', 'table', 'Living Quarters Table', 'Add a dining and study table inside spacious living quarters.');
      if (table) return table;
    }

    // 5. Climate control (Heater in cold climates/seasons, Cooler in hot climates/seasons)
    if (needsHeat && !hasHeater) {
      const heater = tryItem('heater', 'heater', 'Bedroom Electric Heater', 'Keep enclosed living quarters warm through cold weather.');
      if (heater) return heater;
    }
    if (needsCool && !hasCooler && room.tileCount >= 6) {
      const cooler = tryItem('cooler', 'cooler', 'Bedroom Cooler', 'Keep enclosed living quarters cool during heatwaves and summer.');
      if (cooler) return cooler;
    }
  }

  return null;
}

export interface ProactiveGatheringResult {
  mineSteel: number;
  mineStone: number;
  chopWood: number;
  clearedDeadDesignations?: number;
}

function isHostileGatheringThreat(p: Pawn): boolean {
  if (p.dead || p.downed || p.fleeing || !isAtCamp(p)) return false;
  if (p.faction === 'raider') return true;
  if (p.faction !== 'animal') return false;
  const explicitHostile = (p as Pawn & { hostile?: boolean }).hostile;
  if (explicitHostile !== undefined) return explicitHostile === true;
  if (p.job?.type === 'attack') return true;
  const labelLower = (p.job?.label ?? '').toLowerCase();
  if (labelLower.includes('graz')) return false;
  const traitLower = (p.trait ?? '').toLowerCase();
  if (
    traitLower.includes('manhunter') ||
    traitLower.includes('hostile') ||
    traitLower.includes('predator')
  ) {
    return true;
  }
  const nameLower = (p.name ?? '').toLowerCase();
  if (
    nameLower.includes('wolf') ||
    nameLower.includes('mad ') ||
    nameLower.includes('predator') ||
    nameLower.includes('warg')
  ) {
    return true;
  }
  return false;
}

/**
 * Day 4+ Proactive Mining & Chopping Designations (Hardened Wave 52 Track 4 + Wave 57 Track 3):
 * - Runs from Day 4+ even while `ledger.active` has pending blueprints or `shelteredBeds < residents.length`
 *   (curing the shelteredBeds/wood Catch-22 deadlock).
 * - Sweeps dead/unreachable or blacklisted `mine`/`chop` designations so blocked tiles
 *   never clog active caps.
 * - Ignores peaceful wildlife and non-hostile grazing animals so they never block chopping/mining.
 * - Keeps mining (`steel_ore` & `rock`) and mature timber (`tree`) designations active
 *   within the colony's work radius first, and on Day 10+ expands deterministically across
 *   reachable tiles on `temperate`, `tundra`, and `desert` maps when inner veins/groves are
 *   depleted — never bypassing real colonist travel or labor (zero freebies!).
 */
export function stepProactiveResourceGathering(s: GameState): ProactiveGatheringResult {
  const empty: ProactiveGatheringResult = {
    mineSteel: 0,
    mineStone: 0,
    chopWood: 0,
    clearedDeadDesignations: 0,
  };
  if (
    s.day < PROACTIVE_GATHERING_MIN_DAY ||
    s.gameOver ||
    s.victory ||
    !s.autonomy ||
    !handsFreeActive(s) ||
    s.autopilot?.enabled !== true ||
    s.care?.active?.kind === 'trader'
  ) {
    return empty;
  }
  const idx = getColonyIndex(s);
  const c = idx.structureCounts;
  const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const activeHostiles = s.pawns.filter(isHostileGatheringThreat);
  const raidOrFireEmergency =
    Boolean(s.defense) ||
    Boolean(s.pendingRaidNegotiation) ||
    idx.fireTiles.length > 0 ||
    activeHostiles.some((h) => h.faction === 'raider');
  if (
    residents.length < 1 ||
    (s.day < 8 && (!(c.table ?? 0) || !(c.research_bench ?? 0))) ||
    raidOrFireEmergency
  ) {
    return empty;
  }

  const pol = s.autonomy.policy;
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const maxR = Math.min(pol.radius, 24);
  const shipPending = Boolean(s.research.unlocked.starship) && !getModularShipChecklist(s).hullComplete;
  const hasWorkHourIdleAdult =
    s.hour >= 6 &&
    s.hour <= 20 &&
    residents.some((p) => {
      if (p.isYouth || p.downed || p.drafted || p.mentalBreakUntil > s.gameTime) return false;
      if (p.hp <= 20 || p.bleeding > 0.2) return false;
      if (p.job?.type === 'idle') return true;
      const lbl = (p.job?.label ?? '').toLowerCase();
      return lbl.includes('taking a breather') || lbl.includes('strolling colony');
    });
  const steelTarget = Math.max(
    shipPending ? 190 : s.day >= 12 ? 140 : 100,
    s.day >= 8 && hasWorkHourIdleAdult ? 180 : 0
  );
  const stoneTarget = Math.max(
    s.day >= 12 ? 140 : 90,
    s.day >= 8 && hasWorkHourIdleAdult ? 160 : 0
  );
  const woodTarget = Math.max(
    pol.woodTarget,
    pol.reserve + 85,
    s.day >= 12 ? 160 : 115,
    s.day >= 8 && hasWorkHourIdleAdult ? 220 : 0
  );

  const hasMiner = residents.some(
    (p) => !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime && p.roles.miner && p.priorities?.miner !== 0
  );
  const hasWoodcutter = residents.some(
    (p) => !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime && p.roles.grower && p.priorities?.grower !== 0
  );

  // Wave 52 Anti-Stall: cleanly cancel unreachable or blacklisted mine/chop designations
  // so blocked orders never permanently cap out real reachable gathering!
  let clearedDeadDesignations = 0;
  for (const t of idx.designations.mine.slice()) {
    if (
      (t.natural !== 'steel_ore' && t.natural !== 'rock') ||
      isWorkTileBlacklisted(s, t.x, t.y) ||
      !hasReachableWalkableCardinalNeighbor(s, t.x, t.y, home)
    ) {
      if (applyToolAtTile(s, t.x, t.y, { category: 'orders', action: 'cancel' }, true)) {
        clearedDeadDesignations++;
      }
    }
  }
  for (const t of idx.designations.chop.slice()) {
    if (
      t.natural !== 'tree' ||
      isWorkTileBlacklisted(s, t.x, t.y) ||
      !hasReachableWalkableCardinalNeighbor(s, t.x, t.y, home)
    ) {
      if (applyToolAtTile(s, t.x, t.y, { category: 'orders', action: 'cancel' }, true)) {
        clearedDeadDesignations++;
      }
    }
  }
  const freshIdx = clearedDeadDesignations > 0 ? getColonyIndex(s) : idx;
  const isNearHostile = (x: number, y: number): boolean =>
    activeHostiles.some((h) => Math.hypot(h.x - x, h.y - y) <= 6.5);

  let mineSteel = 0;
  let mineStone = 0;
  let chopWood = 0;

  const markOreOrRock = (naturalKind: 'steel_ore' | 'rock', desiredActive: number): number => {
    const active = freshIdx.designations.mine.filter(
      (t) =>
        t.natural === naturalKind &&
        !isWorkTileBlacklisted(s, t.x, t.y) &&
        hasReachableWalkableCardinalNeighbor(s, t.x, t.y, home)
    ).length;
    const needed = desiredActive - active;
    if (needed <= 0) return 0;

    const collectVeins = (useFullMap: boolean): Array<{ t: Tile; dist: number }> => {
      const veins: Array<{ t: Tile; dist: number }> = [];
      const yMin = useFullMap ? 1 : Math.max(1, home.y - maxR);
      const yMax = useFullMap ? s.height - 2 : Math.min(s.height - 2, home.y + maxR);
      const xMin = useFullMap ? 1 : Math.max(1, home.x - maxR);
      const xMax = useFullMap ? s.width - 2 : Math.min(s.width - 2, home.x + maxR);
      for (let y = yMin; y <= yMax; y++) {
        for (let x = xMin; x <= xMax; x++) {
          const t = s.tiles[y]?.[x];
          if (
            !t ||
            t.natural !== naturalKind ||
            t.designation !== 'none' ||
            t.structure ||
            t.blueprint ||
            t.zone !== 'none' ||
            t.zonePolicy ||
            (t.fire ?? 0) > 0 ||
            isWorkTileBlacklisted(s, x, y) ||
            (!useFullMap && !withinArea(s, t, maxR)) ||
            isNearHostile(x, y)
          ) {
            continue;
          }
          if (!hasReachableWalkableCardinalNeighbor(s, x, y, home)) continue;
          veins.push({ t, dist: Math.hypot(x - home.x, y - home.y) });
        }
      }
      veins.sort((a, b) => a.dist - b.dist || a.t.y - b.t.y || a.t.x - b.t.x);
      return veins;
    };

    let placed = 0;
    for (const v of collectVeins(false)) {
      if (placed >= needed) break;
      if (applyToolAtTile(s, v.t.x, v.t.y, { category: 'orders', action: 'mine' }, true)) {
        placed++;
      }
    }
    // Day 10+ anti-stall fallback: if inner work radius veins are mined out, expand to nearest
    // reachable veins anywhere on the map (critical for long temperate/tundra/desert runs).
    if (placed < needed && s.day >= 10) {
      for (const v of collectVeins(true)) {
        if (placed >= needed) break;
        if (applyToolAtTile(s, v.t.x, v.t.y, { category: 'orders', action: 'mine' }, true)) {
          placed++;
        }
      }
    }
    return placed;
  };

  if (hasMiner) {
    if (s.resources.steel < steelTarget) {
      mineSteel = markOreOrRock('steel_ore', shipPending ? 4 : 3);
    }
    if (s.resources.stone < stoneTarget) {
      mineStone = markOreOrRock('rock', 3);
    }
  }

  if (hasWoodcutter && goalDelegated(s, 'wood') && pol.woodTarget > 0 && s.resources.wood < woodTarget) {
    const activeChop = freshIdx.designations.chop.filter(
      (t) =>
        t.natural === 'tree' &&
        !isWorkTileBlacklisted(s, t.x, t.y) &&
        hasReachableWalkableCardinalNeighbor(s, t.x, t.y, home)
    ).length;
    const needed = 3 - activeChop;
    if (needed > 0) {
      const collectTrees = (useFullMap: boolean): Array<{ t: Tile; dist: number }> => {
        const found: Array<{ t: Tile; dist: number }> = [];
        const yMin = useFullMap ? 1 : Math.max(1, home.y - maxR);
        const yMax = useFullMap ? s.height - 2 : Math.min(s.height - 2, home.y + maxR);
        const xMin = useFullMap ? 1 : Math.max(1, home.x - maxR);
        const xMax = useFullMap ? s.width - 2 : Math.min(s.width - 2, home.x + maxR);
        for (let y = yMin; y <= yMax; y++) {
          for (let x = xMin; x <= xMax; x++) {
            const t = s.tiles[y]?.[x];
            if (
              !t ||
              t.natural !== 'tree' ||
              t.designation !== 'none' ||
              t.structure ||
              t.blueprint ||
              t.zone !== 'none' ||
              t.zonePolicy ||
              (t.fire ?? 0) > 0 ||
              isTileEnclosed(s, x, y) ||
              isWorkTileBlacklisted(s, x, y) ||
              (!useFullMap && !withinArea(s, t, maxR)) ||
              isNearHostile(x, y)
            ) {
              continue;
            }
            if (!hasReachableWalkableCardinalNeighbor(s, x, y, home)) continue;
            found.push({ t, dist: Math.hypot(x - home.x, y - home.y) });
          }
        }
        found.sort((a, b) => a.dist - b.dist || a.t.y - b.t.y || a.t.x - b.t.x);
        return found;
      };

      const trees = safeTrees(s, maxR);
      for (const pt of trees) {
        if (chopWood >= needed) break;
        const t = s.tiles[pt.y]?.[pt.x];
        if (!t || t.natural !== 'tree' || t.designation !== 'none' || isWorkTileBlacklisted(s, pt.x, pt.y)) continue;
        if (isNearHostile(pt.x, pt.y)) continue;
        if (!hasReachableWalkableCardinalNeighbor(s, pt.x, pt.y, home)) continue;
        if (applyToolAtTile(s, pt.x, pt.y, { category: 'orders', action: 'chop' }, true)) {
          chopWood++;
        }
      }
      // Inner-radius direct scan ensures peaceful wildlife/animals never hide inner trees via safeTrees().
      if (chopWood < needed) {
        for (const cand of collectTrees(false)) {
          if (chopWood >= needed) break;
          if (applyToolAtTile(s, cand.t.x, cand.t.y, { category: 'orders', action: 'chop' }, true)) {
            chopWood++;
          }
        }
      }
      // Day 10+ anti-stall mature tree fallback across temperate, tundra, and desert maps
      // whenever inner timber has been harvested or oasis/boreal trees sit beyond inner radius.
      if (chopWood < needed && s.day >= 10) {
        for (const cand of collectTrees(true)) {
          if (chopWood >= needed) break;
          if (applyToolAtTile(s, cand.t.x, cand.t.y, { category: 'orders', action: 'chop' }, true)) {
            chopWood++;
          }
        }
      }
    }
  }

  return { mineSteel, mineStone, chopWood, clearedDeadDesignations };
}

// ============================================================================
// Wave 52 Track 4 — Cross-Biome Thermal Comfort & Indoor Hydroponics Helpers
// ============================================================================

export const CROSS_BIOME_THERMAL_MIN_DAY = 10;

/**
 * Computes effective steady electrical generation capacity (W), properly accounting
 * for Solar Panels (daytime 420W each when paired with batteries), +5,000W Zero-Point
 * Reactors, +3,600W Geothermal Generators, Wind Turbines, and Fuel Generators so
 * nighttime solar sleep never deadlocks late-game grid/thermal/alien scaling.
 */
function getEffectiveGridGenerationW(s: GameState): number {
  const idx = getColonyIndex(s);
  const c = idx.structureCounts;
  const pwr = getColonyPowerBreakdown(s);
  const steadyDaytimeEstimate =
    420 * (c.solar_panel ?? 0) +
    pwr.zeroPointW +
    pwr.geothermalW +
    pwr.windW +
    pwr.woodGenW +
    pwr.chemfuelGenW +
    pwr.watermillW +
    pwr.vanometricW;
  return Math.max(pwr.totalGeneratedW, steadyDaytimeEstimate);
}

function hasSteadyElectricGrid(s: GameState): boolean {
  const c = getColonyIndex(s).structureCounts;
  return (
    ((c.solar_panel ?? 0) >= 1 && (c.battery ?? 0) >= 1) ||
    (c.zero_point_gen ?? 0) >= 1 ||
    (c.geothermal_generator ?? 0) >= 1 ||
    (c.wind_turbine ?? 0) >= 1 ||
    (c.chemfuel_generator ?? 0) >= 1 ||
    (c.wood_generator ?? 0) >= 1
  );
}

/**
 * Finds an accessible, non-doorway, non-avoided site for Day 10+ cross-biome indoor
 * thermal & hydroponics structures (`heater`, `cooler`, `hydroponics_basin`, `sun_lamp`)
 * while STRICTLY preserving Suite 159 uncooled insulated stone cellars for `cooler` only.
 */
function findCrossBiomeThermalOrHydroSite(
  s: GameState,
  structure: 'heater' | 'cooler' | 'hydroponics_basin' | 'sun_lamp',
  radius: number,
  builder: { x: number; y: number },
  rooms: RoomDynamicsReport[]
): Point | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const solid = !STRUCTURES[structure].walkable;

  // For coolers: prioritize existing uncooled insulated stone cellars (Suite 159 compatible!)
  if (structure === 'cooler') {
    const cellarSpot = findStoneStorageCoolerSite(s, radius, builder, rooms);
    if (cellarSpot) return cellarSpot;
  }

  // For sun_lamp: prefer an accessible indoor/nearby tile within 4 tiles of an operational hydroponics_basin
  if (structure === 'sun_lamp') {
    const basins = (idx.structureTiles.hydroponics_basin ?? []).filter(
      (t) => t.structure && t.structure.hp > 0 && !t.fire && t.designation !== 'deconstruct'
    );
    if (basins.length === 0) return null;
    const masterplan = computeCityMasterplan(s);
    const candidates: Array<{ x: number; y: number; score: number }> = [];
    const seen = new Set<string>();
    for (const basin of basins) {
      const basinRoom = idx.roomGrid[basin.y * s.width + basin.x];
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          if (dx === 0 && dy === 0) continue;
          const dist = Math.hypot(dx, dy);
          if (dist > 4.0) continue;
          const x = basin.x + dx;
          const y = basin.y + dy;
          const key = `${x},${y}`;
          if (seen.has(key)) continue;
          seen.add(key);
          if (x < 2 || y < 2 || x >= s.width - 2 || y >= s.height - 2) continue;
          const t = s.tiles[y]?.[x];
          if (
            !t ||
            t.structure ||
            t.blueprint ||
            t.fire ||
            t.terrain === 'water' ||
            t.natural !== 'none' ||
            t.designation !== 'none' ||
            t.zone !== 'none' ||
            t.zonePolicy ||
            isMasterplanAvenueTile(masterplan, x, y) ||
            isBlueprintTileAvoided(s, x, y) ||
            !withinArea(s, t, radius)
          ) {
            continue;
          }
          const rid = idx.roomGrid[y * s.width + x];
          if (rid > 0 && idx.rooms.get(rid)?.kind === 'storage') continue;
          if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
          const nearDoor = offsets.some(([ox, oy]) => {
            const n = s.tiles[y + oy]?.[x + ox];
            return n?.structure?.type === 'door' || n?.blueprint?.structure === 'door';
          });
          if (nearDoor) continue;
          let coveredBasins = 0;
          for (const b2 of basins) {
            if (Math.hypot(b2.x - x, b2.y - y) <= 4.0) coveredBasins++;
          }
          const sameRoomBonus = basinRoom > 0 && rid === basinRoom ? -18 : 0;
          candidates.push({ x, y, score: sameRoomBonus - coveredBasins * 8 + dist });
        }
      }
    }
    candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
    for (const c of candidates.slice(0, 16)) {
      if (
        canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
        hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, { rejectSolidBlueprintNeighbors: true })
      ) {
        return { x: c.x, y: c.y };
      }
    }
    return null;
  }

  // For heater / cooler: target an enclosed room lacking that thermal unit (never heating storage cellars!)
  if (structure === 'heater' || structure === 'cooler') {
    const roomsWithUnit = new Set<number>();
    for (const t of idx.structureTiles[structure] ?? []) {
      const rid = idx.roomGrid[t.y * s.width + t.x];
      if (rid > 0) roomsWithUnit.add(rid);
    }
    for (const bp of idx.blueprints) {
      if (bp.blueprint?.structure === structure) {
        const rid = idx.roomGrid[bp.y * s.width + bp.x];
        if (rid > 0) roomsWithUnit.add(rid);
      }
    }
    const candidates: Array<{ x: number; y: number; score: number }> = [];
    for (let y = 1; y < s.height - 1; y++) {
      for (let x = 1; x < s.width - 1; x++) {
        const rid = idx.roomGrid[y * s.width + x];
        if (rid <= 0 || roomsWithUnit.has(rid)) continue;
        const room = idx.rooms.get(rid);
        if (!room || !room.enclosed || room.tileCount < (structure === 'cooler' ? 6 : 4)) continue;
        if (room.kind === 'storage' || room.kind === 'prison') continue;
        const t = s.tiles[y]?.[x];
        if (
          !t ||
          t.structure ||
          t.blueprint ||
          t.fire ||
          t.natural !== 'none' ||
          t.designation !== 'none' ||
          t.zone !== 'none' ||
          t.zonePolicy ||
          isBlueprintTileAvoided(s, x, y) ||
          !withinArea(s, t, radius)
        ) {
          continue;
        }
        if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
        if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
        const nearDoor = offsets.some(([ox, oy]) => {
          const n = s.tiles[y + oy]?.[x + ox];
          return n?.structure?.type === 'door' || n?.blueprint?.structure === 'door';
        });
        if (nearDoor) continue;
        if (solid) {
          let openAdj = 0;
          for (const [ox, oy] of offsets) {
            const nt = s.tiles[y + oy]?.[x + ox];
            if (nt && idx.roomGrid[(y + oy) * s.width + (x + ox)] === rid && !nt.structure && !nt.blueprint) {
              openAdj++;
            }
          }
          if (openAdj < 2) continue;
        }
        const priorityBonus =
          room.kind === 'bedroom' || room.kind === 'barracks'
            ? -20
            : room.kind === 'workshop' || room.kind === 'lab'
              ? -14
              : -6;
        candidates.push({ x, y, score: priorityBonus + Math.hypot(x - home.x, y - home.y) * 0.4 });
      }
    }
    candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
    for (const c of candidates.slice(0, 14)) {
      if (
        canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
        hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, { rejectSolidBlueprintNeighbors: true })
      ) {
        return { x: c.x, y: c.y };
      }
    }
    return findCivicBuildSite(s, structure, radius, builder);
  }

  // For hydroponics_basin: prefer indoor enclosed workshop/lab/dining tiles (NEVER storage cellars or bedrooms!),
  // then clean non-avenue tiles inside industrial_xeno or civic build area.
  const indoor = findIndoorDistrictSite(s, 'hydroponics_basin', ['workshop', 'lab', 'dining'], radius, builder);
  if (indoor) {
    const rid = idx.roomGrid[indoor.y * s.width + indoor.x];
    if (rid <= 0 || idx.rooms.get(rid)?.kind !== 'storage') {
      return indoor;
    }
  }
  return findMasterplanFacilitySite(s, 'hydroponics_basin', 'industrial_xeno', radius, builder, false);
}

// ============================================================================
// Late-Game Modular Starship Assembly Helpers (Wave 23 Track 4)
// ============================================================================

export type ModularShipPart =
  | 'ship_reactor'
  | 'ship_beam'
  | 'ship_engine'
  | 'ship_ai_core'
  | 'ship_casket';

const MODULAR_SHIP_PART_SET = new Set<string>([
  'ship_reactor',
  'ship_beam',
  'ship_engine',
  'ship_ai_core',
  'ship_casket',
]);

export interface AutopilotShipHullProgress {
  anchor: Point | null;
  reactor: number;
  beams: number;
  engines: number;
  aiCores: number;
  caskets: number;
  requiredCaskets: number;
  connectedKeys: Set<string>;
  connectedTiles: Array<{ x: number; y: number; type: ModularShipPart }>;
  ready: boolean;
}

function getModularShipDef(part: ModularShipPart): (typeof STRUCTURES)[StructureType] | undefined {
  return (STRUCTURES as Record<string, (typeof STRUCTURES)[StructureType] | undefined>)[part];
}

function isBuiltShipPartTile(t: Tile | undefined): t is Tile & { structure: { type: ModularShipPart; hp: number } } {
  return Boolean(
    t &&
      t.structure &&
      t.structure.hp > 0 &&
      !t.fire &&
      t.designation !== 'deconstruct' &&
      MODULAR_SHIP_PART_SET.has(t.structure.type as string)
  );
}

/** Pure read-only orthogonal BFS inspection of the connected Modular Starship hull anchored at built ship_reactor(s). */
export function inspectAutopilotShipHull(s: GameState): AutopilotShipHullProgress {
  const idx = getColonyIndex(s);
  const checklist = getModularShipChecklist(s);
  const requiredCaskets = checklist.requiredCaskets;
  const reactors = (idx.structureTiles.ship_reactor ?? []).filter((t) => isBuiltShipPartTile(t));
  const bestReactors = checklist.reactorTile
    ? reactors.filter((r) => r.x === checklist.reactorTile!.x && r.y === checklist.reactorTile!.y)
    : reactors;
  const seedReactors = bestReactors.length > 0 ? bestReactors : reactors;
  const connectedKeys = new Set<string>();
  const connectedTiles: Array<{ x: number; y: number; type: ModularShipPart }> = [];

  let reactor = 0;
  let beams = 0;
  let engines = 0;
  let aiCores = 0;
  let caskets = 0;

  if (seedReactors.length > 0) {
    const queue: Tile[] = [];
    for (const r of seedReactors) {
      const k = `${r.x},${r.y}`;
      if (!connectedKeys.has(k)) {
        connectedKeys.add(k);
        queue.push(r);
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      const st = cur.structure?.type as ModularShipPart;
      connectedTiles.push({ x: cur.x, y: cur.y, type: st });
      if (st === 'ship_reactor') reactor++;
      else if (st === 'ship_beam') beams++;
      else if (st === 'ship_engine') engines++;
      else if (st === 'ship_ai_core') aiCores++;
      else if (st === 'ship_casket') caskets++;

      for (const [dx, dy] of offsets) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const nk = `${nx},${ny}`;
        if (connectedKeys.has(nk)) continue;
        const nt = s.tiles[ny]?.[nx];
        if (isBuiltShipPartTile(nt)) {
          connectedKeys.add(nk);
          queue.push(nt);
        }
      }
    }
  }

  const anchor = seedReactors[0] ? { x: seedReactors[0].x, y: seedReactors[0].y } : null;
  return {
    anchor,
    reactor,
    beams,
    engines,
    aiCores,
    caskets,
    requiredCaskets,
    connectedKeys,
    connectedTiles,
    ready: reactor >= 1 && beams >= 2 && engines >= 2 && aiCores >= 1 && caskets >= requiredCaskets,
  };
}

function isOpenFlatShipGround(
  s: GameState,
  x: number,
  y: number,
  radius: number,
  options?: { allowRichSoil?: boolean; ignoreAvoided?: boolean }
): boolean {
  if (x < 2 || y < 2 || x >= s.width - 2 || y >= s.height - 2) return false;
  const t = s.tiles[y]?.[x];
  if (!t) return false;
  // Explicitly allow flat outdoor ground AND paved walkways/courtyards (`wood_floor` / `stone_floor`).
  const flatTerrainOk =
    t.terrain === 'wood_floor' ||
    t.terrain === 'stone_floor' ||
    (t.terrain !== 'water' && (options?.allowRichSoil || t.terrain !== 'rich_soil'));
  if (
    !flatTerrainOk ||
    !free(t) ||
    isTileEnclosed(s, x, y) ||
    (!options?.ignoreAvoided && isBlueprintTileAvoided(s, x, y)) ||
    !withinArea(s, t, radius)
  ) {
    return false;
  }
  if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) return false;
  if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) return false;
  if (
    offsets.some(([dx, dy]) => {
      const n = s.tiles[y + dy]?.[x + dx];
      return n?.structure?.type === 'door' || n?.blueprint?.structure === 'door';
    })
  ) {
    return false;
  }
  return true;
}

function wouldSealReactorHatch(s: GameState, reactor: Point, candidate: Point): boolean {
  if (Math.abs(candidate.x - reactor.x) + Math.abs(candidate.y - reactor.y) !== 1) return false;
  let openHatches = 0;
  for (const [dx, dy] of offsets) {
    const nx = reactor.x + dx;
    const ny = reactor.y + dy;
    if (nx === candidate.x && ny === candidate.y) continue;
    const nt = s.tiles[ny]?.[nx];
    if (
      nt &&
      nt.terrain !== 'water' &&
      !nt.fire &&
      !nt.structure &&
      !nt.blueprint &&
      nt.natural !== 'rock' &&
      nt.natural !== 'steel_ore'
    ) {
      openHatches++;
    }
  }
  return openHatches < 1;
}

function findModularShipReactorSite(
  s: GameState,
  radius: number,
  builder: { x: number; y: number }
): Point | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const maxR = Math.min(radius, 20);

  const masterplan = s.day >= 3 ? computeCityMasterplan(s) : null;

  const searchWithPad = (minDx: number, maxDx: number, minDy: number, maxDy: number): Point | null => {
    const candidates: Array<{ x: number; y: number; score: number }> = [];
    for (let y = Math.max(4, home.y - maxR); y <= Math.min(s.height - 4, home.y + maxR); y++) {
      for (let x = Math.max(4, home.x - maxR); x <= Math.min(s.width - 4, home.x + maxR); x++) {
        const dist = Math.hypot(x - home.x, y - home.y);
        if (dist < 4.0 || dist > maxR) continue;
        let ok = true;
        let avePenalty = 0;
        for (let dy = minDy; dy <= maxDy && ok; dy++) {
          for (let dx = minDx; dx <= maxDx; dx++) {
            if (!isOpenFlatShipGround(s, x + dx, y + dy, radius)) {
              ok = false;
              break;
            }
            if (masterplan && isPrimaryAvenueTile(masterplan, x + dx, y + dy)) {
              avePenalty += 3.5;
            }
          }
        }
        if (!ok) continue;
        candidates.push({ x, y, score: Math.abs(dist - 8.5) + dist * 0.15 + avePenalty });
      }
    }
    candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
    for (const c of candidates) {
      if (
        canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
        hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, { minOpen: 2, rejectSolidBlueprintNeighbors: true })
      ) {
        return { x: c.x, y: c.y };
      }
    }
    return null;
  };

  // Prefer a full 5x7 open flat pad (3x5 modular ship silhouette + 1-tile walk clearance all around),
  // then a 3x5 core pad, then a compact site with open orthogonal neighbors.
  return (
    searchWithPad(-2, 2, -4, 2) ??
    searchWithPad(-1, 1, -3, 1) ??
    searchWithPad(-1, 1, -1, 1)
  );
}

const MODULAR_SHIP_PREFERRED_OFFSETS: Record<Exclude<ModularShipPart, 'ship_reactor'>, ReadonlyArray<readonly [number, number]>> = {
  // Spine north & south of central reactor (up to 6 beams total), keeping (-1,0) and (+1,0) open as walkable boarding hatches.
  ship_beam: [
    [0, -1],
    [0, 1],
    [0, -2],
    [0, 2],
    [0, -3],
    [0, 3],
    [0, -4],
    [0, 4],
  ],
  // Twin thrusters flanking the aft spine beam.
  ship_engine: [
    [-1, 1],
    [1, 1],
    [-1, 2],
    [1, 2],
    [0, 2],
  ],
  // Forward nose flight computer & sensor dish connected to the forward beam.
  ship_ai_core: [
    [0, -2],
    [0, -3],
    [0, 2],
  ],
  // Up to 6 cryptosleep stasis pods flanking the forward spine & AI core (leaving reactor E/W hatches open).
  ship_casket: [
    [-1, -1],
    [1, -1],
    [-1, -2],
    [1, -2],
    [-1, -3],
    [1, -3],
    [-2, -1],
    [2, -1],
    [-2, -2],
    [2, -2],
    [-1, -4],
    [1, -4],
  ],
};

function findConnectedShipModuleSite(
  s: GameState,
  hull: AutopilotShipHullProgress,
  part: Exclude<ModularShipPart, 'ship_reactor'>,
  radius: number,
  builder: { x: number; y: number },
  options?: { ignoreAvoided?: boolean }
): Point | null {
  if (!hull.anchor) return null;
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const reactor = hull.anchor;
  const isAdjacentToHull = (x: number, y: number): boolean =>
    offsets.some(([dx, dy]) => hull.connectedKeys.has(`${x + dx},${y + dy}`));

  const isEligible = (
    x: number,
    y: number,
    effRadius: number,
    groundOpts?: { allowRichSoil?: boolean; ignoreAvoided?: boolean }
  ): boolean =>
    isOpenFlatShipGround(s, x, y, effRadius, groundOpts) &&
    isAdjacentToHull(x, y) &&
    !wouldSealReactorHatch(s, reactor, { x, y }) &&
    canColonyReach(s, builder.x, builder.y, x, y, true) &&
    hasReachableWalkableCardinalNeighbor(s, x, y, home, { rejectSolidBlueprintNeighbors: true });

  // 1. Try symmetric RimWorld-style hull silhouette offsets first (supports raw flat ground & paved floors).
  for (const [dx, dy] of MODULAR_SHIP_PREFERRED_OFFSETS[part]) {
    const x = reactor.x + dx;
    const y = reactor.y + dy;
    if (isEligible(x, y, radius, { ignoreAvoided: options?.ignoreAvoided })) return { x, y };
  }

  // 2. Full hull neighbor scan: inspect ALL candidate tiles around the connected hull (no .slice(0, 16) cap!).
  const scanHullNeighbors = (
    effRadius: number,
    groundOpts?: { allowRichSoil?: boolean; ignoreAvoided?: boolean }
  ): Point | null => {
    const seen = new Set<string>();
    const candidates: Array<{ x: number; y: number; score: number }> = [];
    for (const tile of hull.connectedTiles) {
      for (const [dx, dy] of offsets) {
        const nx = tile.x + dx;
        const ny = tile.y + dy;
        const key = `${nx},${ny}`;
        if (seen.has(key) || hull.connectedKeys.has(key)) continue;
        seen.add(key);
        if (
          !isOpenFlatShipGround(s, nx, ny, effRadius, groundOpts) ||
          wouldSealReactorHatch(s, reactor, { x: nx, y: ny })
        ) {
          continue;
        }
        const nt = s.tiles[ny]?.[nx];
        const prefersBeam = part !== 'ship_beam' && tile.type === 'ship_beam' ? 0 : 1.5;
        const prefersReactor = part === 'ship_beam' && tile.type === 'ship_reactor' ? 0 : 1.5;
        const pavedTieBreak = nt && paved(nt) ? 0.35 : 0;
        const dist = Math.hypot(nx - reactor.x, ny - reactor.y);
        candidates.push({ x: nx, y: ny, score: prefersBeam + prefersReactor + pavedTieBreak + dist * 0.5 });
      }
    }
    candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
    for (const c of candidates) {
      if (
        canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
        hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, { rejectSolidBlueprintNeighbors: true })
      ) {
        return { x: c.x, y: c.y };
      }
    }
    return null;
  };

  const standard = scanHullNeighbors(radius, { ignoreAvoided: options?.ignoreAvoided });
  if (standard) return standard;

  // 3. Crowded-perimeter fallback: allow extending connected modules up to 6 tiles beyond reactor distance
  //    and onto unfarmed rich_soil (still strictly free(t) — never overwriting crops, zones, or structures).
  const extendedRadius = Math.max(radius, Math.ceil(Math.hypot(reactor.x - home.x, reactor.y - home.y)) + 6);
  return scanHullNeighbors(extendedRadius, {
    allowRichSoil: true,
    ignoreAvoided: options?.ignoreAvoided,
  });
}

/**
 * District 3 — Stone Fortification: finds a 2-tile fireproof stone_wall defensive barricade
 * along an outer camp approach (leaving wide walking aisles on all sides).
 */
function findStoneFortificationSegment(
  s: GameState,
  radius: number,
  builder: { x: number; y: number }
): Cell[] | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const edge = reportedSide(s) ?? s.postRaidProposal?.edge;
  const existingStone = idx.structureTiles.stone_wall ?? [];
  const masterplan = s.day >= 3 ? computeCityMasterplan(s) : null;
  const candidates: Array<{ cells: Cell[]; score: number }> = [];
  const maxR = Math.min(radius, 10);

  for (let y = Math.max(2, home.y - maxR); y <= Math.min(s.height - 4, home.y + maxR); y++) {
    for (let x = Math.max(2, home.x - maxR); x <= Math.min(s.width - 4, home.x + maxR); x++) {
      const dist = Math.hypot(x - home.x, y - home.y);
      if (dist < 4.5 || dist > maxR) continue;
      // Horizontal barricade for N/S approaches, vertical for E/W approaches
      const orient: Array<[number, number]> =
        Math.abs(y - home.y) >= Math.abs(x - home.x)
          ? [
              [0, 0],
              [1, 0],
            ]
          : [
              [0, 0],
              [0, 1],
            ];
      const seg: Cell[] = orient.map(([dx, dy]) => ({
        x: x + dx,
        y: y + dy,
        structure: 'stone_wall' as const,
      }));
      let ok = true;
      for (const pt of seg) {
        const t = s.tiles[pt.y]?.[pt.x];
        if (
          !t ||
          !free(t) ||
          t.terrain === 'rich_soil' ||
          paved(t) ||
          isTileEnclosed(s, pt.x, pt.y) ||
          (masterplan && isMasterplanAvenueTile(masterplan, pt.x, pt.y)) ||
          isBlueprintTileAvoided(s, pt.x, pt.y) ||
          !withinArea(s, t, radius) ||
          s.groundItems.some((g) => Math.floor(g.x) === pt.x && Math.floor(g.y) === pt.y) ||
          s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === pt.x && Math.floor(p.y) === pt.y)
        ) {
          ok = false;
          break;
        }
        // Keep clear of doors, tables, and other walls so corridors remain wide open!
        if (
          offsets.some(([dx, dy]) => {
            const n = s.tiles[pt.y + dy]?.[pt.x + dx];
            return (
              n?.structure?.type === 'door' ||
              n?.structure?.type === 'table' ||
              n?.structure?.type === 'wood_wall' ||
              n?.structure?.type === 'stone_wall' ||
              n?.blueprint?.structure === 'door'
            );
          })
        ) {
          ok = false;
          break;
        }
        if (existingStone.some((e) => Math.hypot(e.x - pt.x, e.y - pt.y) < 3.2)) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const edgeBias = edge
        ? -(edge === 'N' ? home.y - y : edge === 'S' ? y - home.y : edge === 'E' ? x - home.x : home.x - x) * 1.4
        : 0;
      const score = Math.abs(dist - 6.5) * 2 + edgeBias;
      candidates.push({ cells: seg, score });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  for (const cand of candidates.slice(0, 10)) {
    if (
      cand.cells.every(
        (c) =>
          canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
          hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, { minOpen: 2, rejectSolidBlueprintNeighbors: true }) &&
          validSite(s, 'desk', c, radius)
      )
    ) {
      return cand.cells;
    }
  }
  return null;
}

function findPerimeterSite(
  s: GameState,
  kind: 'turret' | 'spike_trap' | 'sandbag' | 'stone_wall' | 'mortar',
  radius: number,
  builder: { x: number; y: number }
): Point | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const edge = reportedSide(s) ?? s.postRaidProposal?.edge;
  const existing = idx.structureTiles[kind] ?? [];
  const masterplan = s.day >= 3 ? computeCityMasterplan(s) : null;
  const candidates: Array<{ x: number; y: number; score: number }> = [];
  const minR = kind === 'mortar' ? 3.5 : 4;
  const maxR = Math.min(radius, kind === 'mortar' ? 14 : kind === 'turret' ? 12 : 11);
  const solidDefense = kind === 'turret' || kind === 'stone_wall' || kind === 'mortar';
  const minSpacing = kind === 'turret' || kind === 'mortar' ? 4 : kind === 'sandbag' ? 2.0 : 2.2;

  for (let y = Math.max(2, home.y - maxR); y <= Math.min(s.height - 3, home.y + maxR); y++) {
    for (let x = Math.max(2, home.x - maxR); x <= Math.min(s.width - 3, home.x + maxR); x++) {
      const dist = Math.hypot(x - home.x, y - home.y);
      if (dist < minR || dist > maxR) continue;
      const t = s.tiles[y]?.[x];
      if (
        !t ||
        !free(t) ||
        t.terrain === 'rich_soil' ||
        paved(t) ||
        isTileEnclosed(s, x, y) ||
        (masterplan && isMasterplanAvenueTile(masterplan, x, y)) ||
        isBlueprintTileAvoided(s, x, y) ||
        !withinArea(s, t, radius)
      )
        continue;
      if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
      if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
      // Keep doors, tables, workbenches, and adjacent structure walkways uncluttered.
      if (
        offsets.some(([dx, dy]) => {
          const n = s.tiles[y + dy]?.[x + dx];
          const st = n?.structure?.type ?? n?.blueprint?.structure;
          return st === 'door' || st === 'table' || st === 'sewing_table';
        })
      )
        continue;
      // Spread defenses out instead of stacking them on adjacent tiles.
      if (existing.some((e) => Math.hypot(e.x - x, e.y - y) < minSpacing)) continue;
      if (!canColonyReach(s, builder.x, builder.y, x, y, true)) continue;
      if (
        !hasReachableWalkableCardinalNeighbor(s, x, y, home, {
          minOpen: solidDefense ? 2 : 1,
          rejectSolidBlueprintNeighbors: true,
        })
      ) {
        continue;
      }
      if (solidDefense && !validSite(s, 'desk', { x, y }, radius)) continue;

      const edgeBias = edge
        ? -(edge === 'N' ? home.y - y : edge === 'S' ? y - home.y : edge === 'E' ? x - home.x : home.x - x) * 1.4
        : 0;
      const idealDist = kind === 'mortar' ? 5.2 : kind === 'spike_trap' ? 6.0 : 5.8;
      const score = Math.abs(dist - idealDist) * 2.5 + edgeBias;
      candidates.push({ x, y, score });
    }
  }
  candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  return candidates[0] ? { x: candidates[0].x, y: candidates[0].y } : null;
}

function findCivicBuildSite(
  s: GameState,
  structure: StructureType,
  radius: number,
  builder: { x: number; y: number }
): Point | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const effectiveRadius =
    s.biome === 'desert' && getAmbientTemperature(s) >= 34 ? Math.min(radius, 13) : radius;
  const searchGoal =
    structure === 'med_bed'
      ? ('bed' as const)
      : structure === 'cooler'
        ? ('cooler' as const)
        : structure === 'solar_panel'
          ? ('solar_panel' as const)
          : ('desk' as const);
  const sites = findSites(s, searchGoal, effectiveRadius);
  const fallbackSites = sites.length || effectiveRadius === radius ? sites : findSites(s, searchGoal, radius);
  for (const pt of fallbackSites) {
    const t = s.tiles[pt.y]?.[pt.x];
    if (!t || t.zonePolicy || t.terrain === 'rich_soil' || isBlueprintTileAvoided(s, pt.x, pt.y)) continue;
    if (s.autonomy?.projects.some((p) => p.site?.x === pt.x && p.site.y === pt.y)) continue;
    if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === pt.x && Math.floor(p.y) === pt.y)) continue;
    if (!canColonyReach(s, builder.x, builder.y, pt.x, pt.y, true)) continue;
    if (!hasReachableWalkableCardinalNeighbor(s, pt.x, pt.y, home, { rejectSolidBlueprintNeighbors: true })) continue;
    return pt;
  }
  if (searchGoal !== 'desk') return null;

  // Fallback when findSites('desk')'s top-4 closest candidates all sit on rich_soil:
  // scan nearby non-rich-soil open tiles within work radius using the exact same validSite('desk') access check.
  const maxR = Math.min(effectiveRadius, 12);
  const extras: Array<{ x: number; y: number; score: number }> = [];
  for (let y = Math.max(2, home.y - maxR); y <= Math.min(s.height - 3, home.y + maxR); y++) {
    for (let x = Math.max(2, home.x - maxR); x <= Math.min(s.width - 3, home.x + maxR); x++) {
      const dist = Math.hypot(x - home.x, y - home.y);
      if (dist < 2.2 || dist > maxR) continue;
      const t = s.tiles[y]?.[x];
      if (
        !t ||
        !free(t) ||
        t.terrain === 'rich_soil' ||
        isTileEnclosed(s, x, y) ||
        isBlueprintTileAvoided(s, x, y) ||
        !withinArea(s, t, radius)
      ) {
        continue;
      }
      if (s.autonomy?.projects.some((p) => p.site?.x === x && p.site.y === y)) continue;
      if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
      if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
      if (
        offsets.some(([dx, dy]) => {
          const n = s.tiles[y + dy]?.[x + dx];
          return (
            n?.structure?.type === 'door' ||
            n?.structure?.type === 'table' ||
            n?.blueprint?.structure === 'door'
          );
        })
      ) {
        continue;
      }
      extras.push({ x, y, score: dist });
    }
  }
  extras.sort((a, b) => a.score - b.score);
  for (const pt of extras.slice(0, 24)) {
    if (
      validSite(s, 'desk', pt, radius) &&
      canColonyReach(s, builder.x, builder.y, pt.x, pt.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, pt.x, pt.y, home, { rejectSolidBlueprintNeighbors: true })
    ) {
      return { x: pt.x, y: pt.y };
    }
  }
  return null;
}

/**
 * Finds the nearest reachable untapped Steam Geyser tile for a Geothermal Generator.
 * Prefers geysers inside the work radius, then allows up to 22 tiles from camp so
 * map-center geysers at radius 9..17 remain tappable even when camp is slightly offset.
 */
function findUntappedSteamGeyserSite(
  s: GameState,
  radius: number,
  builder: { x: number; y: number },
  vetoedKeys: ReadonlySet<string>
): Point | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const maxReachR = Math.max(radius, 22);
  const candidates: Array<{ x: number; y: number; inRadius: number; dist: number }> = [];

  for (const g of getSteamGeysers(s)) {
    const key = `geothermal_${g.x}_${g.y}`;
    if (vetoedKeys.has(key) || isBlueprintTileAvoided(s, g.x, g.y)) continue;
    const t = s.tiles[g.y]?.[g.x];
    if (
      !t ||
      t.structure ||
      t.blueprint ||
      t.fire ||
      t.terrain === 'water' ||
      t.natural === 'rock' ||
      t.natural === 'steel_ore' ||
      t.designation !== 'none' ||
      t.zone !== 'none' ||
      t.zonePolicy
    ) {
      continue;
    }
    const dist = Math.hypot(g.x - home.x, g.y - home.y);
    if (dist > maxReachR) continue;
    if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === g.x && Math.floor(p.y) === g.y)) {
      continue;
    }
    candidates.push({
      x: g.x,
      y: g.y,
      inRadius: withinArea(s, g, radius) ? 0 : 1,
      dist,
    });
  }

  candidates.sort((a, b) => a.inRadius - b.inRadius || a.dist - b.dist || a.y - b.y || a.x - b.x);
  for (const c of candidates) {
    if (
      canColonyReach(s, builder.x, builder.y, c.x, c.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, c.x, c.y, home, { rejectSolidBlueprintNeighbors: true })
    ) {
      return { x: c.x, y: c.y };
    }
  }
  return null;
}

/**
 * Finds an accessible exterior tile with `getWindTurbineOutput(s, x, y).clearancePct >= 70`,
 * avoiding Steam Geysers, enclosed rooms, doors, tables, and other turbines' 6x3 wind zones.
 */
function findHighClearanceWindSite(
  s: GameState,
  radius: number,
  builder: { x: number; y: number }
): Point | null {
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const maxR = Math.min(radius, 18);
  const existingTurbines = idx.structureTiles.wind_turbine ?? [];
  const candidates: Array<{ x: number; y: number; score: number }> = [];

  for (let y = Math.max(2, home.y - maxR); y <= Math.min(s.height - 3, home.y + maxR); y++) {
    for (let x = Math.max(3, home.x - maxR); x <= Math.min(s.width - 4, home.x + maxR); x++) {
      const dist = Math.hypot(x - home.x, y - home.y);
      if (dist < 3.0 || dist > maxR) continue;
      const t = s.tiles[y]?.[x];
      if (
        !t ||
        !free(t) ||
        t.terrain === 'rich_soil' ||
        isTileEnclosed(s, x, y) ||
        isBlueprintTileAvoided(s, x, y) ||
        !withinArea(s, t, radius) ||
        isSteamGeyserTile(s, x, y)
      ) {
        continue;
      }
      if (s.autonomy?.projects.some((p) => p.site?.x === x && p.site.y === y)) continue;
      if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
      if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
      if (
        offsets.some(([dx, dy]) => {
          const n = s.tiles[y + dy]?.[x + dx];
          return (
            n?.structure?.type === 'door' ||
            n?.structure?.type === 'table' ||
            n?.blueprint?.structure === 'door'
          );
        })
      ) {
        continue;
      }
      const windOut = getWindTurbineOutput(s, x, y);
      if (windOut.clearancePct < 70) continue;
      const overlapsOtherTurbine = existingTurbines.some(
        (wt) => Math.abs(wt.x - x) <= 3 && Math.abs(wt.y - y) <= 1
      );
      const score =
        -windOut.clearancePct * 2 +
        (overlapsOtherTurbine ? 40 : 0) +
        Math.abs(dist - 7) * 0.4;
      candidates.push({ x, y, score });
    }
  }

  candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  for (const pt of candidates.slice(0, 24)) {
    if (
      validSite(s, 'desk', pt, radius) &&
      canColonyReach(s, builder.x, builder.y, pt.x, pt.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, pt.x, pt.y, home, { rejectSolidBlueprintNeighbors: true })
    ) {
      return { x: pt.x, y: pt.y };
    }
  }
  for (const pt of candidates.slice(0, 12)) {
    if (
      canColonyReach(s, builder.x, builder.y, pt.x, pt.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, pt.x, pt.y, home, { rejectSolidBlueprintNeighbors: true })
    ) {
      return { x: pt.x, y: pt.y };
    }
  }
  return null;
}

/** Finds an accessible civic build site for a fuel generator that never occupies a Steam Geyser. */
function findNonGeyserCivicSite(
  s: GameState,
  structure: StructureType,
  radius: number,
  builder: { x: number; y: number }
): Point | null {
  const primary = findCivicBuildSite(s, structure, radius, builder);
  if (primary && !isSteamGeyserTile(s, primary.x, primary.y)) {
    return primary;
  }
  const idx = getColonyIndex(s);
  const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
  const maxR = Math.min(radius, 12);
  const extras: Array<{ x: number; y: number; score: number }> = [];
  for (let y = Math.max(2, home.y - maxR); y <= Math.min(s.height - 3, home.y + maxR); y++) {
    for (let x = Math.max(2, home.x - maxR); x <= Math.min(s.width - 3, home.x + maxR); x++) {
      const dist = Math.hypot(x - home.x, y - home.y);
      if (dist < 2.2 || dist > maxR) continue;
      const t = s.tiles[y]?.[x];
      if (
        !t ||
        !free(t) ||
        t.terrain === 'rich_soil' ||
        isTileEnclosed(s, x, y) ||
        isBlueprintTileAvoided(s, x, y) ||
        !withinArea(s, t, radius) ||
        isSteamGeyserTile(s, x, y)
      ) {
        continue;
      }
      if (s.autonomy?.projects.some((p) => p.site?.x === x && p.site.y === y)) continue;
      if (s.groundItems.some((g) => Math.floor(g.x) === x && Math.floor(g.y) === y)) continue;
      if (s.pawns.some((p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === x && Math.floor(p.y) === y)) continue;
      if (
        offsets.some(([dx, dy]) => {
          const n = s.tiles[y + dy]?.[x + dx];
          return (
            n?.structure?.type === 'door' ||
            n?.structure?.type === 'table' ||
            n?.blueprint?.structure === 'door'
          );
        })
      ) {
        continue;
      }
      extras.push({ x, y, score: dist });
    }
  }
  extras.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  for (const pt of extras.slice(0, 24)) {
    if (
      validSite(s, 'desk', pt, radius) &&
      canColonyReach(s, builder.x, builder.y, pt.x, pt.y, true) &&
      hasReachableWalkableCardinalNeighbor(s, pt.x, pt.y, home, { rejectSolidBlueprintNeighbors: true })
    ) {
      return { x: pt.x, y: pt.y };
    }
  }
  return null;
}

/**
 * Pure multi-phase civilization evaluator (Camp -> Homestead -> Town -> Frontier Power).
 * Inspects real structures, rooms, power grid, defenses, and biome climate readiness.
 */
export function evaluateCivilizationPhase(s: GameState): CivilizationPhaseStatus {
  const idx = getColonyIndex(s);
  const c = idx.structureCounts;
  const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const rooms = analyzeAllRooms(s);
  const power = getColonyPower(s);
  const sunW = s.hour >= 6 && s.hour <= 19 ? 420 * (c.solar_panel ?? 0) : 0;
  const battW = power.storedWh >= 60 ? 320 * (c.battery ?? 0) : 0;
  const powerMarginW = s.weather.type === 'solar_flare' ? 0 : Math.round(sunW + battW - power.demand);

  const hasCampfire = (c.campfire ?? 0) > 0 || (c.stove ?? 0) > 0;
  const hasTable = (c.table ?? 0) > 0;
  const hasDesk = (c.research_bench ?? 0) > 0;
  const hasStove = (c.stove ?? 0) > 0;
  const hasShelf = (c.shelf ?? 0) > 0;
  const productionStations = idx.productionStationCount;
  const hasWorkshop = productionStations > 0;
  const hasProductionHall = rooms.some(
    (r) => r.dynamicFunction === 'production_hall' || (r.baseKind === 'workshop' && r.area >= 9)
  );
  const hasClinic = (c.med_bed ?? 0) > 0;
  const hasColdCellar = hasEnclosedColdCellar(s, rooms);
  const hasSolar = (c.solar_panel ?? 0) > 0;
  const hasBattery = (c.battery ?? 0) > 0;
  const hasClimateControl =
    s.biome === 'tundra'
      ? (c.heater ?? 0) > 0
      : s.biome === 'desert'
        ? (c.cooler ?? 0) > 0 || rooms.some((r) => r.dynamicFunction === 'cellar_storage' || r.dynamicFunction === 'cold_storage')
        : (c.heater ?? 0) > 0 || (c.cooler ?? 0) > 0 || (c.solar_panel ?? 0) > 0;
  const defensiveCover = (c.sandbag ?? 0) + (c.turret ?? 0);
  const stoneWalls = c.stone_wall ?? 0;
  const turrets = c.turret ?? 0;
  const traps = c.spike_trap ?? 0;
  const socialVenues = (c.tavern_bar ?? 0) + (c.hearth_cafe ?? 0) + (c.game_hall ?? 0);
  const hasSocialVenue = socialVenues > 0;
  const hasRecreation = (c.horseshoe_pin ?? 0) > 0 || hasSocialVenue;
  const hasShipReactor = (c.ship_reactor ?? 0) > 0;
  const milestoneYielding = milestoneYieldActive(s);

  const campMet =
    idx.shelteredBeds >= Math.max(1, residents.length) &&
    hasCampfire &&
    idx.stockpileTiles.length > 0 &&
    idx.growTiles.length >= 4;

  const homesteadMet =
    campMet &&
    hasTable &&
    hasDesk &&
    (hasShelf || hasWorkshop || hasStove);

  const townMet =
    homesteadMet &&
    hasSolar &&
    hasBattery &&
    defensiveCover >= 2 &&
    (rooms.length >= 2 || hasClinic || hasRecreation || turrets >= 1);

  const frontierMet =
    townMet &&
    ((c.solar_panel ?? 0) >= 2 || (c.battery ?? 0) >= 2 || hasShipReactor) &&
    (rooms.length >= 3 || idx.shelteredBeds >= Math.max(residents.length + 1, 5) || hasShipReactor) &&
    (hasClinic || hasColdCellar || turrets >= 1 || hasShipReactor);

  const phase: CivilizationPhase = frontierMet
    ? 'frontier_power'
    : townMet
      ? 'town'
      : homesteadMet
        ? 'homestead'
        : 'camp';
  const phaseNumber: 1 | 2 | 3 | 4 =
    phase === 'frontier_power' ? 4 : phase === 'town' ? 3 : phase === 'homestead' ? 2 : 1;
  const label =
    phase === 'frontier_power'
      ? 'Frontier Power'
      : phase === 'town'
        ? 'Town'
        : phase === 'homestead'
          ? 'Homestead'
          : 'Camp';

  const completedObjectives: string[] = [];
  const pendingObjectives: string[] = [];
  const checkObj = (done: boolean, name: string) => (done ? completedObjectives : pendingObjectives).push(name);

  // Phase 1: Camp
  checkObj(idx.shelteredBeds >= Math.max(1, residents.length), 'Sheltered beds');
  checkObj(hasCampfire, 'Hearth / campfire');
  checkObj(idx.stockpileTiles.length > 0, 'Stockpile');
  checkObj(idx.growTiles.length >= 4, 'Food farm');
  // Phase 2: Homestead
  checkObj(hasTable, 'Dining table');
  checkObj(hasDesk, 'Research desk');
  checkObj(hasShelf, 'Warehouse shelves');
  checkObj(hasWorkshop || hasStove, 'Production hall / workshops');
  // Phase 3: Town
  checkObj(hasSolar && hasBattery, 'Solar + battery grid');
  checkObj(defensiveCover >= 2, 'Perimeter cover');
  checkObj(hasClinic, 'Infirmary / clinic');
  checkObj(rooms.length >= 2, 'Private bedrooms');
  checkObj(hasRecreation, 'Tavern / cafe / entertainment hall');
  if (s.biome === 'tundra') checkObj((c.heater ?? 0) > 0, 'Tundra room heating');
  if (s.biome === 'desert') checkObj(hasClimateControl, 'Desert cooling / cellar');
  // Phase 4: Frontier Power
  checkObj(hasColdCellar, 'Cold cellar (<5°C)');
  checkObj((c.solar_panel ?? 0) >= 2 || (c.battery ?? 0) >= 2, 'Power redundancy');
  checkObj(hasShipReactor || Boolean(s.research.unlocked.starship), 'Ship reactor readiness');

  const nextAction = milestoneYielding
    ? 'Yielding discretionary expansion for active milestone construction.'
    : pendingObjectives[0] ?? 'Colony operating at Frontier Power readiness.';

  return {
    phase,
    phaseNumber,
    label,
    biome: s.biome,
    completedObjectives,
    pendingObjectives,
    nextAction,
    milestoneYielding,
    metrics: {
      colonists: residents.length,
      shelteredBeds: idx.shelteredBeds,
      enclosedRooms: rooms.length,
      growTiles: idx.growTiles.length,
      hasCampfire,
      hasTable,
      hasDesk,
      hasStove,
      hasShelf,
      hasWorkshop,
      hasProductionHall,
      productionStations,
      hasClinic,
      hasColdCellar,
      hasSolar,
      hasBattery,
      hasClimateControl,
      defensiveCover,
      stoneWalls,
      turrets,
      traps,
      hasRecreation,
      hasSocialVenue,
      socialVenues,
      powerMarginW,
      hasShipReactor,
    },
  };
}

const civDemandCache = new WeakMap<GameState, { next: number; demand: number }>();

/**
 * Returns honest timber demand (cost + reserve) when a thriving Day 3+ Autopilot colony
 * has a real, clear plot ready for the village hall progression: Production Hall ->
 * Frontier Tavern -> Hearth Cafe -> Entertainment Hall -> Infirmary Clinic (honoring Leader
 * `district_focus`). Respects manual/ask policy, woodTarget === 0, safe trees, reserves,
 * safety, and active milestones.
 */
export function civilizationWoodDemand(s: GameState): number {
  if (!s.autopilot?.enabled || !handsFreeActive(s) || !s.autonomy || s.gameOver || s.victory) return 0;
  const pol = s.autonomy.policy;
  if (pol.woodTarget <= 0 || s.day < 3) return 0;
  if (!goalDelegated(s, 'dorm') || !goalDelegated(s, 'table') || !goalDelegated(s, 'wood')) return 0;
  const cached = civDemandCache.get(s);
  if (cached && cached.next > s.gameTime) return cached.demand;

  const setResult = (demand: number, ttl = 8) => {
    civDemandCache.set(s, { next: s.gameTime + ttl, demand });
    return demand;
  };

  if (unsafeForCivilization(s) || milestoneYieldActive(s)) return setResult(0, 4);
  const ledger = getCivLedger(s);
  if (ledger.active) return setResult(0, 4);
  const idx = getColonyIndex(s);
  const c = idx.structureCounts;
  const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  if (
    residents.length < 2 ||
    idx.shelteredBeds < residents.length ||
    !(c.table ?? 0) ||
    s.resources.meal < residents.length * 2 ||
    idx.blueprints.length > 0
  ) {
    return setResult(0, 5);
  }
  if (s.biome === 'desert' && safeTrees(s, pol.radius).length < 3) {
    return setResult(0, 10);
  }
  if (s.autonomy.projects.some((p) => p.goal !== 'wood' && (p.status === 'gathering' || p.status === 'building'))) {
    return setResult(0, 5);
  }
  const builder = residents.find(
    (p) =>
      availableForAssignment(s, p) &&
      !p.drafted &&
      p.mentalBreakUntil <= s.gameTime &&
      p.roles.builder &&
      p.priorities?.builder !== 0
  );
  if (!builder) return setResult(0, 5);

  const woodReserve = Math.max(pol.reserve, 25);
  const rooms = analyzeAllRooms(s);
  const hasSpaciousProductionHall = rooms.some(
    (r) =>
      r.area >= 9 &&
      (r.dynamicFunction === 'production_hall' || r.baseKind === 'workshop' || r.dynamicFunction === 'workshop')
  );
  const focus = getCivDirectives(s)?.districtFocus ?? 'balanced';

  const adults = residents.filter((p) => (p.age ?? 18) >= 18);
  const riflesOwned =
    adults.filter((p) => WEAPONS[p.weapon].range >= 12).length +
    (s.weaponStash?.rifle ?? 0) +
    (s.weaponStash?.charge_rifle ?? 0);
  const unarmed = riflesOwned < adults.length;
  const unarmored = Boolean(s.research.unlocked.armory) && adults.some((p) => !p.hasArmor);
  const corePowerSteelShield =
    (s.research.unlocked.electricity || s.research.activeTech === 'electricity') &&
    (!(c.solar_panel ?? 0) || !(c.battery ?? 0))
      ? (!(c.solar_panel ?? 0) ? 35 : 0) + (!(c.battery ?? 0) ? 20 : 0)
      : 0;
  const coreReadinessSteelShield = (unarmed ? 36 : 0) + (unarmored ? 20 : 0) + corePowerSteelShield;
  const coreGridReady =
    s.day >= 4 &&
    !unarmed &&
    !unarmored &&
    (c.solar_panel ?? 0) >= 1 &&
    (c.battery ?? 0) >= 1;
  const venueSteelFloor = coreGridReady ? 10 : 30 + coreReadinessSteelShield;

  const checkHallDemand = (kind: ExpansionRoomKind, vetoKey: string): number => {
    if (ledger.vetoedKeys.has(vetoKey)) return 0;
    const shape = EXPANSION_SHAPES[kind];
    if (!findSpaciousHallPlot(s, pol.radius, builder, shape.width, shape.height, 18, roleForExpansionKind(kind))) return 0;
    const need = Math.min(200, expansionRoomCost(kind).wood + woodReserve);
    return s.resources.wood < need ? need : 0;
  };

  if (focus === 'tavern' && !(c.tavern_bar ?? 0)) {
    const need = checkHallDemand('tavern_hall', 'tavern_hall');
    if (need > 0) return setResult(need, 8);
  } else if (focus === 'hearth_cafe' && !(c.hearth_cafe ?? 0) && s.resources.stone >= 10) {
    const need = checkHallDemand('hearth_cafe_hall', 'hearth_cafe_hall');
    if (need > 0) return setResult(need, 8);
  } else if (focus === 'entertainment' && !(c.game_hall ?? 0)) {
    const need = checkHallDemand('entertainment_hall', 'entertainment_hall');
    if (need > 0) return setResult(need, 8);
  }

  // 1. Production Hall (6×5)
  if (!hasSpaciousProductionHall && s.resources.stone < 95) {
    const need = checkHallDemand('production_hall', 'production_hall');
    if (need > 0) return setResult(need, 8);
  }

  // 2. Frontier Tavern Hall (6×5)
  if (!(c.tavern_bar ?? 0) && s.resources.stone < 115 && s.resources.steel >= 8 + venueSteelFloor) {
    const need = checkHallDemand('tavern_hall', 'tavern_hall');
    if (need > 0) return setResult(need, 8);
  }

  // 3. Hearth Cafe Hall (5×5, 0 steel)
  if (!(c.hearth_cafe ?? 0) && s.resources.stone >= 10 && s.resources.stone < 95) {
    const need = checkHallDemand('hearth_cafe_hall', 'hearth_cafe_hall');
    if (need > 0) return setResult(need, 8);
  }

  // 4. Entertainment Hall (6×5)
  if (!(c.game_hall ?? 0) && s.resources.stone < 115 && s.resources.steel >= 6 + venueSteelFloor) {
    const need = checkHallDemand('entertainment_hall', 'entertainment_hall');
    if (need > 0) return setResult(need, 8);
  }

  // 5. Infirmary Clinic (4×4)
  if (
    s.research.unlocked.medicine_craft &&
    !(c.med_bed ?? 0) &&
    s.resources.stone < 69 &&
    s.resources.steel >= 15 + venueSteelFloor
  ) {
    const need = checkHallDemand('clinic', 'clinic_room');
    if (need > 0) return setResult(need, 8);
  }

  return setResult(0, 10);
}

// ============================================================================
// Wave 31 Track 3 — Live Estates, Master Architect Roads, Prison/Burial & Civic Landmarks
// ============================================================================

function mapGrandBlueprintCellsToReal(
  site: Point,
  cells: readonly GrandBlueprintCell[],
  useStone: boolean
): Cell[] {
  const wall: StructureType = useStone ? 'stone_wall' : 'wood_wall';
  const floor: StructureType = useStone ? 'stone_floor' : 'wood_floor';
  const mapped: Cell[] = [];
  for (const cell of cells) {
    let structure: StructureType | null = null;
    if (cell.structure) {
      switch (cell.structure) {
        case 'wood_wall':
          structure = wall;
          break;
        case 'stone_wall':
        case 'steel_wall':
        case 'plasteel_wall':
        case 'embrasure_wall':
          structure = wall;
          break;
        case 'door':
        case 'autodoor':
          structure = 'door';
          break;
        case 'double_bed':
        case 'royal_bed':
        case 'bed':
          structure = 'bed';
          break;
        case 'hospital_bed':
          structure = 'med_bed';
          break;
        case 'dresser':
        case 'end_table':
        case 'shelf':
        case 'medicine_shelf':
        case 'trade_stall':
        case 'sculpture_plinth':
        case 'relic_pedestal':
          structure = 'shelf';
          break;
        case 'table':
        case 'altar':
          structure = 'table';
          break;
        case 'hearth_lamp':
        case 'lantern':
        case 'lamp':
          structure = 'torch';
          break;
        default:
          structure = floor;
          break;
      }
    } else if (cell.floor) {
      structure = cell.floor === 'wood_floor' ? 'wood_floor' : floor;
    }
    if (structure) {
      mapped.push({ x: site.x + cell.dx, y: site.y + cell.dy, structure });
    }
  }
  return mapped;
}

function mapCivicLandmarkCellsToReal(
  site: Point,
  cells: readonly CivicBlueprintCell[]
): Cell[] {
  const mapped: Cell[] = [];
  for (const cell of cells) {
    let structure: StructureType | null = null;
    if (cell.structure) {
      switch (cell.structure) {
        case 'stone_wall':
        case 'steel_wall':
          structure = 'stone_wall';
          break;
        case 'wood_wall':
          structure = 'wood_wall';
          break;
        case 'door':
          structure = 'door';
          break;
        case 'royal_bed':
          structure = 'bed';
          break;
        case 'executive_desk':
        case 'council_table':
        case 'banquet_table':
        case 'speaker_podium':
          structure = 'table';
          break;
        case 'sculpture_plinth':
        case 'colony_banner':
          structure = 'shelf';
          break;
        case 'lantern':
        case 'flower_brazier':
        case 'hearth_arch':
          structure = 'torch';
          break;
        case 'council_chair':
          structure = 'stone_floor';
          break;
        default:
          structure = 'stone_floor';
          break;
      }
    } else if (cell.floor) {
      structure = cell.floor === 'wood_floor' ? 'wood_floor' : 'stone_floor';
    }
    if (structure) {
      mapped.push({ x: site.x + cell.dx, y: site.y + cell.dy, structure });
    }
  }
  return mapped;
}

function collectUpgradeableWallTiles(
  s: GameState,
  radius: number,
  ledger: CivLedger
): {
  woodWalls: UpgradeableTile[];
  stoneWalls: UpgradeableTile[];
  reinforcedSteelCount: number;
} {
  const idx = getColonyIndex(s);
  const woodWalls: UpgradeableTile[] = [];
  const stoneWalls: UpgradeableTile[] = [];
  let reinforcedSteelCount = 0;

  const isWallAdjacentToEnclosed = (x: number, y: number): boolean =>
    offsets.some(([dx, dy]) => isTileEnclosed(s, x + dx, y + dy));

  for (const t of idx.structureTiles.wood_wall ?? []) {
    if (!t.structure || t.blueprint || !withinArea(s, t, radius)) continue;
    const role = isWallAdjacentToEnclosed(t.x, t.y) ? 'hall' : 'perimeter';
    woodWalls.push({
      x: t.x,
      y: t.y,
      kind: 'wood_wall',
      role,
      hpRatio: t.structure.maxHp > 0 ? t.structure.hp / t.structure.maxHp : 1,
    });
  }

  for (const t of idx.structureTiles.stone_wall ?? []) {
    if (!t.structure || t.blueprint || !withinArea(s, t, radius)) continue;
    const key = `${t.x},${t.y}`;
    if (
      t.structure.qualityTitle === 'Reinforced Steel Citadel' ||
      ledger.steelReinforcedWalls.has(key)
    ) {
      reinforcedSteelCount++;
      continue;
    }
    const role = isWallAdjacentToEnclosed(t.x, t.y) ? 'hall' : 'perimeter';
    stoneWalls.push({
      x: t.x,
      y: t.y,
      kind: 'stone_wall',
      role,
      hpRatio: t.structure.maxHp > 0 ? t.structure.hp / t.structure.maxHp : 1,
    });
  }

  woodWalls.sort((a, b) => a.y - b.y || a.x - b.x);
  stoneWalls.sort((a, b) => a.y - b.y || a.x - b.x);
  return { woodWalls, stoneWalls, reinforcedSteelCount };
}

function buildLiveCivilizationSnapshot(
  s: GameState,
  ledger: CivLedger,
  radius: number
): CivilizationSnapshot {
  const idx = getColonyIndex(s);
  const c = idx.structureCounts;
  const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const unlockedTech = Object.entries(s.research.unlocked)
    .filter(([, unlocked]) => Boolean(unlocked))
    .map(([techId]) => techId);
  const wallScan = collectUpgradeableWallTiles(s, radius, ledger);
  let woodFloorCount = 0;
  let stoneFloorCount = 0;
  for (let y = 0; y < s.height; y++) {
    const row = s.tiles[y];
    for (let x = 0; x < s.width; x++) {
      const terrain = row[x].terrain;
      if (terrain === 'wood_floor') woodFloorCount++;
      else if (terrain === 'stone_floor') stoneFloorCount++;
    }
  }
  const pwr = getColonyPower(s);
  return {
    day: s.day,
    population: Math.max(1, residents.length),
    marriedCouples: getColonyCouples(s).length,
    unlockedTech,
    resources: {
      wood: s.resources.wood,
      stone: s.resources.stone,
      steel: s.resources.steel,
      component: s.resources.component ?? 0,
      chemfuel: s.resources.chemfuel ?? 0,
      silver: s.resources.silver ?? 0,
    },
    woodWallCount: c.wood_wall ?? 0,
    stoneWallCount: c.stone_wall ?? 0,
    steelWallCount: wallScan.reinforcedSteelCount,
    woodFloorCount,
    stoneFloorCount,
    doorCount: c.door ?? 0,
    builtBlueprints: { ...ledger.archEvoState.builtBlueprints },
    powerSurplusW: pwr.generated - pwr.demand,
    existingWalls: [...wallScan.woodWalls, ...wallScan.stoneWalls],
  };
}

export interface LiveEstatesCivicStatus {
  architectureTier: ArchitectureTier;
  woodWalls: number;
  stoneWalls: number;
  steelReinforcedWalls: number;
  builtGrandBlueprints: Partial<Record<GrandBlueprintId, number>>;
  completedCivicLandmarks: CivicLandmarkId[];
  hasPrisonCell: boolean;
  graveCount: number;
  unburiedFallenCount: number;
  masterArchitectName: string | null;
  roadCivicPrideScore: number;
}

export function getLiveEstatesCivicStatus(s: GameState): LiveEstatesCivicStatus {
  const ledger = getCivLedger(s);
  const idx = getColonyIndex(s);
  const radius = s.autonomy?.policy.radius ?? 24;
  const snapshot = buildLiveCivilizationSnapshot(s, ledger, radius);
  const tier = determineArchitectureTier(snapshot);
  const plan = planColonyRoadNetwork(s, ledger.acnState);
  const pride = computeColonyCivicPride(s, ledger.acnState, plan);
  const civicIds: CivicLandmarkId[] = ['mayor_manor', 'council_hall', 'wedding_pavilion'];
  const completedCivicLandmarks = civicIds.filter((id) => ledger.completedKeys.has(id));
  const fallenCount = s.pawns.filter((p) => p.faction === 'colony' && p.dead).length;
  const graveCount = idx.structureCounts.grave ?? 0;
  return {
    architectureTier: tier,
    woodWalls: snapshot.woodWallCount,
    stoneWalls: snapshot.stoneWallCount,
    steelReinforcedWalls: snapshot.steelWallCount,
    builtGrandBlueprints: { ...ledger.archEvoState.builtBlueprints },
    completedCivicLandmarks,
    hasPrisonCell: (idx.structureCounts.prison_bed ?? 0) > 0,
    graveCount,
    unburiedFallenCount: Math.max(0, fallenCount - graveCount),
    masterArchitectName: ledger.acnState.architectName,
    roadCivicPrideScore: pride.civicPrideScore,
  };
}

/**
 * Steps autonomous breach repair and Phase 2-4 biome-aware multi-district civilization builds
 * (District 1: Production Hall & craft workshops; District 2: Frontier Tavern, Hearth Cafe &
 * Entertainment Hall; District 3: Stone Fortifications; plus clinic, cooling, power & defenses)
 * using 100% honest resources and real builder labor.
 */
export function stepCivilizationArchitect(s: GameState): boolean {
  if (!s.autonomy || !handsFreeActive(s) || s.gameOver || s.victory) return false;
  if (s.day >= STUCK_BLUEPRINT_SWEEP_MIN_DAY) {
    sweepStuckUnreachableBlueprints(s);
  }
  const ledger = getCivLedger(s);
  if (s.gameTime < ledger.nextGatherCheckAt - 12) {
    ledger.nextGatherCheckAt = 0;
  }
  // Wave 57 Track 3 (Day 4+): Non-blocking Proactive Mining/Chopping Designations run BEFORE
  // `if (ledger.active)` and BEFORE `ledger.nextCheck` so pending blueprints or shelteredBeds
  // Catch-22 NEVER block woodcutting & mining!
  if (
    s.day >= PROACTIVE_GATHERING_MIN_DAY &&
    s.autopilot?.enabled === true &&
    s.gameTime >= ledger.nextGatherCheckAt
  ) {
    ledger.nextGatherCheckAt = s.gameTime + 12;
    stepProactiveResourceGathering(s);
  }
  const idx = getColonyIndex(s);
  const pol = s.autonomy.policy;
  const hostilesPresent =
    !!s.defense ||
    !!s.pendingRaidNegotiation ||
    !!idx.fireTiles.length ||
    s.pawns.some(
      (p) => !p.dead && !p.downed && !p.fleeing && isAtCamp(p) && (p.faction === 'raider' || p.faction === 'animal')
    );

  // 1. Track any active civ-* build order (detect completion, player cancellation, or stale deadlock).
  if (ledger.active) {
    const order = ledger.active;
    let done = 0;
    let pending = 0;
    let blueprintProgressSum = 0;
    for (const cell of order.orders) {
      const t = s.tiles[cell.y]?.[cell.x];
      if (!t) continue;
      const built =
        cell.structure === 'stone_floor'
          ? t.terrain === 'stone_floor'
          : cell.structure === 'wood_floor'
            ? paved(t)
            : t.structure?.type === cell.structure;
      if (built) done++;
      else if (t.blueprint?.projectId === order.id && t.blueprint.structure === cell.structure) {
        pending++;
        blueprintProgressSum += t.blueprint.progress ?? 0;
      }
    }
    if (done === order.orders.length) {
      ledger.completedKeys.add(order.key);
      if (
        order.key === 'indoor_supply_depot' ||
        order.key === 'cold_cellar_room' ||
        order.key === 'granary_cold_storage' ||
        order.key === 'armory_wardrobe_vault' ||
        order.key === 'materials_warehouse'
      ) {
        designateIndoorDepotStockpileTiles(s, order.orders);
      }
      if (order.key.startsWith('grand_estate_')) {
        ledger.archEvoState.builtBlueprints.grand_family_estate =
          (ledger.archEvoState.builtBlueprints.grand_family_estate ?? 0) + 1;
      } else if (order.key === 'grand_market_hall') {
        ledger.archEvoState.builtBlueprints.great_market_hall =
          (ledger.archEvoState.builtBlueprints.great_market_hall ?? 0) + 1;
      } else if (order.key.startsWith('wall_tier_stone_')) {
        ledger.archEvoState.totalWallsUpgradedToStone += order.orders.length;
      }
      if (order.orders.length >= 12) {
        // Automatically verify roof span on newly completed spacious halls (installs paid pillars ONLY if needed).
        ensureHallRoofSupport(s);
      }
      const anchor = order.orders[0];
      const builtBy = anchor ? s.tiles[anchor.y]?.[anchor.x]?.structure?.history?.builtById : undefined;
      if (builtBy) {
        emitLiving(s, {
          kind: 'effect',
          actor: builtBy,
          plan: order.id,
          decision: order.decision,
          action: 'build',
          text: `${order.label} complete.`,
          before: 'Blueprint',
          after: order.label,
          x: anchor.x,
          y: anchor.y,
        });
      }
      ledger.active = null;
      return true;
    }
    if (done + pending < order.orders.length) {
      const isBreachRepair = order.key.startsWith('breach-');
      const isShipStep = order.key.startsWith('ship_');
      if (!hostilesPresent && !idx.fireTiles.length) {
        if (isBreachRepair) {
          // Never permanently veto breach repairs; only pause briefly after calm player cancellation.
          ledger.breachCooldownUntil.set(order.key, s.gameTime + 60);
        } else if (isShipStep) {
          // Never permanently veto modular starship steps (`ship_reactor`, `ship_beam_*`, `ship_engine_*`,
          // `ship_ai_core_*`, `ship_casket_*`): honor a brief calm cancellation pause, then allow retry!
          if (s.gameTime - order.createdAt > 1.5) {
            ledger.shipCooldownUntil.set(order.key, s.gameTime + 90);
          }
        } else if (s.gameTime - order.createdAt > 1.5) {
          // Player cancelled or altered blueprint during calm conditions -> honor takeover and veto key!
          ledger.vetoedKeys.add(order.key);
        }
      }
      ledger.active = null;
      return false;
    }
    // Anti-stall stale blueprint unblocker: if zero progress for >120s with no reachable builder (or >240s hard cap),
    // cleanly cancel pending blueprints (refunding exact paid cost) and release ledger.active so architect never freezes!
    const progressScore = done * 1000 + blueprintProgressSum;
    if (order.lastProgressScore === undefined) {
      order.lastProgressScore = progressScore;
      order.lastProgressAt = progressScore > 0 ? s.gameTime : order.createdAt;
    } else if (progressScore > order.lastProgressScore) {
      order.lastProgressScore = progressScore;
      order.lastProgressAt = s.gameTime;
    }
    const stalledFor = s.gameTime - (order.lastProgressAt ?? order.createdAt);
    if (stalledFor > 120) {
      const pendingCells = order.orders.filter((cell) => {
        const t = s.tiles[cell.y]?.[cell.x];
        return t?.blueprint?.projectId === order.id && t.blueprint.structure === cell.structure;
      });
      const activeBuilderWorking = s.pawns.some(
        (p) =>
          p.faction === 'colony' &&
          !p.dead &&
          !p.downed &&
          isAtCamp(p) &&
          p.job.type === 'build' &&
          pendingCells.some((c) => c.x === p.job.targetX && c.y === p.job.targetY)
      );
      const hasReachableBuilder =
        activeBuilderWorking ||
        s.pawns.some(
          (p) =>
            p.faction === 'colony' &&
            !p.dead &&
            !p.downed &&
            !p.drafted &&
            isAtCamp(p) &&
            p.roles.builder &&
            p.priorities?.builder !== 0 &&
            p.mentalBreakUntil <= s.gameTime &&
            pendingCells.some((c) => canColonyReach(s, p.x, p.y, c.x, c.y, true))
        );
      if (!hasReachableBuilder || stalledFor > 240) {
        for (const cell of pendingCells) {
          applyToolAtTile(s, cell.x, cell.y, { category: 'orders', action: 'cancel' }, true);
        }
        ledger.active = null;
        return false;
      }
    }
    return false;
  }

  // 2. Emergency Breached Shelter Wall Repair (1-4 wall/door tiles around exposed beds).
  // Prevents raid wall breaches from zeroing shelteredBeds, stalling readiness, or wasting 139 wood on duplicate dorms!
  if (
    !hostilesPresent &&
    idx.totalBeds - idx.shelteredBeds > 0 &&
    idx.blueprints.length === 0 &&
    goalDelegated(s, 'dorm')
  ) {
    const patchCells = findBreachedShelterCells(s, pol.radius);
    if (patchCells && patchCells.length > 0) {
      const woodCost = patchCells.reduce((sum, c) => sum + (STRUCTURES[c.structure].cost.wood ?? 0), 0);
      const stoneCost = patchCells.reduce((sum, c) => sum + (STRUCTURES[c.structure].cost.stone ?? 0), 0);
      const patchKey = `breach-${patchCells[0].x}-${patchCells[0].y}`;
      const cooldownUntil = ledger.breachCooldownUntil.get(patchKey) ?? 0;
      const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
      const builder = residents.find(
        (p) =>
          availableForAssignment(s, p) &&
          !p.drafted &&
          p.hp >= 35 &&
          p.bleeding <= 0.15 &&
          p.mentalBreakUntil <= s.gameTime &&
          p.roles.builder &&
          p.priorities?.builder !== 0
      );
      const hasWood = woodCost === 0 || s.resources.wood >= woodCost + Math.min(pol.reserve, 5);
      if (
        builder &&
        s.gameTime >= cooldownUntil &&
        !ledger.vetoedKeys.has(patchKey) &&
        hasWood &&
        s.resources.stone >= stoneCost
      ) {
        const orderId = `civ-breach-${++ledger.serial}`;
        const placed: Cell[] = [];
        for (const c of patchCells) {
          if (!applyToolAtTile(s, c.x, c.y, { category: 'build', structure: c.structure }, true)) {
            for (const prev of placed) applyToolAtTile(s, prev.x, prev.y, { category: 'orders', action: 'cancel' }, true);
            return false;
          }
          s.tiles[c.y][c.x].blueprint!.projectId = orderId;
          placed.push(c);
        }
        const decision = emitLiving(s, {
          kind: 'decision',
          actor: builder.id,
          plan: orderId,
          action: 'build',
          choice: 'Patch shelter wall',
          text: `Patching ${placed.length} breached shelter wall tile${placed.length > 1 ? 's' : ''} (${woodCost} wood${stoneCost > 0 ? `, ${stoneCost} stone` : ''}).`,
          why: 'Re-enclose existing beds before spending wood on a new dorm.',
          x: placed[0].x,
          y: placed[0].y,
        });
        ledger.active = {
          id: orderId,
          key: patchKey,
          label: 'Shelter wall patch',
          orders: placed,
          decision,
          createdAt: s.gameTime,
        };
        return true;
      }
    }
  }

  // 2b. Universal Breached-Building Wall Repair (Production Halls, Taverns, Cafes, Indoor Depots, Clinics & large halls).
  if (!hostilesPresent && idx.blueprints.length === 0 && goalDelegated(s, 'dorm')) {
    const patchCells = findBreachedColonyWallCells(s, pol.radius);
    if (patchCells && patchCells.length > 0) {
      const woodCost = patchCells.reduce((sum, c) => sum + (STRUCTURES[c.structure].cost.wood ?? 0), 0);
      const stoneCost = patchCells.reduce((sum, c) => sum + (STRUCTURES[c.structure].cost.stone ?? 0), 0);
      const patchKey = `breach-${patchCells[0].x}-${patchCells[0].y}`;
      const cooldownUntil = ledger.breachCooldownUntil.get(patchKey) ?? 0;
      const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
      const builder = residents.find(
        (p) =>
          availableForAssignment(s, p) &&
          !p.drafted &&
          p.hp >= 35 &&
          p.bleeding <= 0.15 &&
          p.mentalBreakUntil <= s.gameTime &&
          p.roles.builder &&
          p.priorities?.builder !== 0
      );
      const hasWood = woodCost === 0 || s.resources.wood >= woodCost + Math.min(pol.reserve, 5);
      if (builder && s.gameTime >= cooldownUntil && hasWood && s.resources.stone >= stoneCost) {
        const orderId = `civ-breach-wall-${++ledger.serial}`;
        const placed: Cell[] = [];
        for (const c of patchCells) {
          if (!applyToolAtTile(s, c.x, c.y, { category: 'build', structure: c.structure }, true)) {
            for (const prev of placed) applyToolAtTile(s, prev.x, prev.y, { category: 'orders', action: 'cancel' }, true);
            return false;
          }
          s.tiles[c.y][c.x].blueprint!.projectId = orderId;
          placed.push(c);
        }
        const costParts: string[] = [];
        if (stoneCost > 0) costParts.push(`${stoneCost} stone`);
        if (woodCost > 0) costParts.push(`${woodCost} wood`);
        const decision = emitLiving(s, {
          kind: 'decision',
          actor: builder.id,
          plan: orderId,
          action: 'build',
          choice: 'Patch breached building wall',
          text: `Patching ${placed.length} breached building wall tile${placed.length > 1 ? 's' : ''}${costParts.length ? ` (${costParts.join(', ')})` : ''}.`,
          why: 'Seal wall breaches across halls, workshops, taverns, clinics, and depots.',
          x: placed[0].x,
          y: placed[0].y,
        });
        ledger.active = {
          id: orderId,
          key: patchKey,
          label: 'Building wall patch',
          orders: placed,
          decision,
          createdAt: s.gameTime,
        };
        return true;
      }
    }
  }

  // 3. Throttle discretionary Phase 2-4 Civilization Architect checks.
  if (s.gameTime < ledger.nextCheck) return false;
  ledger.nextCheck = s.gameTime + 2.5;

  if (s.day < 2 || unsafeForCivilization(s)) return false;

  // Wave 47 Track 1 (Day 8+): Non-blocking Stockpile Bay Expansion (proactive gathering now runs at Day 4+ before ledger.active).
  if (s.day >= STOCKPILE_EXPAND_MIN_DAY && s.autopilot?.enabled === true) {
    if (s.gameTime >= ledger.nextStockpileExpandAt) {
      ledger.nextStockpileExpandAt = s.gameTime + 15;
      expandColonyStockpiles(s, 6);
    }
  }

  const c = idx.structureCounts;
  const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));

  // 3a. Autonomous Modular Starship Launch Ignition (Wave 30 Day 30+ Deadlock Fix):
  // Once Day >= 14, Autopilot enabled, starship tech unlocked, all 5 connected ship systems complete,
  // powered (+200W reactor load), safe camp, and food stocked (meal >= residents * 3), ignite launch!
  let completedShipNeedsLaunchPower = false;
  if (
    s.day >= 14 &&
    handsFreeActive(s) &&
    s.autopilot?.enabled === true &&
    s.research.unlocked.starship &&
    !s.shipLaunch?.active &&
    !s.victory &&
    !s.gameOver &&
    !hostilesPresent &&
    s.weather.type !== 'solar_flare' &&
    goalDelegated(s, 'dorm') &&
    residents.length >= 1 &&
    s.resources.meal >= residents.length * 3
  ) {
    const checklist = getModularShipChecklist(s);
    if (checklist.hullComplete) {
      const pwr = getColonyPower(s);
      const solarEstimate = s.hour >= 6 && s.hour <= 19 ? (c.solar_panel ?? 0) * 420 : 0;
      const batterySupply = pwr.storedWh >= 60 ? (c.battery ?? 0) * 320 : 0;
      const hasSolarBatteryLaunchPower = solarEstimate + batterySupply >= pwr.demand + 200;
      const hasReactorPower =
        pwr.powered && (pwr.generated >= pwr.demand + 200 || hasSolarBatteryLaunchPower);
      if (hasReactorPower && startShipLaunch(s)) {
        const actor = residents[0];
        const rx = checklist.reactorTile?.x ?? Math.floor(actor.x);
        const ry = checklist.reactorTile?.y ?? Math.floor(actor.y);
        emitLiving(s, {
          kind: 'decision',
          actor: actor.id,
          plan: `civ-ship-launch-${++ledger.serial}`,
          action: 'build',
          choice: 'Ignite Modular Starship',
          text: 'All 5 modular starship systems verified & powered — igniting orbital launch sequence.',
          why: 'Endgame colony is stocked, powered, and safe for autonomous starship launch.',
          x: rx,
          y: ry,
        });
        return true;
      }
      if (!hasReactorPower || !hasSolarBatteryLaunchPower) {
        completedShipNeedsLaunchPower = true;
      }
    }
  }

  if (
    residents.length < 2 ||
    idx.shelteredBeds < residents.length ||
    !(c.research_bench ?? 0) ||
    !(c.table ?? 0) ||
    s.resources.meal < residents.length * 2 ||
    idx.blueprints.length > 0
  ) {
    return false;
  }
  if (
    s.autonomy.projects.some(
      (p) => p.status === 'gathering' || p.status === 'building' || (p.status === 'proposed' && !p.blocked)
    )
  ) {
    return false;
  }
  const builder = residents
    .filter(
      (p) =>
        availableForAssignment(s, p) &&
        !p.drafted &&
        p.mentalBreakUntil <= s.gameTime &&
        p.roles.builder &&
        p.priorities?.builder !== 0
    )
    .sort((a, b) => b.skills.construction - a.skills.construction)[0];
  if (!builder) return false;

  // If Modular Starship hull is complete but needs +200W launch power, prioritize a real-cost Solar Panel / Battery!
  if (completedShipNeedsLaunchPower && s.research.unlocked.electricity) {
    const wantBattery = (c.solar_panel ?? 0) > (c.battery ?? 0) + 1;
    const pStruct: StructureType = wantBattery ? 'battery' : 'solar_panel';
    const pGoal: Goal = wantBattery ? 'battery' : 'solar_panel';
    const pCost = STRUCTURES[pStruct].cost;
    if (
      goalDelegated(s, pGoal) &&
      s.resources.steel >= (pCost.steel ?? 0) + 15 &&
      s.resources.wood >= (pCost.wood ?? 0) + pol.reserve
    ) {
      const site = findCivicBuildSite(s, pStruct, pol.radius, builder);
      if (site && applyToolAtTile(s, site.x, site.y, { category: 'build', structure: pStruct }, true)) {
        const orderId = `civ-ship-power-${++ledger.serial}`;
        s.tiles[site.y][site.x].blueprint!.projectId = orderId;
        const label = wantBattery ? 'Starship Launch Battery' : 'Starship Launch Solar Panel';
        const decision = emitLiving(s, {
          kind: 'decision',
          actor: builder.id,
          plan: orderId,
          action: 'build',
          choice: label,
          text: `Adding ${label.toLowerCase()} to meet the +200W Starship launch power requirement.`,
          why: 'Modular Starship hull is complete and awaiting +200W grid headroom for ignition.',
          x: site.x,
          y: site.y,
        });
        ledger.active = {
          id: orderId,
          key: `ship_launch_power_${ledger.serial}`,
          label,
          orders: [{ x: site.x, y: site.y, structure: pStruct }],
          decision,
          createdAt: s.gameTime,
        };
        return true;
      }
    }
  }

  // Late-Game Autopilot Modular Starship Assembly (Wave 23 Track 4 + Wave 47 Unblocked Hull Completion):
  // Runs ONLY after `starship` tech is unlocked, core production/social/indoor depot halls exist,
  // and the colony holds strong reserves (steel >= 80, wood >= 60, stone >= 40 for reactor; exact part cost
  // + modest reserves once reactor is anchored so beams/caskets never stall on 40 stone!).
  if (
    s.research.unlocked.starship &&
    !s.shipLaunch?.active &&
    !s.victory &&
    !s.gameOver &&
    goalDelegated(s, 'dorm') &&
    goalDelegated(s, 'table')
  ) {
    const irrigatorBlocking =
      Boolean(s.milestones?.irrigator && !s.milestones.irrigator.done) ||
      (Boolean(s.research.unlocked.irrigation) &&
        !(c.irrigator ?? 0) &&
        Boolean(s.autopilot?.enabled) &&
        (c.solar_panel ?? 0) > 0 &&
        (c.battery ?? 0) > 0 &&
        idx.growTiles.length >= 4);
    const milestoneReactorPending = Boolean(s.milestones?.ship_reactor && !s.milestones.ship_reactor.done);
    if (!irrigatorBlocking && !milestoneReactorPending) {
      const shipRooms = analyzeAllRooms(s);
      const hasCoreProd =
        idx.productionStationCount >= 2 ||
        shipRooms.some(
          (r) =>
            r.area >= 9 &&
            (r.dynamicFunction === 'production_hall' ||
              r.baseKind === 'workshop' ||
              r.dynamicFunction === 'workshop')
        );
      const hasSocialVenue =
        (c.tavern_bar ?? 0) > 0 || (c.hearth_cafe ?? 0) > 0 || (c.game_hall ?? 0) > 0;
      const hull = inspectAutopilotShipHull(s);
      const initialReactorReservesMet =
        hull.reactor >= 1 ||
        (s.resources.steel >= 80 && s.resources.wood >= 60 && s.resources.stone >= 40);
      const coreDistrictsMet =
        hull.reactor >= 1 || (hasCoreProd && hasSocialVenue && hasIndoorSupplyDepot(s));

      if (coreDistrictsMet && initialReactorReservesMet) {
        // Clear any stale `ship_*` vetoes so no modular starship part can stay permanently deadlocked!
        for (const vk of Array.from(ledger.vetoedKeys)) {
          if (vk.startsWith('ship_')) ledger.vetoedKeys.delete(vk);
        }
        const shipStepCoolingDown = (key: string): boolean => {
          const until = ledger.shipCooldownUntil.get(key);
          if (until === undefined) return false;
          if (s.gameTime >= until) {
            ledger.shipCooldownUntil.delete(key);
            return false;
          }
          return true;
        };

        if (!hull.ready) {
          let nextPart: ModularShipPart | null = null;
          let stepKey = '';
          let label = '';
          let why = '';
          if (hull.reactor < 1) {
            nextPart = 'ship_reactor';
            stepKey = 'ship_reactor';
            label = 'Ship Reactor Core';
            why = 'Endgame Modular Starship: anchor the central fusion reactor on open flat ground.';
          } else if (hull.beams < 2) {
            nextPart = 'ship_beam';
            stepKey = `ship_beam_${hull.beams + 1}`;
            label = 'Ship Structural Beam';
            why = 'Endgame Modular Starship: extend the orthogonal structural spine from the reactor.';
          } else if (hull.engines < 2) {
            nextPart = 'ship_engine';
            stepKey = `ship_engine_${hull.engines + 1}`;
            label = 'Ship Thruster Engine';
            why = 'Endgame Modular Starship: attach an orbital thruster nacelle to the connected hull.';
          } else if (hull.aiCores < 1) {
            nextPart = 'ship_ai_core';
            stepKey = 'ship_ai_core_1';
            label = 'Ship Computer & Sensor Core';
            why = 'Endgame Modular Starship: install the orbital flight computer and sensor core on the hull.';
          } else if (hull.caskets < hull.requiredCaskets) {
            nextPart = 'ship_casket';
            stepKey = `ship_casket_${hull.caskets + 1}`;
            label = 'Ship Cryptosleep Casket';
            why = 'Endgame Modular Starship: connect a pressurized cryptosleep stasis pod to the hull.';
          }

          if (nextPart && !shipStepCoolingDown(stepKey)) {
            let chosenPart: ModularShipPart = nextPart;
            let chosenKey = stepKey;
            let chosenLabel = label;
            let chosenWhy = why;
            let site =
              chosenPart === 'ship_reactor'
                ? findModularShipReactorSite(s, pol.radius, builder)
                : findConnectedShipModuleSite(s, hull, chosenPart, pol.radius, builder);

            // If crowded terrain blocks attachment of remaining caskets/engines/AI core, extend spine up to 6 beams!
            if (!site && chosenPart !== 'ship_reactor' && chosenPart !== 'ship_beam' && hull.beams < 6) {
              const extKey = `ship_beam_ext_${hull.beams + 1}`;
              if (!shipStepCoolingDown(extKey)) {
                const extSite =
                  findConnectedShipModuleSite(s, hull, 'ship_beam', pol.radius, builder) ??
                  findConnectedShipModuleSite(s, hull, 'ship_beam', pol.radius, builder, { ignoreAvoided: true });
                if (extSite) {
                  chosenPart = 'ship_beam';
                  chosenKey = extKey;
                  chosenLabel = 'Ship Structural Beam Extension';
                  chosenWhy = 'Extend the orthogonal starship spine to open attachment ports for remaining modules.';
                  site = extSite;
                }
              }
            }

            // Final anti-deadlock fallback: if a temporary tile-avoidance entry hid the only remaining slot, retry it.
            if (!site && chosenPart !== 'ship_reactor') {
              site = findConnectedShipModuleSite(s, hull, chosenPart, pol.radius, builder, { ignoreAvoided: true });
            }

            const def = getModularShipDef(chosenPart);
            if (def && site) {
              const needWood =
                hull.reactor < 1
                  ? Math.max(60, (def.cost.wood ?? 0) + pol.reserve)
                  : Math.max(16, (def.cost.wood ?? 0) + Math.min(pol.reserve, 12));
              const needSteel =
                hull.reactor < 1
                  ? Math.max(80, def.cost.steel ?? 0)
                  : Math.max(30, (def.cost.steel ?? 0) + 8);
              const needStone =
                hull.reactor < 1 ? Math.max(40, def.cost.stone ?? 0) : def.cost.stone ?? 0;
              if (
                s.resources.wood >= needWood &&
                s.resources.steel >= needSteel &&
                s.resources.stone >= needStone &&
                applyToolAtTile(s, site.x, site.y, { category: 'build', structure: chosenPart as StructureType }, true)
              ) {
                const orderId = `civ-${chosenKey}-${++ledger.serial}`;
                s.tiles[site.y][site.x].blueprint!.projectId = orderId;
                civDemandCache.delete(s);
                const decision = emitLiving(s, {
                  kind: 'decision',
                  actor: builder.id,
                  plan: orderId,
                  action: 'build',
                  choice: chosenLabel,
                  text: `Assembling ${chosenLabel.toLowerCase()} for the modular starship.`,
                  why: chosenWhy,
                  x: site.x,
                  y: site.y,
                });
                ledger.active = {
                  id: orderId,
                  key: chosenKey,
                  label: chosenLabel,
                  orders: [{ x: site.x, y: site.y, structure: chosenPart as StructureType }],
                  decision,
                  createdAt: s.gameTime,
                };
                return true;
              }
            }
          }
        }
      }
    }
  }

  if (milestoneYieldActive(s)) return false;

  const power = getColonyPower(s);
  const woodReserve = Math.max(pol.reserve, 25);
  const steelReserve = 30;
  // Combat-Readiness Steel Shield: never steal steel needed by readiness.ts for
  // Bolt Rifles, Composite Vests, or Arc-Rail Carbines before the crew is equipped!
  const adults = residents.filter((p) => (p.age ?? 18) >= 18);
  const riflesOwned =
    adults.filter((p) => WEAPONS[p.weapon].range >= 12).length +
    (s.weaponStash?.rifle ?? 0) +
    (s.weaponStash?.charge_rifle ?? 0);
  const unarmed = riflesOwned < adults.length;
  const unarmored = Boolean(s.research.unlocked.armory) && adults.some((p) => !p.hasArmor);
  const carbinesOwned =
    (s.weaponStash?.charge_rifle ?? 0) + adults.filter((p) => p.weapon === 'charge_rifle').length;
  const wantsCarbine = Boolean(s.research.unlocked.armory) && carbinesOwned < Math.min(3, adults.length);
  const corePowerSteelShield =
    (s.research.unlocked.electricity || s.research.activeTech === 'electricity') &&
    (!(c.solar_panel ?? 0) || !(c.battery ?? 0))
      ? (!(c.solar_panel ?? 0) ? 35 : 0) + (!(c.battery ?? 0) ? 20 : 0)
      : 0;
  const coreReadinessSteelShield = (unarmed ? 36 : 0) + (unarmored ? 20 : 0) + corePowerSteelShield;
  const readinessSteelShield = coreReadinessSteelShield + (wantsCarbine ? 55 : 0);
  // Once core power grid (solar + battery), rifles, and armory vests are online,
  // allow low-steel civic benches (mill/herb_bench/loom) and social venues (game_hall/tavern_bar)
  // to build without requiring a 30+55 luxury carbine steel hoard on ore-tight maps.
  const coreGridAndRiflesReady =
    s.day >= 4 &&
    !unarmed &&
    !unarmored &&
    (c.solar_panel ?? 0) >= 1 &&
    (c.battery ?? 0) >= 1;
  // Day 6-10 5-raider survival hardening: require core grid + rifles/armor AND either
  // at least min(residents, 3) colonists equipped with rifles/SMGs or a built Auto-Turret
  // (when Precision Turrets is unlocked) before spending steel on non-combat Cold Cellar / Clinic!
  const rangedFirearmsEquipped = adults.filter(
    (p) => p.weapon === 'rifle' || p.weapon === 'smg' || p.weapon === 'charge_rifle'
  ).length;
  const rangedGoal = Math.min(residents.length, 3);
  const turretBuilt = (c.turret ?? 0) >= 1;
  const combatReadyForDay6to10Steel =
    s.day < 6 ||
    s.day > 10 ||
    (coreGridAndRiflesReady &&
      (rangedFirearmsEquipped >= rangedGoal || (Boolean(s.research.unlocked.precision_turrets) && turretBuilt)) &&
      (!s.research.unlocked.precision_turrets || turretBuilt));

  const placeSingle = (
    key: string,
    structure: StructureType,
    site: Point | null,
    label: string,
    why: string,
    extraSteelShield = 0,
    baseSteelReserve = steelReserve,
    requireWoodReserve = true
  ): boolean => {
    if (!site || ledger.vetoedKeys.has(key)) return false;
    const cost = STRUCTURES[structure].cost;
    const needW = (cost.wood ?? 0) > 0 || requireWoodReserve ? (cost.wood ?? 0) + woodReserve : 0;
    const needS = (cost.steel ?? 0) > 0 ? (cost.steel ?? 0) + baseSteelReserve + extraSteelShield : 0;
    const needSt = cost.stone ?? 0;
    const needComp = cost.component ?? 0;
    const needSilver = cost.silver ?? 0;
    if (
      s.resources.wood < needW ||
      s.resources.steel < needS ||
      s.resources.stone < needSt ||
      (needComp > 0 && (s.resources.component ?? 0) < needComp) ||
      (needSilver > 0 && (s.resources.silver ?? 0) < needSilver)
    ) return false;
    if (!applyToolAtTile(s, site.x, site.y, { category: 'build', structure }, true)) return false;
    const orderId = `civ-${key}-${++ledger.serial}`;
    s.tiles[site.y][site.x].blueprint!.projectId = orderId;
    civDemandCache.delete(s);
    const decision = emitLiving(s, {
      kind: 'decision',
      actor: builder.id,
      plan: orderId,
      action: 'build',
      choice: label,
      text: `Building ${label.toLowerCase()} for colony growth.`,
      why,
      x: site.x,
      y: site.y,
    });
    ledger.active = {
      id: orderId,
      key,
      label,
      orders: [{ x: site.x, y: site.y, structure }],
      decision,
      createdAt: s.gameTime,
    };
    return true;
  };

  const placeMulti = (
    key: string,
    orders: Cell[],
    label: string,
    why: string,
    extraSteelShield = readinessSteelShield,
    baseSteelReserve = steelReserve,
    stoneReserve = 10
  ): boolean => {
    if (!orders.length || ledger.vetoedKeys.has(key) || ledger.completedKeys.has(key)) return false;
    let wCost = 0;
    let sCost = 0;
    let stCost = 0;
    let compCost = 0;
    let silverCost = 0;
    for (const o of orders) {
      const def = STRUCTURES[o.structure].cost;
      wCost += def.wood ?? 0;
      sCost += def.steel ?? 0;
      stCost += def.stone ?? 0;
      compCost += def.component ?? 0;
      silverCost += def.silver ?? 0;
    }
    if (
      (wCost > 0 && s.resources.wood < wCost + woodReserve) ||
      (sCost > 0 && s.resources.steel < sCost + baseSteelReserve + extraSteelShield) ||
      (stCost > 0 && s.resources.stone < stCost + stoneReserve) ||
      (compCost > 0 && (s.resources.component ?? 0) < compCost) ||
      (silverCost > 0 && (s.resources.silver ?? 0) < silverCost)
    ) {
      return false;
    }
    const orderId = `civ-${key}-${++ledger.serial}`;
    const placed: Cell[] = [];
    for (const o of orders) {
      if (!applyToolAtTile(s, o.x, o.y, { category: 'build', structure: o.structure }, true)) {
        for (const prev of placed) applyToolAtTile(s, prev.x, prev.y, { category: 'orders', action: 'cancel' }, true);
        return false;
      }
      s.tiles[o.y][o.x].blueprint!.projectId = orderId;
      placed.push(o);
    }
    civDemandCache.delete(s);
    const decision = emitLiving(s, {
      kind: 'decision',
      actor: builder.id,
      plan: orderId,
      action: 'build',
      choice: label,
      text: `Set aside materials for ${label.toLowerCase()}.`,
      why,
      x: placed[0].x,
      y: placed[0].y,
    });
    ledger.active = {
      id: orderId,
      key,
      label,
      orders: placed,
      decision,
      createdAt: s.gameTime,
    };
    return true;
  };

  const rooms = analyzeAllRooms(s);
  const hasSpaciousRoom = rooms.some((r) => r.area >= 9);
  const hasSpaciousProductionHall = rooms.some(
    (r) =>
      r.area >= 9 &&
      (r.dynamicFunction === 'production_hall' ||
        r.baseKind === 'workshop' ||
        r.dynamicFunction === 'workshop')
  );
  const needsHeaterRoom =
    s.biome === 'tundra' &&
    s.research.unlocked.electricity &&
    (c.solar_panel ?? 0) > 0 &&
    !(c.heater ?? 0) &&
    !findSites(s, 'heater', pol.radius).length &&
    (s.resources.wood >= 130 || s.resources.stone >= 95);
  const needsCoolerRoom =
    s.biome === 'desert' &&
    s.research.unlocked.electricity &&
    (c.solar_panel ?? 0) > 0 &&
    !(c.cooler ?? 0) &&
    !findSites(s, 'cooler', pol.radius).length &&
    (s.resources.wood >= 130 || s.resources.stone >= 95);

  const hadCombat = s.stats.raidersDefeated > 0 || !!s.living?.readiness?.report;
  const defenseThreatened =
    s.day >= 3 && (hadCombat || s.difficulty !== 'chill' || s.biome === 'desert' || s.biome === 'tundra');
  const survivalPriorityMode =
    Boolean(s.autopilot?.enabled) &&
    (s.difficulty === 'classic' || s.biome === 'desert' || s.biome === 'tundra');
  const wqActiveOrders = (s.weaponOrders?.items?.length ?? 0) > 0;
  const urgentForgeNeeded =
    survivalPriorityMode &&
    !(c.forge ?? 0) &&
    s.resources.steel >= 45 &&
    (s.day >= 4 || Boolean(s.research.unlocked.armory));
  const hasCoreTurretLine = (c.turret ?? 0) >= 2;
  const needsEarlySurvivalTurret =
    survivalPriorityMode &&
    s.day >= 4 &&
    goalDelegated(s, 'sandbag') &&
    !wqActiveOrders &&
    Boolean(s.research.unlocked.precision_turrets) &&
    hasSteadyElectricGrid(s) &&
    !hasCoreTurretLine &&
    power.demand + (STRUCTURES.turret.powerUse ?? 150) <= getEffectiveGridGenerationW(s);
  const earlySurvivalWindow =
    s.day <= 11 ||
    s.biome === 'desert' ||
    s.biome === 'tundra' ||
    unarmed ||
    unarmored ||
    !hasCoreTurretLine;
  const needsEarlySurvivalTraps =
    survivalPriorityMode &&
    s.day >= 5 &&
    earlySurvivalWindow &&
    goalDelegated(s, 'sandbag') &&
    !wqActiveOrders &&
    (c.spike_trap ?? 0) < 3 &&
    s.resources.steel >= (STRUCTURES.spike_trap.cost.steel ?? 6) + 10 &&
    s.resources.wood >= (STRUCTURES.spike_trap.cost.wood ?? 12) + woodReserve &&
    (!(c.game_hall ?? 0) ||
      (!hasCoreTurretLine && (unarmed || unarmored || s.biome === 'desert' || s.biome === 'tundra')));
  const districtSurplusReady =
    (s.day >= 4 || (s.day >= 3 && hasSpaciousProductionHall)) && s.resources.wood >= woodReserve + 28;
  const prodHallWoodNeed = expansionRoomCost('production_hall').wood + woodReserve;
  const activeDirective = getCivDirectives(s);
  const districtFocus = activeDirective?.districtFocus ?? 'balanced';

  const hasSafeHallTimber =
    Boolean(s.autopilot?.enabled) &&
    s.day >= 2 &&
    s.day <= 8 &&
    pol.woodTarget > 0 &&
    goalDelegated(s, 'dorm') &&
    goalDelegated(s, 'wood') &&
    safeTrees(s, pol.radius).length >= 3;

  const canHoldForEnclosedHall = (kind: ExpansionRoomKind, vetoKey: string): boolean => {
    if (!hasSafeHallTimber || ledger.vetoedKeys.has(vetoKey)) return false;
    const shape = EXPANSION_SHAPES[kind];
    return Boolean(findSpaciousHallPlot(s, pol.radius, builder, shape.width, shape.height, 18, roleForExpansionKind(kind)));
  };

  const steelTight = !urgentForgeNeeded && s.resources.steel < 60 + coreReadinessSteelShield;
  const workshopCatalog: Array<{
    tech: keyof GameState['research']['unlocked'];
    type: StructureType;
    label: string;
    why: string;
  }> = steelTight
    ? [
        { tech: 'milling', type: 'mill', label: 'Grain Mill', why: 'Equip the Production Hall to mill surplus grain into flour and hearth bread.' },
        { tech: 'herbalism', type: 'herb_bench', label: 'Herbalist Bench', why: 'Equip the Production Hall to compound bandages and field medicine.' },
        { tech: 'weaving', type: 'sewing_table', label: 'Sewing Table', why: 'Equip the Production Hall to stitch coats and work gear.' },
        { tech: 'weaving', type: 'loom', label: 'Weaving Loom', why: 'Equip the Production Hall to weave cloth from harvested fiber.' },
        { tech: 'metallurgy', type: 'forge', label: 'Charcoal Forge', why: 'Equip the Production Hall with a forge for tools and metal fittings.' },
      ]
    : [
        { tech: 'metallurgy', type: 'forge', label: 'Charcoal Forge', why: 'Equip the Production Hall with a forge for tools and metal fittings.' },
        { tech: 'herbalism', type: 'herb_bench', label: 'Herbalist Bench', why: 'Equip the Production Hall to compound bandages and field medicine.' },
        { tech: 'milling', type: 'mill', label: 'Grain Mill', why: 'Equip the Production Hall to mill surplus grain into flour and hearth bread.' },
        { tech: 'weaving', type: 'sewing_table', label: 'Sewing Table', why: 'Equip the Production Hall to stitch coats and work gear.' },
        { tech: 'weaving', type: 'loom', label: 'Weaving Loom', why: 'Equip the Production Hall to weave cloth from harvested fiber.' },
      ];
  const hasFiberOrColdNeed =
    (s.wardrobe?.fiber ?? 0) >= 2 ||
    (s.wardrobe?.cloth ?? 0) >= 1 ||
    s.season === 'autumn' ||
    s.season === 'winter' ||
    s.biome === 'tundra';
  const wantsBasicForge =
    urgentForgeNeeded ||
    (!steelTight && (unarmed || adults.some((p) => p.weapon === 'fists' || p.weapon === 'club' || p.weapon === 'knife')));
  const workshopReadyEarly = (w: (typeof workshopCatalog)[number]): boolean => {
    if (s.research.unlocked[w.tech]) return true;
    if ((w.type === 'sewing_table' || w.type === 'loom') && hasFiberOrColdNeed) return true;
    if (w.type === 'forge' && wantsBasicForge) return true;
    return false;
  };
  const basePrioritizedWorkshops = [
    ...workshopCatalog.filter(workshopReadyEarly),
    ...workshopCatalog.filter((w) => !workshopReadyEarly(w)),
  ];
  const prioritizedWorkshops = urgentForgeNeeded
    ? [
        ...basePrioritizedWorkshops.filter((w) => w.type === 'forge'),
        ...basePrioritizedWorkshops.filter((w) => w.type !== 'forge'),
      ]
    : s.resources.raw_food >= 40 && !(c.mill ?? 0)
      ? [
          ...basePrioritizedWorkshops.filter((w) => w.type === 'mill'),
          ...basePrioritizedWorkshops.filter((w) => w.type !== 'mill'),
        ]
      : basePrioritizedWorkshops;

  const workshopSteelPolicy = (type: StructureType): { shield: number; reserve: number } => {
    if (type === 'forge') {
      if (urgentForgeNeeded) return { shield: 0, reserve: Math.min(steelReserve, 12) };
      return { shield: readinessSteelShield, reserve: steelReserve };
    }
    if (coreGridAndRiflesReady) return { shield: 0, reserve: 4 };
    return { shield: coreReadinessSteelShield, reserve: steelReserve };
  };

  const venueSteelPolicy = (): { shield: number; reserve: number } => {
    if (
      coreGridAndRiflesReady ||
      (coreReadinessSteelShield === 0 && (c.solar_panel ?? 0) >= 1 && (c.battery ?? 0) >= 1)
    ) {
      return { shield: 0, reserve: 10 };
    }
    return { shield: coreReadinessSteelShield, reserve: steelReserve };
  };

  const tryBuildIndoorSupplyDepot = (): boolean => {
    if (
      hasIndoorSupplyDepot(s) ||
      ledger.vetoedKeys.has('indoor_supply_depot') ||
      ledger.completedKeys.has('indoor_supply_depot') ||
      !goalDelegated(s, 'dorm') ||
      !goalDelegated(s, 'table')
    ) {
      return false;
    }
    const useStone = s.resources.stone >= 85;
    const depotWoodNeed = (useStone ? 36 : 109) + woodReserve;
    if (s.resources.wood < depotWoodNeed) return false;
    const plot = findSpaciousHallPlot(s, pol.radius, builder, 5, 4, 18, 'storage_quarter');
    if (!plot) return false;
    const cells = buildIndoorSupplyDepotCells(plot, useStone);
    return placeMulti(
      'indoor_supply_depot',
      cells,
      useStone ? 'Stone Supply & Armory Depot' : 'Indoor Supply & Armory Depot',
      'Build an enclosed indoor wardrobe and armory depot with shelving and indoor stockpiles for clothes, weapons, tools, and books.',
      0,
      0,
      useStone ? 10 : 0
    );
  };

  const tryBuildProductionHall = (focused = false): boolean => {
    if (
      hasSpaciousProductionHall ||
      !goalDelegated(s, 'dorm') ||
      !goalDelegated(s, 'table') ||
      !(
        needsHeaterRoom ||
        needsCoolerRoom ||
        ((focused || s.day >= 3) && (s.resources.wood >= prodHallWoodNeed || s.resources.stone >= 95))
      )
    ) {
      return false;
    }
    const prodShape = EXPANSION_SHAPES.production_hall;
    const plot = findSpaciousHallPlot(s, pol.radius, builder, prodShape.width, prodShape.height, 18, 'industrial_xeno');
    if (!plot) return false;
    const useStone = s.resources.stone >= 95;
    const cells = buildDistrictHallCells(plot, 'production_hall', useStone ? 'stone_wall' : 'wood_wall');
    return placeMulti(
      'production_hall',
      cells,
      useStone ? 'Stone Production Hall' : 'Timber Production Hall',
      needsHeaterRoom || needsCoolerRoom
        ? 'Build a spacious enclosed production hall with open floor space for climate control and craft benches.'
        : focused
          ? 'Leader directive: build a spacious 6×5 Production Hall to anchor colony workshops.'
          : 'Build a spacious 6×5 Production Hall to house colony workshops and tools.'
    );
  };

  const tryBuildWorkshops = (cap: number): boolean => {
    if (!goalDelegated(s, 'table') || idx.productionStationCount >= cap) return false;
    const holdOutdoor = !hasSpaciousProductionHall && canHoldForEnclosedHall('production_hall', 'production_hall');
    for (const w of prioritizedWorkshops) {
      if (c[w.type] ?? 0) continue;
      const indoorSite = findIndoorDistrictSite(s, w.type, ['workshop'], pol.radius, builder);
      if (!indoorSite && holdOutdoor) return false;
      const site = indoorSite ?? findCivicBuildSite(s, w.type, pol.radius, builder);
      const sp = workshopSteelPolicy(w.type);
      if (placeSingle(w.type, w.type, site, w.label, w.why, sp.shield, sp.reserve)) {
        return true;
      }
    }
    return false;
  };

  const tryBuildTavern = (): boolean => {
    if (c.tavern_bar ?? 0) return false;
    const vp = venueSteelPolicy();
    const tavernHallWoodNeed = expansionRoomCost('tavern_hall').wood + woodReserve;
    const stoneTavernReady = s.resources.stone >= 115 && s.resources.wood >= 60 + woodReserve;
    if (goalDelegated(s, 'dorm') && !ledger.vetoedKeys.has('tavern_hall')) {
      if (hasSafeHallTimber && s.resources.wood < tavernHallWoodNeed && !stoneTavernReady) {
        return false;
      }
      const shape = EXPANSION_SHAPES.tavern_hall;
      const plot6x5 = findSpaciousHallPlot(s, pol.radius, builder, shape.width, shape.height, 22, 'civic_square');
      const plot5x5 = plot6x5 ? null : findSpaciousHallPlot(s, pol.radius, builder, 5, 5, 22, 'civic_square');
      if (plot6x5 || plot5x5) {
        if (s.resources.wood >= tavernHallWoodNeed || stoneTavernReady) {
          const useStone = stoneTavernReady;
          const wallType: 'wood_wall' | 'stone_wall' = useStone ? 'stone_wall' : 'wood_wall';
          const floorType: StructureType = useStone ? 'stone_floor' : 'wood_floor';
          let cells: Cell[];
          if (plot6x5) {
            cells = buildDistrictHallCells(plot6x5, 'tavern_hall', wallType);
          } else {
            const p5 = plot5x5!;
            cells = [];
            for (let dy = 0; dy < 5; dy++) {
              for (let dx = 0; dx < 5; dx++) {
                const edge = dx === 0 || dy === 0 || dx === 4 || dy === 4;
                let st: StructureType = floorType;
                if (dy === 4 && dx === 2) st = 'door';
                else if (edge) st = wallType;
                else if (dx === 1 && dy === 1) st = 'tavern_bar';
                else if (dx === 3 && dy === 2) st = 'table';
                else if (dx === 3 && dy === 1) st = 'torch';
                cells.push({ x: p5.x + dx, y: p5.y + dy, structure: st });
              }
            }
          }
          if (
            placeMulti(
              'tavern_hall',
              cells,
              useStone ? 'Stone Frontier Tavern' : 'Frontier Tavern',
              'Invest colony surplus into a warm Frontier Tavern for evening drinks, stories, and high morale.',
              vp.shield,
              vp.reserve
            )
          ) {
            return true;
          }
        }
        // Hold outdoor single-station fallback during Days 2-8 on forested maps so builders erect a real Frontier Tavern hall!
        if (hasSafeHallTimber) {
          return false;
        }
      } else if (hasSafeHallTimber && s.day <= 6) {
        // Transient colonist walking over the civic_square plot should wait 1 check instead of dumping an outdoor bar!
        return false;
      }
    }
    const barSite =
      findIndoorDistrictSite(s, 'tavern_bar', ['tavern', 'dining', 'cafe', 'entertainment'], pol.radius, builder) ??
      findCivicBuildSite(s, 'tavern_bar', pol.radius, builder);
    return placeSingle(
      'tavern_bar',
      'tavern_bar',
      barSite,
      'Frontier Tavern Bar',
      'Install a Frontier Tavern bar counter so colonists can unwind and socialize after work.',
      vp.shield,
      vp.reserve
    );
  };

  const tryBuildHearthCafe = (): boolean => {
    if ((c.hearth_cafe ?? 0) || s.resources.stone < 10) return false;
    const cafeHallWoodNeed = expansionRoomCost('hearth_cafe_hall').wood + woodReserve;
    const stoneCafeReady = s.resources.stone >= 115 && s.resources.wood >= 49 + woodReserve;
    if (goalDelegated(s, 'dorm') && !ledger.vetoedKeys.has('hearth_cafe_hall')) {
      const shape = EXPANSION_SHAPES.hearth_cafe_hall;
      const plot = findSpaciousHallPlot(s, pol.radius, builder, shape.width, shape.height, 18, 'civic_square');
      if (plot) {
        if (s.resources.wood >= cafeHallWoodNeed || stoneCafeReady) {
          const useStone = stoneCafeReady;
          const cells = buildDistrictHallCells(plot, 'hearth_cafe_hall', useStone ? 'stone_wall' : 'wood_wall');
          if (
            placeMulti(
              'hearth_cafe_hall',
              cells,
              useStone ? 'Stone Hearth Cafe' : 'Hearth Cafe',
              'Build a cozy Hearth Cafe with a brick hearth oven for warm brews, comfort, and winter warmth.',
              0,
              0,
              useStone ? 10 : 0
            )
          ) {
            return true;
          }
        }
        // Hold outdoor single-station fallback during Days 2-8 on forested maps so builders erect a real Hearth Cafe hall!
        if (hasSafeHallTimber) {
          return false;
        }
      }
    }
    const cafeSite =
      findIndoorDistrictSite(s, 'hearth_cafe', ['cafe', 'dining', 'tavern'], pol.radius, builder) ??
      findCivicBuildSite(s, 'hearth_cafe', pol.radius, builder);
    return placeSingle(
      'hearth_cafe',
      'hearth_cafe',
      cafeSite,
      'Hearth Cafe Counter',
      'Add a brick Hearth Cafe counter serving warm brews and pastries to restore morale.'
    );
  };

  const tryBuildGameHall = (focused = false): boolean => {
    const gameHallWoodNeed = expansionRoomCost('entertainment_hall').wood + woodReserve;
    if ((c.game_hall ?? 0) || (!focused && !(s.day >= 5 || s.resources.wood >= gameHallWoodNeed))) return false;
    if (
      !focused &&
      survivalPriorityMode &&
      s.day >= 5 &&
      ((urgentForgeNeeded && !wqActiveOrders) || needsEarlySurvivalTurret || needsEarlySurvivalTraps)
    ) {
      return false;
    }
    const vp = venueSteelPolicy();
    const stoneGameReady = s.resources.stone >= 115 && s.resources.wood >= 48 + woodReserve;
    if (goalDelegated(s, 'dorm') && !ledger.vetoedKeys.has('entertainment_hall')) {
      const shape = EXPANSION_SHAPES.entertainment_hall;
      const plot = findSpaciousHallPlot(s, pol.radius, builder, shape.width, shape.height, 18, 'civic_square');
      if (plot) {
        if (s.resources.wood >= gameHallWoodNeed || stoneGameReady) {
          const useStone = stoneGameReady;
          const cells = buildDistrictHallCells(plot, 'entertainment_hall', useStone ? 'stone_wall' : 'wood_wall');
          if (
            placeMulti(
              'entertainment_hall',
              cells,
              useStone ? 'Stone Entertainment Hall' : 'Entertainment Hall',
              'Build an Entertainment Hall with board games, music, and recreation to relieve frontier stress.',
              vp.shield,
              vp.reserve
            )
          ) {
            return true;
          }
        }
        // Hold outdoor single-station fallback during Days 2-8 on forested maps so builders erect a real Entertainment Hall!
        if (hasSafeHallTimber) {
          return false;
        }
      }
    }
    const gameSite =
      findIndoorDistrictSite(s, 'game_hall', ['entertainment', 'tavern', 'dining'], pol.radius, builder) ??
      findCivicBuildSite(s, 'game_hall', pol.radius, builder);
    return placeSingle(
      'game_hall',
      'game_hall',
      gameSite,
      'Game & Music Table',
      'Install a board-game and music table indoors so colonists recover joy and relieve stress.',
      vp.shield,
      vp.reserve
    );
  };

  const tryBuildHallEntryWalkway = (): boolean => {
    if (s.day < 3 || !goalDelegated(s, 'dorm') || !goalDelegated(s, 'table')) return false;
    const useStone = s.resources.stone >= 30;
    const useWood = !useStone && s.resources.wood >= woodReserve + 30;
    if (!useStone && !useWood) return false;
    const floor: 'wood_floor' | 'stone_floor' = useStone ? 'stone_floor' : 'wood_floor';
    const walkway = findHallEntryWalkway(
      s,
      pol.radius,
      builder,
      floor,
      ledger.vetoedKeys,
      ledger.completedKeys
    );
    if (!walkway) return false;
    return placeMulti(
      walkway.key,
      walkway.cells,
      useStone ? 'Stone Entry Walkway' : 'Timber Entry Walkway',
      'Pave a connecting entry walkway outside the hall doorway leading toward camp center.',
      0,
      0,
      useStone ? 20 : 0
    );
  };

  const tryBuildColdCellar = (): boolean => {
    if (
      !combatReadyForDay6to10Steel ||
      !s.research.unlocked.electricity ||
      (c.solar_panel ?? 0) < 1 ||
      (c.battery ?? 0) < 1 ||
      !goalDelegated(s, 'heater') ||
      !goalDelegated(s, 'dorm') ||
      hasEnclosedColdCellar(s, rooms) ||
      power.demand + (STRUCTURES.cooler.powerUse ?? 110) > 420 * (c.solar_panel ?? 0)
    ) {
      return false;
    }
    const sp = venueSteelPolicy();
    // Step 1: Upgrade an existing enclosed stone storage cellar with a Freezer Cooler (<5°C, 6.7× shelf life).
    const existingCellarSite = findStoneStorageCoolerSite(s, pol.radius, builder, rooms);
    if (
      existingCellarSite &&
      placeSingle(
        'cold_cellar_cooler',
        'cooler',
        existingCellarSite,
        'Cold Cellar Cooler',
        'Install a powered Freezer Cooler inside the stone cellar to hold <5°C and extend food shelf life.',
        sp.shield,
        sp.reserve
      )
    ) {
      return true;
    }
    // Step 2: Construct a dedicated 4×4 Stone Cold Cellar (stone walls + door + shelf + cooler + floor).
    if (!ledger.vetoedKeys.has('cold_cellar_room') && s.resources.stone >= 60) {
      const plot = findSpaciousHallPlot(s, pol.radius, builder, 4, 4, 18, 'storage_quarter');
      if (plot) {
        const useStoneFloor = s.resources.stone >= 69;
        const cells = buildColdCellarCells(plot, useStoneFloor);
        if (
          placeMulti(
            'cold_cellar_room',
            cells,
            'Stone Cold Cellar',
            'Build an enclosed stone Cold Cellar with a Freezer Cooler (<5°C) for 6.7× ration preservation.',
            sp.shield,
            sp.reserve,
            useStoneFloor ? 10 : 5
          )
        ) {
          return true;
        }
      }
    }
    return false;
  };

  const tryBuildClinicDistrict = (): boolean => {
    if (
      !combatReadyForDay6to10Steel ||
      !s.research.unlocked.medicine_craft ||
      (c.med_bed ?? 0) > 0 ||
      !goalDelegated(s, 'dorm')
    ) {
      return false;
    }
    const sp = venueSteelPolicy();
    const clinicWoodNeed = expansionRoomCost('clinic').wood + woodReserve;
    if (!ledger.vetoedKeys.has('clinic_room') && (s.resources.wood >= clinicWoodNeed || s.resources.stone >= 69)) {
      const plot = findSpaciousHallPlot(s, pol.radius, builder, 4, 4, 18, 'civic_square');
      if (plot) {
        const useStone = s.resources.stone >= 69;
        const cells = buildClinicRoomCells(plot, useStone);
        if (
          placeMulti(
            'clinic_room',
            cells,
            useStone ? 'Stone Infirmary Clinic' : 'Infirmary Clinic',
            'Build a dedicated Infirmary Clinic with a Med Bed for 2x injury recovery and infection immunity.',
            sp.shield,
            sp.reserve
          )
        ) {
          return true;
        }
      }
    }
    const medSite = findCivicBuildSite(s, 'med_bed', pol.radius, builder);
    return placeSingle(
      'med_bed',
      'med_bed',
      medSite,
      'Infirmary Med Bed',
      'Field Medicine is unlocked; install a Med Bed indoors for 2x injury recovery.',
      sp.shield,
      sp.reserve
    );
  };

  const tryBuildStoneFortification = (cap: number, minStone: number): boolean => {
    if (s.resources.stone < minStone || !goalDelegated(s, 'sandbag')) return false;
    const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
    const outerStoneWalls = (idx.structureTiles.stone_wall ?? []).filter((t) => {
      const d = Math.hypot(t.x - home.x, t.y - home.y);
      return d >= 4 && d <= 10.5 && !isTileEnclosed(s, t.x, t.y);
    }).length;
    if (outerStoneWalls >= cap) return false;
    const segIndex = Math.floor(outerStoneWalls / 2) + 1;
    const seg = findStoneFortificationSegment(s, pol.radius, builder);
    if (
      seg &&
      placeMulti(
        `stone_fort_${segIndex}`,
        seg,
        'Stone Fortification Wall',
        'Invest surplus stone into fireproof 82% cover stone perimeter barricades.',
        readinessSteelShield,
        steelReserve,
        minStone < 30 ? 6 : 10
      )
    ) {
      return true;
    }
    // Tight-camp fallback: single fireproof stone cover pillar
    const pillarSite = findPerimeterSite(s, 'stone_wall', pol.radius, builder);
    return placeSingle(
      `stone_bastion_${outerStoneWalls + 1}`,
      'stone_wall',
      pillarSite,
      'Stone Cover Pillar',
      'Reinforce perimeter firing lines with fireproof 82% stone cover.'
    );
  };

  // Priority A: Compact indoor Med Bed once Field Medicine is unlocked (doubles injury healing between raids!).
  if (
    s.research.unlocked.medicine_craft &&
    !(c.med_bed ?? 0) &&
    goalDelegated(s, 'dorm') &&
    (!s.autopilot?.enabled ||
      (combatReadyForDay6to10Steel && s.resources.wood < expansionRoomCost('clinic').wood + woodReserve))
  ) {
    const site = findCivicBuildSite(s, 'med_bed', pol.radius, builder);
    if (
      placeSingle(
        'med_bed',
        'med_bed',
        site,
        'Infirmary Med Bed',
        'Field Medicine is unlocked; install a Med Bed indoors for 2x injury recovery.'
      )
    ) {
      return true;
    }
  }

  // Priority B: Desert / Hot-Season Cooling (Freezer Cooler indoors once steady electric grid is online).
  if (
    (s.biome === 'desert' || (s.season === 'summer' && (s.foodWatch?.spoiled ?? 0) >= 4)) &&
    s.research.unlocked.electricity &&
    hasSteadyElectricGrid(s) &&
    !(c.cooler ?? 0) &&
    goalDelegated(s, 'heater') &&
    power.demand + (STRUCTURES.cooler.powerUse ?? 110) <= getEffectiveGridGenerationW(s)
  ) {
    const site =
      findStoneStorageCoolerSite(s, pol.radius, builder, rooms) ??
      findCrossBiomeThermalOrHydroSite(s, 'cooler', pol.radius, builder, rooms) ??
      findCivicBuildSite(s, 'cooler', pol.radius, builder);
    const coolerSteelShield =
      s.biome === 'desert' ? 0 : s.autopilot?.enabled ? coreReadinessSteelShield : 0;
    if (
      placeSingle(
        'cooler',
        'cooler',
        site,
        'Freezer Cooler',
        'High heat spoils meals and strains colonists; install indoor cooling on the solar grid.',
        coolerSteelShield
      )
    ) {
      return true;
    }
  }

  // Priority B2 (Wave 52 Track 4): Day 10+ Tundra Indoor Heating (Electric Heater once steady grid is online).
  // Strictly gated to Day 10+ Tundra Autopilot so Day 1-9 & temperate tests stay 100% untouched!
  if (
    s.day >= CROSS_BIOME_THERMAL_MIN_DAY &&
    s.biome === 'tundra' &&
    s.autopilot?.enabled === true &&
    s.research.unlocked.electricity &&
    hasSteadyElectricGrid(s) &&
    !(c.heater ?? 0) &&
    !(s.weaponOrders?.items?.length) &&
    goalDelegated(s, 'heater') &&
    power.demand + (STRUCTURES.heater.powerUse ?? 90) <= getEffectiveGridGenerationW(s)
  ) {
    const site = findCrossBiomeThermalOrHydroSite(s, 'heater', pol.radius, builder, rooms);
    if (
      placeSingle(
        'tundra_heater_1',
        'heater',
        site,
        'Tundra Electric Heater',
        'Harsh tundra cold threatens colonist sleep and research; install a powered Electric Heater indoors.',
        0
      )
    ) {
      return true;
    }
  }

  // =========================================================================
  // LEADER AI DIRECTIVE — Honor active `district_focus` from adviser.ts!
  // Still 100% honest paid costs, Combat-Readiness Steel Shield, and policy gates.
  // =========================================================================
  if (districtFocus !== 'balanced') {
    if (districtFocus === 'tavern' && goalDelegated(s, 'table')) {
      if (tryBuildTavern()) return true;
    } else if (districtFocus === 'hearth_cafe' && goalDelegated(s, 'table')) {
      if (tryBuildHearthCafe()) return true;
    } else if (districtFocus === 'entertainment' && goalDelegated(s, 'table')) {
      if (tryBuildGameHall(true)) return true;
      if (!(c.horseshoe_pin ?? 0) && !s.lanternLane) {
        const site = findCivicBuildSite(s, 'horseshoe_pin', pol.radius, builder);
        if (
          placeSingle(
            'horseshoe_pin',
            'horseshoe_pin',
            site,
            'Horseshoe Pin',
            'Leader directive: add evening recreation to lift colonist joy and mood.'
          )
        ) {
          return true;
        }
      }
    } else if (districtFocus === 'production_hall') {
      if (tryBuildProductionHall(true)) return true;
      if (tryBuildWorkshops(5)) return true;
    } else if (districtFocus === 'fortify' && goalDelegated(s, 'sandbag')) {
      if (
        s.research.unlocked.precision_turrets &&
        (c.solar_panel ?? 0) >= 1 &&
        (c.battery ?? 0) >= 1 &&
        (c.turret ?? 0) < 2 &&
        power.demand + (STRUCTURES.turret.powerUse ?? 150) <= 420 * (c.solar_panel ?? 0)
      ) {
        const site = findPerimeterSite(s, 'turret', pol.radius, builder);
        if (
          placeSingle(
            `turret_${(c.turret ?? 0) + 1}`,
            'turret',
            site,
            'Auto-Turret',
            'Leader directive (Focus Fortify): deploy automated perimeter turret on the power grid.'
          )
        ) {
          return true;
        }
      }
      if (tryBuildStoneFortification(8, 16)) return true;
      const fortifySandbags = Math.min(4, Math.max(2, residents.length));
      if ((c.sandbag ?? 0) < fortifySandbags && s.resources.stone >= 6) {
        const site = findPerimeterSite(s, 'sandbag', pol.radius, builder);
        if (
          placeSingle(
            `sandbag_${(c.sandbag ?? 0) + 1}`,
            'sandbag',
            site,
            'Perimeter Sandbags',
            'Leader directive (Focus Fortify): establish ballistic cover along camp approaches.'
          )
        ) {
          return true;
        }
      }
    }
  }

  // Priority C1: Core Grid Redundancy (2nd Solar Panel & 2nd Battery when readiness steel is protected).
  if (s.research.unlocked.electricity && (c.solar_panel ?? 0) >= 1 && (c.battery ?? 0) >= 1) {
    const gridUrgent = s.research.unlocked.precision_turrets || power.demand >= 240;
    if (
      (c.solar_panel ?? 0) < 2 &&
      goalDelegated(s, 'solar_panel') &&
      (gridUrgent || s.day >= 7 || s.resources.steel >= 120)
    ) {
      const site = findCivicBuildSite(s, 'solar_panel', pol.radius, builder);
      if (
        placeSingle(
          'solar_panel_2',
          'solar_panel',
          site,
          'Second Solar Panel',
          'Expand daylight generation to power defenses, climate control, and workshops.',
          gridUrgent ? (unarmed ? 36 : 0) : readinessSteelShield
        )
      ) {
        return true;
      }
    }

    if (
      (c.battery ?? 0) < 2 &&
      (c.solar_panel ?? 0) >= 2 &&
      goalDelegated(s, 'battery') &&
      (s.day >= 8 || (survivalPriorityMode && Boolean(s.research.unlocked.precision_turrets) && s.day >= 6))
    ) {
      const site = findCivicBuildSite(s, 'battery', pol.radius, builder);
      if (
        placeSingle(
          'battery_2',
          'battery',
          site,
          'Reserve Battery Bank',
          'Store surplus solar power for overnight turrets, heaters, and town lighting.',
          survivalPriorityMode && Boolean(s.research.unlocked.precision_turrets)
            ? unarmed
              ? 36
              : 0
            : readinessSteelShield
        )
      ) {
        return true;
      }
    }
  }

  // Priority D1: Core Perimeter Defense (up to 2 powered Auto-Turrets on classic/harsh biomes + up to 3 Sandbags).
  if (defenseThreatened && goalDelegated(s, 'sandbag')) {
    const earlyTurretCap = survivalPriorityMode && s.day >= 4 ? 2 : 1;
    const effectiveGridGenW = getEffectiveGridGenerationW(s);
    if (
      s.research.unlocked.precision_turrets &&
      hasSteadyElectricGrid(s) &&
      !wqActiveOrders &&
      (c.turret ?? 0) < earlyTurretCap &&
      power.demand + (STRUCTURES.turret.powerUse ?? 150) <= effectiveGridGenW
    ) {
      const site = findPerimeterSite(s, 'turret', pol.radius, builder);
      const turretNum = (c.turret ?? 0) + 1;
      if (
        placeSingle(
          `turret_${turretNum}`,
          'turret',
          site,
          'Auto-Turret',
          'Precision Turrets unlocked with grid headroom; reinforce the camp perimeter.',
          0,
          survivalPriorityMode && s.resources.steel >= 60 ? 12 : hadCombat && !unarmed ? 5 : steelReserve
        )
      ) {
        return true;
      }
    }

    const coreSandbags = Math.min(3, Math.max(2, residents.length));
    if ((c.sandbag ?? 0) >= 2 && (c.sandbag ?? 0) < coreSandbags && s.resources.stone >= 6) {
      const site = findPerimeterSite(s, 'sandbag', pol.radius, builder);
      if (
        placeSingle(
          `sandbag_${(c.sandbag ?? 0) + 1}`,
          'sandbag',
          site,
          'Perimeter Sandbags',
          'Provide ballistic cover on multiple approaches for every defender.'
        )
      ) {
        return true;
      }
    }
  }

  // =========================================================================
  // EARLY INDOOR SUPPLY & ARMORY DEPOT (Day 2 once shelter, hearth & desk exist)
  // =========================================================================
  if (s.day === 2 && tryBuildIndoorSupplyDepot()) {
    return true;
  }

  // =========================================================================
  // DISTRICT 1 — Spacious Production Hall (6×5) & Real Craft Workshops
  // =========================================================================
  if (tryBuildProductionHall(false)) {
    return true;
  }

  const initialWorkshopTarget = s.day >= 4 || s.resources.wood >= 140 ? 2 : 1;
  if (districtSurplusReady && tryBuildWorkshops(initialWorkshopTarget)) {
    return true;
  }

  // Early Classic / Desert / Tundra Survival Forge Priority (when steel >= 45 & Day >= 4 or armory unlocked):
  // Never let a colony sit at forge=0 with 175+ steel behind secondary luxury halls!
  if (
    urgentForgeNeeded &&
    goalDelegated(s, 'table') &&
    !wqActiveOrders &&
    !(s.day < 7 && !hasSpaciousProductionHall && canHoldForEnclosedHall('production_hall', 'production_hall'))
  ) {
    const forgeSite =
      findIndoorDistrictSite(s, 'forge', ['workshop'], pol.radius, builder) ??
      findCivicBuildSite(s, 'forge', pol.radius, builder);
    if (
      placeSingle(
        'forge',
        'forge',
        forgeSite,
        'Charcoal Forge',
        'Survival priority: construct a Charcoal Forge to smith rifles, armor, and metal fittings.',
        0,
        Math.min(steelReserve, 12),
        false
      )
    ) {
      return true;
    }
  }

  // =========================================================================
  // DISTRICT 2A — First Social Venue (Hearth Cafe or Frontier Tavern)
  // =========================================================================
  const hasCoreProduction = hasSpaciousProductionHall || idx.productionStationCount >= 2;
  const hasFirstSocialVenue = (c.hearth_cafe ?? 0) > 0 || (c.tavern_bar ?? 0) > 0;
  const socialDistrictActive =
    districtSurplusReady ||
    (s.day >= 4 && s.resources.wood >= woodReserve + 26);
  const venueBuilders =
    s.resources.steel < 22 + coreReadinessSteelShield
      ? [tryBuildHearthCafe, tryBuildGameHall, tryBuildTavern]
      : [tryBuildTavern, tryBuildHearthCafe, tryBuildGameHall];

  const holdCafeForTavernHall =
    !hasFirstSocialVenue &&
    hasSafeHallTimber &&
    !(c.tavern_bar ?? 0) &&
    !ledger.vetoedKeys.has('tavern_hall') &&
    s.resources.steel >= 22 + coreReadinessSteelShield &&
    s.resources.wood >= 145 &&
    s.day <= 7;
  if (!hasFirstSocialVenue && socialDistrictActive && goalDelegated(s, 'table')) {
    for (const buildVenue of venueBuilders) {
      if (holdCafeForTavernHall && buildVenue !== tryBuildTavern) continue;
      if (buildVenue()) return true;
    }
  }

  // =========================================================================
  // DISTRICT 2B — Indoor Supply & Armory Depot (Days 3-5) + Cold Cellar & Clinic
  // =========================================================================
  if (s.day >= 3 && s.day <= 5 && hasCoreProduction && hasFirstSocialVenue) {
    if (tryBuildIndoorSupplyDepot()) return true;
  }
  if (hasCoreProduction && hasFirstSocialVenue) {
    if (tryBuildColdCellar()) return true;
    if (tryBuildClinicDistrict()) return true;
    if (
      hasSpaciousProductionHall &&
      (hasFiberOrColdNeed || wantsBasicForge) &&
      s.resources.wood >= woodReserve + 30 &&
      tryBuildWorkshops(3)
    ) {
      return true;
    }
  }

  // Priority D2 (Wave 56 Track 1): Early Classic & Harsh-Biome Perimeter Spike Traps (3+ traps)
  // Arm outer approach lanes BEFORE secondary luxury halls (game_hall, art_bench, drug_lab)!
  if (
    needsEarlySurvivalTraps &&
    !holdCafeForTavernHall &&
    !(s.day < 7 && !hasSpaciousProductionHall && canHoldForEnclosedHall('production_hall', 'production_hall'))
  ) {
    const trapSite = findPerimeterSite(s, 'spike_trap', pol.radius, builder);
    if (
      placeSingle(
        `early_survival_trap_${(c.spike_trap ?? 0) + 1}`,
        'spike_trap',
        trapSite,
        'Perimeter Spike Trap',
        'Early survival defense: arm perimeter approaches with spike traps ahead of luxury halls.',
        0,
        survivalPriorityMode && s.resources.steel >= 36 ? 10 : steelReserve
      )
    ) {
      return true;
    }
  }

  // =========================================================================
  // DISTRICT 2C — Complete Remaining Social Venues (Tavern, Cafe & Game Hall)
  // =========================================================================
  if (socialDistrictActive && goalDelegated(s, 'table')) {
    for (const buildVenue of venueBuilders) {
      if (holdCafeForTavernHall && buildVenue !== tryBuildTavern) continue;
      if (buildVenue()) return true;
    }
  }

  if (hasCoreProduction && hasFirstSocialVenue && tryBuildIndoorSupplyDepot()) {
    return true;
  }

  // =========================================================================
  // WAVE 29 — Autonomous Power Grid Scaling (Day 8+ ONLY, strict Day 1-7 isolation):
  // After core Production Hall + Social Venues exist, with electricity unlocked,
  // no active raid/solar flare, and tight grid headroom (netW < 180 or totalGeneratedW === 0):
  // 1. Geothermal Generator on untapped Steam Geyser (steel >= 200, component >= 7)
  // 2. High-clearance Wind Turbine (clearancePct >= 70, steel >= 95, component >= 3, max 2)
  // 3. Chemfuel Generator (steel >= 80, component >= 3, chemfuel >= 12, max 1)
  //    OR Wood-Fired Generator (wood >= 130, steel >= 80, component >= 3, max 1)
  // All 100% real material costs, ZERO freebies!
  // =========================================================================
  if (
    s.day >= 8 &&
    s.research.unlocked.electricity &&
    goalDelegated(s, 'solar_panel') &&
    !hostilesPresent &&
    s.weather.type !== 'solar_flare' &&
    hasCoreProduction &&
    (hasFirstSocialVenue || (c.game_hall ?? 0) > 0)
  ) {
    const powerBreakdown = getColonyPowerBreakdown(s);
    const zpCost = STRUCTURES.zero_point_gen.cost;
    const readyForZeroPointReactor =
      s.day >= ALIEN_FACILITY_AUTO_MIN_DAY &&
      s.autopilot?.enabled === true &&
      (c.zero_point_gen ?? 0) === 0 &&
      !ledger.vetoedKeys.has('alien_zero_point_gen') &&
      !wqActiveOrders &&
      !unarmed &&
      !unarmored &&
      hasAlienSalvageOrTechUnlocked(s).hasAccess &&
      (s.resources.component ?? 0) >= (zpCost.component ?? 6) &&
      s.resources.steel >= (zpCost.steel ?? 140) + Math.min(steelReserve, 12) + readinessSteelShield &&
      (s.resources.silver ?? 0) >= (zpCost.silver ?? 120) + 10;
    if (!readyForZeroPointReactor && (powerBreakdown.netW < 180 || powerBreakdown.totalGeneratedW === 0)) {
      const comp = s.resources.component ?? 0;
      const chem = s.resources.chemfuel ?? 0;

      // 1. Geothermal Generator on an untapped Steam Geyser (3,600 W steady day & night)
      if (s.resources.steel >= 200 && comp >= 7) {
        const geyserSite = findUntappedSteamGeyserSite(s, pol.radius, builder, ledger.vetoedKeys);
        if (
          geyserSite &&
          placeSingle(
            `geothermal_${geyserSite.x}_${geyserSite.y}`,
            'geothermal_generator',
            geyserSite,
            'Geothermal Generator',
            'Power grid headroom is tight; tap an untapped Steam Geyser for steady 3,600W power.',
            0,
            20,
            false
          )
        ) {
          return true;
        }
      }

      // 2. High-clearance Wind Turbine (clearancePct >= 70, up to 2,300 W, max 2 auto wind turbines)
      if ((c.wind_turbine ?? 0) < 2 && s.resources.steel >= 95 && comp >= 3) {
        const windSite = findHighClearanceWindSite(s, pol.radius, builder);
        if (
          windSite &&
          placeSingle(
            `wind_turbine_${(c.wind_turbine ?? 0) + 1}`,
            'wind_turbine',
            windSite,
            'Wind Turbine',
            'Power grid headroom is tight; erect a high-clearance Wind Turbine on open ground.',
            0,
            15,
            false
          )
        ) {
          return true;
        }
      }

      // 3. Chemfuel Generator (max 1) OR Wood-Fired Generator (max 1)
      if (
        (c.chemfuel_generator ?? 0) < 1 &&
        s.resources.steel >= 80 &&
        comp >= 3 &&
        chem >= 12
      ) {
        const chemSite = findNonGeyserCivicSite(s, 'chemfuel_generator', pol.radius, builder);
        if (
          chemSite &&
          placeSingle(
            'chemfuel_generator',
            'chemfuel_generator',
            chemSite,
            'Chemfuel Generator',
            'Power grid headroom is tight; install a 1,000W Chemfuel Generator backed by Chemfuel reserves.',
            0,
            15,
            false
          )
        ) {
          return true;
        }
      }

      if (
        (c.wood_generator ?? 0) < 1 &&
        s.resources.wood >= 130 &&
        s.resources.steel >= 80 &&
        comp >= 3
      ) {
        const woodSite = findNonGeyserCivicSite(s, 'wood_generator', pol.radius, builder);
        if (
          woodSite &&
          placeSingle(
            'wood_generator',
            'wood_generator',
            woodSite,
            'Wood-Fired Generator',
            'Power grid headroom is tight; install a 1,000W Wood-Fired Generator backed by timber reserves.',
            0,
            15
          )
        ) {
          return true;
        }
      }
    }
  }

  // =========================================================================
  // WAVE 27 — Late-Game Workshop Upgrades (Day 8+: Tool Cabinet & Multi-Analyzer;
  // Day 12+: Biofuel Refinery & Fabrication Bench). Strictly after core Production
  // Hall + Social Venues + Indoor Supply Depot, no active raid, healthy reserves,
  // 100% real costs, ZERO freebies, Day 1-7 districts 100% untouched.
  // =========================================================================
  if (
    s.day >= 8 &&
    goalDelegated(s, 'table') &&
    !hostilesPresent &&
    hasCoreProduction &&
    (hasFirstSocialVenue || (c.game_hall ?? 0) > 0) &&
    hasIndoorSupplyDepot(s) &&
    s.resources.steel >= 75 &&
    s.resources.wood >= 60 &&
    (s.resources.component ?? 0) >= 2
  ) {
    // 1. Tool Cabinet within 5 tiles of Production Hall workstations (+12% work speed)
    if (!(c.tool_cabinet ?? 0)) {
      const site = findToolCabinetLinkSite(s, pol.radius, builder);
      if (
        placeSingle(
          'tool_cabinet',
          'tool_cabinet',
          site,
          'Tool Cabinet',
          'Late-game workshop upgrade: place a Tool Cabinet near the Production Hall for +12% crafting speed.',
          coreReadinessSteelShield
        )
      ) {
        return true;
      }
    }

    // 2. Multi-Analyzer within 5 tiles of Research Desk once Electricity is unlocked (+20% research speed)
    const hasPowerGrid = (c.solar_panel ?? 0) >= 1 && (c.battery ?? 0) >= 1;
    const solarCapW = 420 * (c.solar_panel ?? 0);
    if (
      s.research.unlocked.electricity &&
      (c.research_bench ?? 0) > 0 &&
      !(c.multi_analyzer ?? 0) &&
      hasPowerGrid &&
      power.demand + (STRUCTURES.multi_analyzer.powerDraw ?? 120) <= solarCapW
    ) {
      const site = findMultiAnalyzerLinkSite(s, pol.radius, builder);
      if (
        placeSingle(
          'multi_analyzer',
          'multi_analyzer',
          site,
          'Multi-Analyzer',
          'Late-game lab upgrade: link a powered Multi-Analyzer near the Research Desk for +20% research speed.',
          coreReadinessSteelShield
        )
      ) {
        return true;
      }
    }

    // 3. Mature Day 12+ Industrial Machines: Biofuel Refinery & Fabrication Bench
    if (s.day >= 12 && hasPowerGrid) {
      if (
        s.research.unlocked.electricity &&
        !(c.biofuel_refinery ?? 0) &&
        power.demand + (STRUCTURES.biofuel_refinery.powerDraw ?? 170) <= solarCapW
      ) {
        const site =
          findIndoorDistrictSite(s, 'biofuel_refinery', ['workshop'], pol.radius, builder) ??
          findCivicBuildSite(s, 'biofuel_refinery', pol.radius, builder);
        if (
          placeSingle(
            'biofuel_refinery',
            'biofuel_refinery',
            site,
            'Biofuel Refinery',
            'Mature industrial upgrade: install a Biofuel Refinery to distill surplus timber into Chemfuel.',
            coreReadinessSteelShield
          )
        ) {
          return true;
        }
      }

      if (
        s.research.unlocked.armory &&
        !(c.fabrication_bench ?? 0) &&
        power.demand + (STRUCTURES.fabrication_bench.powerDraw ?? 250) <= solarCapW
      ) {
        const site =
          findIndoorDistrictSite(s, 'fabrication_bench', ['workshop'], pol.radius, builder) ??
          findCivicBuildSite(s, 'fabrication_bench', pol.radius, builder);
        if (
          placeSingle(
            'fabrication_bench',
            'fabrication_bench',
            site,
            'Fabrication Bench',
            'Mature industrial upgrade: install a Fabrication Bench to manufacture precision Components from Steel.',
            coreReadinessSteelShield,
            20
          )
        ) {
          return true;
        }
      }
    }
  }

  // =========================================================================
  // WAVE 28 — Late-Game Ore/Medicine/Art Autonomy (Day 10+: Drug Lab & Art Bench;
  // Day 14+: Electric Smelter & Deep Drill). Strictly after core Production Hall +
  // Social Venues + Indoor Supply Depot, no active raid, healthy reserves,
  // 100% real costs, ZERO freebies, Day 1-9 districts 100% untouched.
  // =========================================================================
  if (
    s.day >= 10 &&
    goalDelegated(s, 'table') &&
    !hostilesPresent &&
    hasCoreProduction &&
    (hasFirstSocialVenue || (c.game_hall ?? 0) > 0) &&
    hasIndoorSupplyDepot(s)
  ) {
    // 1. Day 10+ Non-Electric Apothecary & Culture Benches (Drug Lab + Art Bench)
    const deferLuxuryBenchesForSurvival =
      survivalPriorityMode &&
      ((urgentForgeNeeded && !wqActiveOrders) || needsEarlySurvivalTurret || needsEarlySurvivalTraps);
    if (
      !deferLuxuryBenchesForSurvival &&
      s.resources.wood >= 70 &&
      s.resources.stone >= 45 &&
      s.resources.steel >= 75
    ) {
      if (s.research.unlocked.medicine_craft && !(c.drug_lab ?? 0)) {
        const site =
          findIndoorDistrictSite(s, 'drug_lab', ['workshop'], pol.radius, builder) ??
          findToolCabinetLinkSite(s, pol.radius, builder) ??
          findCivicBuildSite(s, 'drug_lab', pol.radius, builder);
        if (
          placeSingle(
            'drug_lab',
            'drug_lab',
            site,
            'Drug Lab',
            'Late-game medical autonomy: install a non-electric Drug Lab near the Production Hall to synthesize Medicine.',
            coreReadinessSteelShield
          )
        ) {
          return true;
        }
      }

      if (!(c.art_bench ?? 0)) {
        const site =
          findIndoorDistrictSite(s, 'art_bench', ['workshop'], pol.radius, builder) ??
          findToolCabinetLinkSite(s, pol.radius, builder) ??
          findCivicBuildSite(s, 'art_bench', pol.radius, builder);
        if (
          placeSingle(
            'art_bench',
            'art_bench',
            site,
            'Art Bench',
            'Late-game frontier culture: install a non-electric Art Bench near the Production Hall for Frontier Sculptures.',
            coreReadinessSteelShield
          )
        ) {
          return true;
        }
      }
    }

    // 2. Day 14+ Powered Ore Extraction & Smelting (Electric Smelter + Deep Drill)
    const hasPowerGrid = (c.solar_panel ?? 0) >= 1 && (c.battery ?? 0) >= 1;
    const solarCapW = 420 * (c.solar_panel ?? 0);
    const gridHeadroomW = solarCapW - power.demand;
    if (
      s.day >= 14 &&
      s.research.unlocked.electricity &&
      hasPowerGrid &&
      s.weather.type !== 'solar_flare' &&
      gridHeadroomW >= 220 &&
      (s.resources.component ?? 0) >= 4 &&
      s.resources.steel >= 95 &&
      s.resources.stone >= 50
    ) {
      if (!(c.electric_smelter ?? 0)) {
        const site =
          findIndoorDistrictSite(s, 'electric_smelter', ['workshop'], pol.radius, builder) ??
          findToolCabinetLinkSite(s, pol.radius, builder) ??
          findCivicBuildSite(s, 'electric_smelter', pol.radius, builder);
        if (
          placeSingle(
            'electric_smelter',
            'electric_smelter',
            site,
            'Electric Smelter',
            'Late-game metal recovery: install an Electric Smelter to refine slag and surplus weapons into Steel.',
            coreReadinessSteelShield,
            20
          )
        ) {
          return true;
        }
      }

      if (s.research.unlocked.stonecutting && !(c.deep_drill ?? 0)) {
        const site = findCivicBuildSite(s, 'deep_drill', pol.radius, builder);
        if (
          placeSingle(
            'deep_drill',
            'deep_drill',
            site,
            'Deep Drill',
            'Late-game ore autonomy: deploy a powered Deep Drill to extract underground Steel and Stone.',
            coreReadinessSteelShield,
            20
          )
        ) {
          return true;
        }
      }
    }
  }

  // =========================================================================
  // WAVE 31 TRACK 3 — Live Architectural Tier-Up (Wood->Stone->Steel),
  // Grand Estates (7x7 / 9x7), Master Architect Road Paving (Day 10+),
  // Autonomous Prison Cell & Graveyard Burial Plots (Day 12+), and
  // Mayor's Manor (7x7), Town Council Hall (9x7) & Wedding Pavilion (5x5) (Day 14+).
  // Strictly Day 10+/12+/14+ gated, zero freebies, respects weaponQueue steel shield,
  // Day 1-9 districts and breach repair 100% untouched.
  // =========================================================================
  if (
    s.day >= 10 &&
    !hostilesPresent &&
    goalDelegated(s, 'dorm') &&
    goalDelegated(s, 'table') &&
    hasCoreProduction &&
    (hasFirstSocialVenue || (c.game_hall ?? 0) > 0)
  ) {
    const weaponQueueSteelShield = (s.weaponOrders?.items ?? []).reduce(
      (sum, item) => sum + (WEAPONS[item.weapon]?.craftCost?.steel ?? 30),
      0
    );
    const totalSteelShield = readinessSteelShield + weaponQueueSteelShield;

    // -----------------------------------------------------------------------
    // 31A. Day 12+ Autonomous Graveyard Burial Plots (governmentCivilWar)
    // -----------------------------------------------------------------------
    if (s.day >= 12) {
      const fallenColonists = s.pawns.filter((p) => p.faction === 'colony' && p.dead);
      const existingGraves = c.grave ?? 0;
      if (
        fallenColonists.length > existingGraves &&
        s.resources.stone >= (STRUCTURES.grave.cost.stone ?? 8) + 5
      ) {
        const home = campAnchor(s, idx.structureTiles.campfire, idx.stockpileTiles);
        const unburiedBodies: UnburiedBodyRecord[] = fallenColonists
          .slice(existingGraves)
          .map((p) => ({
            id: p.id,
            name: p.name,
            x: Math.floor(p.x),
            y: Math.floor(p.y),
            isColonist: true,
            diedDay: s.day,
            buried: false,
          }));
        evaluateUnburiedFallenMood(unburiedBodies);
        const occupiedGraveCoords = (idx.structureTiles.grave ?? []).map((t) => ({ x: t.x, y: t.y }));
        const burialPlan = planAutonomousBurial({
          day: s.day,
          hour: Math.floor(s.hour),
          bodies: unburiedBodies,
          colonists: residents.map((p) => ({
            id: p.id,
            name: p.name,
            x: Math.floor(p.x),
            y: Math.floor(p.y),
            healthy: !p.downed && p.hp >= 35,
            busy: false,
            drafted: p.drafted,
            role: p.roles.hauler ? 'hauler' : p.roles.builder ? 'builder' : 'other',
          })),
          resources: { wood: s.resources.wood, stone: s.resources.stone },
          cemeteryZone: {
            xMin: Math.max(2, home.x - 10),
            xMax: Math.min(s.width - 3, home.x + 10),
            yMin: Math.max(2, home.y - 10),
            yMax: Math.min(s.height - 3, home.y + 10),
          },
          occupiedGraveCoords,
        });
        if (burialPlan.newTasks.length > 0) {
          const task = burialPlan.newTasks[0];
          const plannedTile = s.tiles[task.graveY]?.[task.graveX];
          const graveSite =
            plannedTile &&
            free(plannedTile) &&
            !isTileEnclosed(s, plannedTile.x, plannedTile.y) &&
            withinArea(s, plannedTile, pol.radius) &&
            canColonyReach(s, builder.x, builder.y, plannedTile.x, plannedTile.y, true)
              ? { x: plannedTile.x, y: plannedTile.y }
              : findCivicBuildSite(s, 'grave', pol.radius, builder);
          if (
            placeSingle(
              `grave_plot_${existingGraves + 1}`,
              'grave',
              graveSite,
              'Memorial Grave Plot',
              `Honor fallen colonist ${task.bodyName} with a stone grave plot to relieve Unburied Fallen grief.`,
              0,
              0,
              false
            )
          ) {
            return true;
          }
        }
      }

      // ---------------------------------------------------------------------
      // 31B. Day 12+ Autonomous 4x4 Prison Cell (governmentCivilWar)
      // ---------------------------------------------------------------------
      const hasCaptives = s.pawns.some((p) => p.faction === 'raider' && !p.dead && p.downed);
      const raidsDefeated = s.stats.raidersDefeated ?? 0;
      if (
        !(c.prison_bed ?? 0) &&
        (hasCaptives || raidsDefeated >= 1) &&
        !ledger.vetoedKeys.has('autonomous_prison_cell') &&
        !ledger.completedKeys.has('autonomous_prison_cell')
      ) {
        const prisonPlot = findSpaciousHallPlot(s, pol.radius, builder, 4, 4, 22, 'civic_square');
        if (prisonPlot) {
          const prisonPlan = planAutonomousPrisonAndCaptives({
            autopilotEnabled: Boolean(s.autopilot?.enabled) || handsFreeActive(s),
            day: s.day,
            hour: Math.floor(s.hour),
            resources: { wood: s.resources.wood, stone: s.resources.stone },
            hasEnclosedPrisonCell: false,
            existingPrisonBlueprint: null,
            suggestedOrigin: prisonPlot,
            combatActive: hostilesPresent,
            regime: s.mayorId ? 'frontier_republic' : 'communal_collective',
            colonyCreedId: 'church_of_dawn',
          });
          if (prisonPlan.emittedBlueprint) {
            const prisonCells: Cell[] = prisonPlan.emittedBlueprint.tiles.map((t) => ({
              x: t.x,
              y: t.y,
              structure: t.structure,
            }));
            const useStone = prisonPlan.emittedBlueprint.wallMaterial === 'stone';
            if (
              placeMulti(
                'autonomous_prison_cell',
                prisonCells,
                useStone ? 'Stone Prison Cell' : 'Timber Prison Cell',
                'Autonomous detention: construct a real-cost 4×4 enclosed prison cell for captured raiders.',
                0,
                0,
                useStone ? 10 : 0
              )
            ) {
              return true;
            }
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // 31C. Day 14+ Mayor's Manor (7x7), Town Council Hall (9x7) & Wedding Pavilion (5x5)
    //      (mayorPetsAndCivDrive)
    // -----------------------------------------------------------------------
    if (s.day >= 14) {
      const liveSnapshot = buildLiveCivilizationSnapshot(s, ledger, pol.radius);
      const archTier = determineArchitectureTier(liveSnapshot);
      const civicIds: CivicLandmarkId[] = ['mayor_manor', 'council_hall', 'wedding_pavilion'];
      const existingLandmarks = civicIds.filter((id) => ledger.completedKeys.has(id));
      const mayorPawn = s.mayorId
        ? s.pawns.find((p) => p.id === s.mayorId && !p.dead && p.faction === 'colony') ?? null
        : null;
      const couples = getColonyCouples(s);
      const engagedCouples: EngagedCoupleSnapshot[] = couples.map(([a, b]) => ({
        partnerAId: a.id,
        partnerAName: a.name,
        partnerBId: b.id,
        partnerBName: b.name,
        alreadyMarried: ledger.completedKeys.has('wedding_pavilion'),
      }));
      const civicPlan = planMayorAndCivicLandmarks({
        day: s.day,
        population: residents.length,
        architectureTier: archTier,
        mayorId: mayorPawn?.id ?? null,
        mayorName: mayorPawn?.name ?? null,
        existingLandmarks,
        pendingLandmarks: [],
        engagedCouples,
        resources: {
          wood: s.resources.wood,
          stone: s.resources.stone,
          steel: s.resources.steel,
          component: s.resources.component ?? 0,
          silver: s.resources.silver ?? 0,
        },
      });
      for (const order of civicPlan.orders) {
        if (ledger.vetoedKeys.has(order.landmarkId) || ledger.completedKeys.has(order.landmarkId)) {
          continue;
        }
        const landmarkRole: MasterplanDistrictId =
          order.landmarkId === 'mayor_manor' ? 'residential_row' : 'civic_square';
        const plot = findSpaciousHallPlot(
          s,
          pol.radius,
          builder,
          order.blueprint.width,
          order.blueprint.height,
          22,
          landmarkRole
        );
        if (!plot) continue;
        const cells = mapCivicLandmarkCellsToReal(plot, order.blueprint.cells);
        if (
          placeMulti(
            order.landmarkId,
            cells,
            order.blueprint.name,
            order.reason,
            totalSteelShield,
            steelReserve,
            15
          )
        ) {
          return true;
        }
      }
    }

    // -----------------------------------------------------------------------
    // 31D. Day 12+ Architectural Tier-Up (Wood -> Stone -> Steel Citadels)
    //      & 7x7 Grand Family Estate / 9x7 Great Market Hall (architecturalEvolution)
    // -----------------------------------------------------------------------
    if (s.day >= 12) {
      const wallScan = collectUpgradeableWallTiles(s, pol.radius, ledger);
      const liveSnapshot = buildLiveCivilizationSnapshot(s, ledger, pol.radius);
      const evoPlan = planNextCivilizationExpansion(liveSnapshot);
      ledger.archEvoState.currentTier = evoPlan.currentTier;
      ledger.archEvoState.epochId = evoPlan.epochId;
      ledger.archEvoState.lastPlannedDay = s.day;
      ledger.archEvoState.lastPlannedAction = evoPlan.action;

      // D1. Wood Walls -> Fireproof Stone Walls (real Stone Wall blueprints via applyToolAtTile)
      if (
        s.research.unlocked.stonecutting &&
        wallScan.woodWalls.length > 0 &&
        s.resources.stone >= 45
      ) {
        const stoneBudget = Math.max(0, Math.floor(s.resources.stone) - 20);
        const stoneBatch = computeWallUpgradeBatch(wallScan.woodWalls, 2, { stone: stoneBudget }, 3);
        const realUnitStone = STRUCTURES.stone_wall.cost.stone ?? 5;
        if (
          stoneBatch.upgrades.length > 0 &&
          s.resources.stone >= stoneBatch.upgrades.length * realUnitStone + 20
        ) {
          const orderId = `civ-wall-stone-${++ledger.serial}`;
          const savedOld: Array<{ x: number; y: number; structure: Tile['structure'] }> = [];
          const placed: Cell[] = [];
          let ok = true;
          for (const u of stoneBatch.upgrades) {
            const tile = s.tiles[u.y]?.[u.x];
            if (!tile || tile.structure?.type !== 'wood_wall' || tile.blueprint) {
              ok = false;
              break;
            }
            savedOld.push({ x: u.x, y: u.y, structure: tile.structure });
            tile.structure = null;
            if (!applyToolAtTile(s, u.x, u.y, { category: 'build', structure: 'stone_wall' }, true)) {
              ok = false;
              break;
            }
            tile.blueprint!.projectId = orderId;
            placed.push({ x: u.x, y: u.y, structure: 'stone_wall' });
          }
          if (!ok || !placed.length) {
            for (const p of placed) {
              applyToolAtTile(s, p.x, p.y, { category: 'orders', action: 'cancel' }, true);
            }
            for (const old of savedOld) {
              if (s.tiles[old.y]?.[old.x]) s.tiles[old.y][old.x].structure = old.structure;
            }
            markGridDirty(s);
          } else {
            civDemandCache.delete(s);
            const decision = emitLiving(s, {
              kind: 'decision',
              actor: builder.id,
              plan: orderId,
              action: 'build',
              choice: 'Stone Wall Masonry Upgrade',
              text: `Upgrading ${placed.length} timber wall${placed.length > 1 ? 's' : ''} into fireproof Stone Walls (${placed.length * realUnitStone} stone).`,
              why: 'Architectural Tier-Up: replace flammable wood walls with stone masonry.',
              x: placed[0].x,
              y: placed[0].y,
            });
            ledger.active = {
              id: orderId,
              key: `wall_tier_stone_${ledger.serial}`,
              label: 'Stone Wall Masonry Upgrade',
              orders: placed,
              decision,
              createdAt: s.gameTime,
            };
            return true;
          }
        }
      }

      // D2. Stone Walls -> Reinforced Steel Citadels (respecting weaponQueue, readiness steel,
      //     and reserving Components for pending Cross-Biome Hydroponics & Physical Alien Facilities!)
      const alienFacilityCompNeeded =
        s.day >= ALIEN_FACILITY_AUTO_MIN_DAY &&
        Boolean(s.autopilot?.enabled) &&
        hasAlienSalvageOrTechUnlocked(s).hasAccess &&
        ((c.xeno_lab ?? 0) === 0 || (c.zero_point_gen ?? 0) === 0 || (c.xeno_forge ?? 0) === 0);
      const biomeHydroCompNeeded =
        s.day >= CROSS_BIOME_THERMAL_MIN_DAY &&
        Boolean(s.autopilot?.enabled) &&
        (s.biome === 'tundra' || s.biome === 'desert') &&
        (c.hydroponics_basin ?? 0) < 2;
      const wallCompReserve = alienFacilityCompNeeded ? 16 : biomeHydroCompNeeded ? 6 : 2;
      const deferWallSteelPlating =
        (alienFacilityCompNeeded || biomeHydroCompNeeded) &&
        ledger.archEvoState.totalWallsUpgradedToSteel >= 3;
      if (
        !deferWallSteelPlating &&
        s.research.unlocked.metallurgy &&
        s.research.unlocked.electricity &&
        wallScan.stoneWalls.length > 0 &&
        !(s.weaponOrders?.items?.length)
      ) {
        const steelBudget = Math.max(
          0,
          Math.floor(s.resources.steel) - (steelReserve + totalSteelShield + 30)
        );
        const compBudget = Math.max(0, Math.floor(s.resources.component ?? 0) - wallCompReserve);
        if (
          steelBudget >= UPGRADE_COSTS.wallToSteelCitadel.steel &&
          compBudget >= UPGRADE_COSTS.wallToSteelCitadel.component
        ) {
          const steelBatch = computeWallUpgradeBatch(
            wallScan.stoneWalls,
            3,
            { steel: steelBudget, component: compBudget },
            3
          );
          if (
            steelBatch.upgrades.length > 0 &&
            s.resources.steel >= steelBatch.totalCost.steel + steelReserve + totalSteelShield + 30 &&
            (s.resources.component ?? 0) >= steelBatch.totalCost.component + wallCompReserve
          ) {
            s.resources.steel = Math.max(0, s.resources.steel - steelBatch.totalCost.steel);
            s.resources.component = Math.max(
              0,
              (s.resources.component ?? 0) - steelBatch.totalCost.component
            );
            for (const u of steelBatch.upgrades) {
              const tile = s.tiles[u.y]?.[u.x];
              if (tile?.structure?.type === 'stone_wall') {
                const newMaxHp = Math.max(tile.structure.maxHp + u.hpGain, 420);
                tile.structure.maxHp = newMaxHp;
                tile.structure.hp = Math.min(newMaxHp, tile.structure.hp + u.hpGain);
                tile.structure.quality = 'masterwork';
                tile.structure.qualityTitle = 'Reinforced Steel Citadel';
                ledger.steelReinforcedWalls.add(`${u.x},${u.y}`);
              }
            }
            ledger.archEvoState.totalWallsUpgradedToSteel += steelBatch.upgrades.length;
            markGridDirty(s);
            const first = steelBatch.upgrades[0];
            emitLiving(s, {
              kind: 'decision',
              actor: builder.id,
              plan: `civ-wall-steel-${++ledger.serial}`,
              action: 'build',
              choice: 'Reinforced Steel Citadel Upgrade',
              text: `Reinforced ${steelBatch.upgrades.length} stone wall${steelBatch.upgrades.length > 1 ? 's' : ''} with Steel Citadel plating (${steelBatch.totalCost.steel} steel, ${steelBatch.totalCost.component} components).`,
              why: 'Architectural Tier-Up: harden colony fortifications into Reinforced Steel Citadels.',
              x: first.x,
              y: first.y,
            });
            return true;
          }
        }
      }

      // D3. Larger 7x7 Grand Family Estates & 9x7 Great Market Halls
      //     (Yield when a Day 14+ Alien colony already holds exact materials to build xeno_lab or zero_point_gen!)
      const alienFacilityReadyNow =
        alienFacilityCompNeeded &&
        !unarmed &&
        !unarmored &&
        !(s.weaponOrders?.items?.length) &&
        s.weather.type !== 'solar_flare' &&
        (((c.xeno_lab ?? 0) === 0 &&
          (s.resources.component ?? 0) >= (STRUCTURES.xeno_lab.cost.component ?? 4) &&
          s.resources.steel >=
            (STRUCTURES.xeno_lab.cost.steel ?? 85) + Math.min(steelReserve, 12) + readinessSteelShield &&
          (s.resources.silver ?? 0) >= (STRUCTURES.xeno_lab.cost.silver ?? 60) + 10) ||
          ((c.zero_point_gen ?? 0) === 0 &&
            (s.resources.component ?? 0) >= (STRUCTURES.zero_point_gen.cost.component ?? 6) &&
            s.resources.steel >=
              (STRUCTURES.zero_point_gen.cost.steel ?? 140) +
                Math.min(steelReserve, 12) +
                readinessSteelShield &&
            (s.resources.silver ?? 0) >= (STRUCTURES.zero_point_gen.cost.silver ?? 120) + 10));
      if (!alienFacilityReadyNow && s.research.unlocked.stonecutting && s.resources.stone >= 160) {
        const estatesBuilt = ledger.archEvoState.builtBlueprints.grand_family_estate ?? 0;
        const marketBuilt = ledger.archEvoState.builtBlueprints.great_market_hall ?? 0;
        const candidateBpId: GrandBlueprintId | null =
          evoPlan.blueprintId === 'grand_family_estate' || estatesBuilt < 1
            ? estatesBuilt < 2
              ? 'grand_family_estate'
              : null
            : evoPlan.blueprintId === 'great_market_hall' || marketBuilt < 1
              ? marketBuilt < 1
                ? 'great_market_hall'
                : null
              : null;
        if (candidateBpId) {
          const spec = GRAND_BLUEPRINTS[candidateBpId];
          const key =
            candidateBpId === 'grand_family_estate'
              ? `grand_estate_${estatesBuilt + 1}`
              : 'grand_market_hall';
          if (!ledger.vetoedKeys.has(key) && !ledger.completedKeys.has(key)) {
            const grandRole: MasterplanDistrictId =
              candidateBpId === 'grand_family_estate' ? 'residential_row' : 'civic_square';
            const plot = findSpaciousHallPlot(
              s,
              pol.radius,
              builder,
              spec.width,
              spec.height,
              22,
              grandRole
            );
            if (plot) {
              const cells = mapGrandBlueprintCellsToReal(plot, spec.cells, true);
              if (
                placeMulti(
                  key,
                  cells,
                  spec.name,
                  evoPlan.rationale,
                  totalSteelShield,
                  steelReserve,
                  15
                )
              ) {
                return true;
              }
            }
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // 31E. Day 10+ Master Architect Road Paving (architectCleanerNightlife)
    //      Real-cost timber/stone walkways connecting building doors & town square;
    //      strictly exterior walkable floors — never blocks doorways or encloses walkways!
    // -----------------------------------------------------------------------
    const architect = assignMasterArchitect(s, ledger.acnState);
    if (architect.architectPawnId) {
      const preferStone = Boolean(s.research.unlocked.stonecutting) && s.resources.stone >= 45;
      const roadPlan = planColonyRoadNetwork(s, ledger.acnState, { preferStone });
      computeColonyCivicPride(s, ledger.acnState, roadPlan);
      const pavedRoadTiles = roadPlan.tiles.filter((rt) => {
        const t = s.tiles[rt.y]?.[rt.x];
        return Boolean(t && paved(t));
      }).length;
      if (pavedRoadTiles < 5) {
        const pendingRoadTiles = roadPlan.tiles
          .filter((rt) => {
            if (
              rt.status !== 'needs_wood' &&
              rt.status !== 'needs_stone' &&
              !(preferStone && rt.status === 'upgrade_to_stone')
            ) {
              return false;
            }
            const tile = s.tiles[rt.y]?.[rt.x];
            if (
              !tile ||
              tile.structure ||
              tile.blueprint ||
              tile.terrain === 'water' ||
              tile.terrain === 'rich_soil' ||
              tile.natural !== 'none' ||
              tile.zone !== 'none' ||
              tile.cropPlan ||
              isBlueprintTileAvoided(s, tile.x, tile.y) ||
              !withinArea(s, tile, pol.radius) ||
              isTileEnclosed(s, tile.x, tile.y)
            ) {
              return false;
            }
            const targetFloor: 'wood_floor' | 'stone_floor' =
              (rt.status === 'needs_stone' || rt.status === 'upgrade_to_stone') && preferStone
                ? 'stone_floor'
                : 'wood_floor';
            if (tile.terrain === targetFloor) return false;
            if (targetFloor === 'wood_floor' && s.resources.wood < woodReserve + 40) return false;
            return true;
          })
          .sort((a, b) => {
            const rank = (st: typeof a.status) => (st === 'upgrade_to_stone' ? 1 : 0);
            const rDiff = rank(a.status) - rank(b.status);
            if (rDiff !== 0) return rDiff;
            if (a.isMainAvenue !== b.isMainAvenue) return a.isMainAvenue ? -1 : 1;
            return a.y - b.y || a.x - b.x;
          });

        if (pendingRoadTiles.length > 0) {
          const batchCells: Cell[] = pendingRoadTiles.slice(0, 5).map((rt) => ({
            x: rt.x,
            y: rt.y,
            structure:
              (rt.status === 'needs_stone' || rt.status === 'upgrade_to_stone') && preferStone
                ? 'stone_floor'
                : 'wood_floor',
          }));
          const roadKey = `master_road_${batchCells[0].x}_${batchCells[0].y}_${batchCells[0].structure}`;
          const isStoneBatch = batchCells.some((bc) => bc.structure === 'stone_floor');
          if (
            placeMulti(
              roadKey,
              batchCells,
              isStoneBatch ? 'Master Architect Stone Avenue' : 'Master Architect Timber Walkway',
              `Master Architect ${architect.architectName ?? 'Builder'} paving ${batchCells.length} exterior street tile${batchCells.length > 1 ? 's' : ''} linking doors & town square.`,
              0,
              0,
              isStoneBatch ? 15 : 0
            )
          ) {
            return true;
          }
        }
      }
    }
  }

  // =========================================================================
  // WAVE 48 TRACK 2 (48A) + WAVE 57 TRACK 3 — 3-Tier Indoor Children's Schoolhouse Builder (Day 6+)
  // Tier 1: Preferred 5x4 enclosed Schoolhouse & Playroom aligned onto children_schoolhouse block.
  // Tier 2: Compact 4x4 enclosed Schoolhouse (walls, door, school_desk, torch/lamp) if 5x4 doesn't fit.
  // Tier 3 (Day 10+): Real-cost school_desk (24 wood, 4 steel, 0W) inside an existing enclosed
  // Dining/Cafe/Tavern/Civic hall via findIndoorDistrictSite so ~100% of colonies get an active Schoolhouse!
  // 100% real Wood/Stone/Steel costs, strictly Day 6+, Autopilot-gated, respects all shields!
  // =========================================================================
  if (
    s.day >= CHILDREN_SCHOOLHOUSE_MIN_DAY &&
    s.autopilot?.enabled === true &&
    !hostilesPresent &&
    goalDelegated(s, 'dorm') &&
    goalDelegated(s, 'table') &&
    !hasChildrenSchoolhouse(s) &&
    !holdCafeForTavernHall &&
    !ledger.vetoedKeys.has('children_schoolhouse')
  ) {
    const wqSchoolShield = (s.weaponOrders?.items ?? []).reduce(
      (sum, item) => sum + (WEAPONS[item.weapon]?.craftCost?.steel ?? 30),
      0
    );
    const schoolSteelShield = coreReadinessSteelShield + wqSchoolShield;
    const deskOnlySteelShield = wqSchoolShield + (s.day >= 10 ? 0 : coreReadinessSteelShield);
    const useStone5x4 = s.resources.stone >= 80;
    const useStone4x4 = s.resources.stone >= 70;
    const pwrSchool = getColonyPowerBreakdown(s);
    const useLamp =
      Boolean(s.research.unlocked.electricity) &&
      (c.solar_panel ?? 0) >= 1 &&
      (c.battery ?? 0) >= 1 &&
      wqSchoolShield === 0 &&
      pwrSchool.totalGeneratedW >= pwrSchool.demandW + (STRUCTURES.lamp.powerUse ?? 25) &&
      s.resources.steel >=
        (STRUCTURES.school_desk.cost.steel ?? 4) +
          (STRUCTURES.lamp.cost.steel ?? 8) +
          steelReserve +
          schoolSteelShield;
    const effectiveRoomSteelShield = useLamp ? schoolSteelShield : deskOnlySteelShield;
    const effectiveRoomSteelReserve = useLamp ? steelReserve : Math.min(steelReserve, 12);

    // Tier 1: Preferred 5x4 enclosed Children's Schoolhouse & Playroom
    const plot5x4 = findSpaciousHallPlot(s, pol.radius, builder, 5, 4, 22, 'children_schoolhouse');
    if (plot5x4) {
      const cells5x4 = buildChildrenSchoolhouseCells(plot5x4, useStone5x4, useLamp);
      if (
        placeMulti(
          'children_schoolhouse',
          cells5x4,
          useStone5x4
            ? "Stone Children's Schoolhouse & Playroom"
            : "Children's Schoolhouse & Playroom",
          'Dedicated enclosed indoor nursery, schoolhouse, and playroom with a school desk, craft table, book shelf, and warm lighting facing the avenue.',
          effectiveRoomSteelShield,
          effectiveRoomSteelReserve,
          useStone5x4 ? 10 : 0
        )
      ) {
        return true;
      }
    }

    // Tier 2: Compact 4x4 enclosed Schoolhouse when 5x4 doesn't fit (or on Day 10+ when 5x4 is unaffordable)
    if (!plot5x4 || s.day >= 10) {
      const plot4x4 = findSpaciousHallPlot(s, pol.radius, builder, 4, 4, 24, 'children_schoolhouse');
      if (plot4x4) {
        const cells4x4 = buildCompactChildrenSchoolhouseCells(plot4x4, useStone4x4, useLamp);
        if (
          placeMulti(
            'children_schoolhouse',
            cells4x4,
            useStone4x4
              ? "Compact Stone Children's Schoolhouse"
              : "Compact Children's Schoolhouse",
            'Compact enclosed 4x4 indoor schoolhouse with a school desk and warm lighting fitted into crowded or rocky colony terrain.',
            effectiveRoomSteelShield,
            effectiveRoomSteelReserve,
            useStone4x4 ? 10 : 0
          )
        ) {
          return true;
        }
      }
    }

    // Tier 3 (Day 10+): Indoor Hall Fallback placing a real-cost school_desk (24 wood, 4 steel, 0W)
    // inside an existing warm enclosed Dining/Cafe/Tavern/Civic hall via findIndoorDistrictSite.
    if (s.day >= 10 && !ledger.vetoedKeys.has('children_schoolhouse_desk')) {
      const indoorDeskSite = findIndoorDistrictSite(
        s,
        'school_desk',
        ['dining', 'cafe', 'tavern', 'entertainment'],
        pol.radius,
        builder
      );
      if (
        indoorDeskSite &&
        placeSingle(
          'children_schoolhouse_desk',
          'school_desk',
          indoorDeskSite,
          "Indoor Schoolhouse Desk",
          'Install a real-cost Children’s School & Play Desk inside an existing enclosed Dining, Cafe, Tavern, or Civic hall so colony children have a warm Indoor Schoolhouse.',
          deskOnlySteelShield,
          Math.min(steelReserve, 12),
          false
        )
      ) {
        return true;
      }
    }
  }

  // =========================================================================
  // WAVE 47 TRACK 1 — 3 Dedicated Enclosed Storage Rooms (Day 10-18+),
  // Rich Living Bedroom Furniture (Day 10+), & Diverse Layered Perimeter Defenses (Day 12+).
  // 100% real Wood/Stone/Steel costs via placeMulti/placeSingle, strict weaponQueue &
  // reserve shields, Day 1-9 and Wave 27/28/29/31 strictly preserved.
  // =========================================================================
  if (
    s.day >= 10 &&
    !hostilesPresent &&
    goalDelegated(s, 'dorm') &&
    goalDelegated(s, 'table') &&
    (hasCoreProduction || s.day >= 12)
  ) {
    const wqSteelShield = (s.weaponOrders?.items ?? []).reduce(
      (sum, item) => sum + (WEAPONS[item.weapon]?.craftCost?.steel ?? 30),
      0
    );
    const totalDefenseSteelShield = readinessSteelShield + wqSteelShield;

    // 52A. Cross-Biome Thermal & Food Resilience (Day 10+ Tundra & Desert ONLY):
    // Proactively schedules secondary indoor heater/cooler, climate-proof hydroponics_basin
    // (up to 2), and linked sun_lamp (1) when electricity is unlocked and reserves/power headroom
    // are strictly safe — zero freebies, Day 1-9 & temperate Suite 159/161 100% untouched!
    if (
      s.day >= CROSS_BIOME_THERMAL_MIN_DAY &&
      s.autopilot?.enabled === true &&
      (s.biome === 'tundra' || s.biome === 'desert') &&
      s.research.unlocked.electricity &&
      s.weather.type !== 'solar_flare' &&
      hasSteadyElectricGrid(s) &&
      wqSteelShield === 0
    ) {
      const effectiveGenW = getEffectiveGridGenerationW(s);
      const pwrBio = getColonyPowerBreakdown(s);

      // 1. Secondary Tundra Electric Heater (keep both residential quarters & production/research hall warm)
      if (
        s.biome === 'tundra' &&
        goalDelegated(s, 'heater') &&
        (c.heater ?? 0) < 2 &&
        effectiveGenW >= pwrBio.demandW + (STRUCTURES.heater.powerUse ?? 90)
      ) {
        const site = findCrossBiomeThermalOrHydroSite(s, 'heater', pol.radius, builder, rooms);
        if (
          placeSingle(
            `tundra_heater_${(c.heater ?? 0) + 1}`,
            'heater',
            site,
            'Tundra Electric Heater',
            'Maintain warm indoor living and research rooms across harsh tundra winters.',
            coreReadinessSteelShield,
            steelReserve,
            false
          )
        ) {
          return true;
        }
      }

      // 2. Secondary Desert Freezer Cooler (cold storage + living/research thermal comfort in heatwaves)
      if (
        s.biome === 'desert' &&
        goalDelegated(s, 'heater') &&
        (c.cooler ?? 0) < 2 &&
        effectiveGenW >= pwrBio.demandW + (STRUCTURES.cooler.powerUse ?? 110)
      ) {
        const site = findCrossBiomeThermalOrHydroSite(s, 'cooler', pol.radius, builder, rooms);
        if (
          placeSingle(
            `desert_cooler_${(c.cooler ?? 0) + 1}`,
            'cooler',
            site,
            'Desert Freezer Cooler',
            'Keep indoor living, research, and cold storage rooms safe through desert heatwaves.',
            coreReadinessSteelShield,
            steelReserve,
            false
          )
        ) {
          return true;
        }
      }

      // 3. Climate-Proof Indoor Hydroponics Basins (up to 2 basins: 35 steel + 1 comp, 70W, keeps >= 2 comp reserve)
      const hydroDef = STRUCTURES.hydroponics_basin;
      const hydroCompCost = hydroDef.cost.component ?? 1;
      const hydroPowerW = hydroDef.powerUse ?? 70;
      if (
        (c.hydroponics_basin ?? 0) < 2 &&
        (s.resources.component ?? 0) >= hydroCompCost + 2 &&
        effectiveGenW >= pwrBio.demandW + hydroPowerW
      ) {
        const site = findCrossBiomeThermalOrHydroSite(s, 'hydroponics_basin', pol.radius, builder, rooms);
        if (
          placeSingle(
            `biome_hydroponics_${(c.hydroponics_basin ?? 0) + 1}`,
            'hydroponics_basin',
            site,
            'Indoor Hydroponics Basin',
            `Ensure year-round indoor food harvests on ${s.biome} maps regardless of winter frost or desert heatwaves.`,
            totalDefenseSteelShield,
            steelReserve,
            false
          )
        ) {
          return true;
        }
      }

      // 4. Linked Horticultural Sun Lamp (+35% daytime hydroponics yield, 35 steel + 1 comp, 350W daytime + 50W margin)
      const sunDef = STRUCTURES.sun_lamp;
      const sunCompCost = sunDef.cost.component ?? 1;
      const sunPowerW = sunDef.powerUse ?? 350;
      if (
        (c.hydroponics_basin ?? 0) >= 1 &&
        (c.sun_lamp ?? 0) < 1 &&
        (s.resources.component ?? 0) >= sunCompCost + 2 &&
        effectiveGenW >= pwrBio.demandW + sunPowerW + 50
      ) {
        const site = findCrossBiomeThermalOrHydroSite(s, 'sun_lamp', pol.radius, builder, rooms);
        if (
          placeSingle(
            'biome_sun_lamp_1',
            'sun_lamp',
            site,
            'Horticultural Sun Lamp',
            'Boost nearby indoor Hydroponics Basins by +35% during daylight hours with verified power headroom.',
            totalDefenseSteelShield,
            steelReserve,
            false
          )
        ) {
          return true;
        }
      }
    }

    // 47A. Three Specialized Enclosed Storage Rooms (Granary & Cold Storage, Armory & Wardrobe Vault, Materials Warehouse)
    if (!hasArmoryWardrobeVault(s) && !ledger.vetoedKeys.has('armory_wardrobe_vault')) {
      const useStone = s.resources.stone >= 85;
      const plot = findSpaciousHallPlot(s, pol.radius, builder, 5, 4, 22, 'storage_quarter');
      if (plot) {
        const cells = buildArmoryWardrobeVaultCells(plot, useStone);
        if (
          placeMulti(
            'armory_wardrobe_vault',
            cells,
            useStone ? 'Stone Armory & Wardrobe Vault' : 'Armory & Wardrobe Vault',
            'Dedicated enclosed Armory & Wardrobe Vault with 3 shelf racks for weapons, armor, helmets, and coats.',
            0,
            0,
            useStone ? 10 : 0
          )
        ) {
          return true;
        }
      }
    }

    if (!hasGranaryColdStorage(s, rooms) && !ledger.vetoedKeys.has('granary_cold_storage')) {
      const useStone = s.resources.stone >= 85;
      const canCool =
        Boolean(s.research.unlocked.electricity) &&
        hasSteadyElectricGrid(s) &&
        power.demand + (STRUCTURES.cooler.powerUse ?? 110) <= getEffectiveGridGenerationW(s) &&
        s.resources.steel >= (STRUCTURES.cooler.cost.steel ?? 18) + steelReserve + totalDefenseSteelShield;
      const plot = findSpaciousHallPlot(s, pol.radius, builder, 5, 4, 22, 'storage_quarter');
      if (plot) {
        const cells = buildGranaryColdStorageCells(plot, useStone, canCool);
        if (
          placeMulti(
            'granary_cold_storage',
            cells,
            useStone ? 'Stone Granary & Cold Storage' : 'Granary & Cold Storage',
            canCool
              ? 'Dedicated enclosed Granary & Cold Storage with Freezer Cooler, shelving, and indoor stockpile for rations.'
              : 'Dedicated enclosed Granary with shelving and roofed indoor stockpile to protect harvests.',
            canCool ? totalDefenseSteelShield : 0,
            canCool ? steelReserve : 0,
            useStone ? 10 : 0
          )
        ) {
          return true;
        }
      }
    }

    if (s.day >= 12 && !hasMaterialsWarehouse(s) && !ledger.vetoedKeys.has('materials_warehouse')) {
      const useStone = s.resources.stone >= 105;
      const plot6x5 = findSpaciousHallPlot(s, pol.radius, builder, 6, 5, 22, 'storage_quarter');
      const plot5x4 = !plot6x5
        ? findSpaciousHallPlot(s, pol.radius, builder, 5, 4, 22, 'storage_quarter')
        : null;
      const plot = plot6x5 ?? plot5x4;
      if (plot) {
        const cells = plot6x5
          ? buildMaterialsWarehouseCells(plot, useStone)
          : buildCompactMaterialsWarehouseCells(plot, useStone);
        if (
          placeMulti(
            'materials_warehouse',
            cells,
            useStone ? 'Stone Materials Warehouse' : 'Materials Warehouse',
            'Dedicated enclosed Materials Warehouse with shelving and an expanded roofed stockpile bay for bulk goods.',
            0,
            0,
            useStone ? 12 : 0
          )
        ) {
          return true;
        }
      }
    }

    // 47B. Day 10+ Rich Living Bedroom Furniture (lamp/torch, shelf, table, heater/cooler)
    if (wqSteelShield === 0) {
      const furnish = findBedroomFurnishingPlan(
        s,
        pol.radius,
        builder,
        power,
        woodReserve,
        steelReserve,
        totalDefenseSteelShield,
        ledger.vetoedKeys
      );
      if (
        furnish &&
        placeSingle(
          furnish.key,
          furnish.structure,
          furnish.site,
          furnish.label,
          furnish.why,
          totalDefenseSteelShield,
          steelReserve
        )
      ) {
        return true;
      }
    }

    // 47C. Day 12+ Diverse Layered Perimeter Defenses (Sandbag arcs, Spike Trap chokes, Crossfire Turrets & Mortar)
    if (s.day >= 12 && goalDelegated(s, 'sandbag')) {
      const sandbagTarget = Math.min(8, Math.max(4, residents.length + 1));
      const trapTarget = Math.min(6, Math.max(4, Math.ceil(residents.length * 0.8)));
      const turretTarget = Math.min(4, Math.max(2, Math.floor(residents.length / 2)));
      const mortarTarget = s.day >= 22 && residents.length >= 6 ? 2 : 1;
      const pwrBreakdown = getColonyPowerBreakdown(s);

      // 1. Mortar Artillery Battery once Precision Turrets is unlocked (0W power draw, counters sieges!)
      if (
        s.research.unlocked.precision_turrets &&
        (c.mortar ?? 0) < mortarTarget &&
        wqSteelShield === 0
      ) {
        const site = findPerimeterSite(s, 'mortar', pol.radius, builder);
        if (
          placeSingle(
            `mortar_battery_${(c.mortar ?? 0) + 1}`,
            'mortar',
            site,
            'Mortar Artillery Battery',
            'Layered perimeter defense: deploy Mortar Artillery for siege counter-battery fire.',
            coreReadinessSteelShield,
            steelReserve
          )
        ) {
          return true;
        }
      }

      // 2. Sandbag Cover Arcs (low-cost stone + wood ballistic cover)
      if ((c.sandbag ?? 0) < sandbagTarget && s.resources.stone >= 12) {
        const site = findPerimeterSite(s, 'sandbag', pol.radius, builder);
        if (
          placeSingle(
            `layered_sandbag_${(c.sandbag ?? 0) + 1}`,
            'sandbag',
            site,
            'Layered Sandbag Cover Arc',
            'Layered perimeter defense: extend ballistic sandbag cover arcs along outer flanks.'
          )
        ) {
          return true;
        }
      }

      // 3. Spike Trap Choke Tiles (soften raider/breacher rushes and rebuild sprung traps)
      if ((c.spike_trap ?? 0) < trapTarget && wqSteelShield === 0) {
        const site = findPerimeterSite(s, 'spike_trap', pol.radius, builder);
        if (
          placeSingle(
            `layered_trap_${(c.spike_trap ?? 0) + 1}`,
            'spike_trap',
            site,
            'Perimeter Choke Spike Trap',
            'Layered perimeter defense: arm outer approach lanes with choke spike traps.',
            coreReadinessSteelShield,
            steelReserve
          )
        ) {
          return true;
        }
      }

      // 4. Crossfire Auto-Turrets (capped at 4 and strictly gated by real power headroom!)
      if (
        s.research.unlocked.precision_turrets &&
        (c.solar_panel ?? 0) >= 1 &&
        (c.battery ?? 0) >= 1 &&
        (c.turret ?? 0) < turretTarget &&
        wqSteelShield === 0 &&
        pwrBreakdown.totalGeneratedW >= pwrBreakdown.demandW + (STRUCTURES.turret.powerUse ?? 150)
      ) {
        const site = findPerimeterSite(s, 'turret', pol.radius, builder);
        if (
          placeSingle(
            `crossfire_turret_${(c.turret ?? 0) + 1}`,
            'turret',
            site,
            'Crossfire Auto-Turret',
            'Layered perimeter defense: deploy an overlapping crossfire Auto-Turret with verified power headroom.',
            coreReadinessSteelShield,
            steelReserve
          )
        ) {
          return true;
        }
      }
    }

    // -----------------------------------------------------------------------
    // WAVE 48 TRACK 2 (48C) — Day 14+ Physical Alien Production & Power Facilities
    // Automatically plans & builds real-cost xeno_lab, zero_point_gen, xeno_forge,
    // synth_kitchen, android_cradle, and dream_dome inside the Industrial/Xeno
    // & Civic Masterplan blocks once electricity/armory & Alien salvage/blueprints
    // are unlocked and Component/Steel/Silver reserves allow — strictly NEVER
    // blocking Modular Starship completion or defense readiness!
    // -----------------------------------------------------------------------
    if (
      s.day >= ALIEN_FACILITY_AUTO_MIN_DAY &&
      s.autopilot?.enabled === true &&
      s.weather.type !== 'solar_flare' &&
      wqSteelShield === 0 &&
      !unarmed &&
      !unarmored
    ) {
      const alienStatus = hasAlienSalvageOrTechUnlocked(s);
      if (alienStatus.hasAccess) {
        const pwrAlien = getColonyPowerBreakdown(s);
        const effectiveAlienGenW = getEffectiveGridGenerationW(s);
        const headroomW = effectiveAlienGenW - pwrAlien.demandW;
        const needZeroPointFirst = (c.zero_point_gen ?? 0) === 0 && headroomW < 300;
        const alienSteelReserve = Math.min(steelReserve, 12);

        type AlienFacilitySpec = {
          key: string;
          structure: StructureType;
          requiresTech: 'electricity' | 'armory';
          role: MasterplanDistrictId;
          preferIndoors: boolean;
          label: string;
          why: string;
        };

        const baseAlienSpecs: AlienFacilitySpec[] = [
          {
            key: 'alien_xeno_lab',
            structure: 'xeno_lab',
            requiresTech: 'electricity',
            role: 'industrial_xeno',
            preferIndoors: true,
            label: 'Xeno-Decoding Lab',
            why: 'Recovered Alien salvage unlocked reverse-engineering; build a physical Xeno-Decoding Lab in the Industrial & Xeno Quarter.',
          },
          {
            key: 'alien_zero_point_gen',
            structure: 'zero_point_gen',
            requiresTech: 'electricity',
            role: 'industrial_xeno',
            preferIndoors: false,
            label: 'Zero-Point Reactor',
            why: 'Install a clean +5,000W Zero-Point Reactor in the Industrial & Xeno Quarter to power all Alien facilities without fuel.',
          },
          {
            key: 'alien_xeno_forge',
            structure: 'xeno_forge',
            requiresTech: 'armory',
            role: 'industrial_xeno',
            preferIndoors: true,
            label: 'Xeno-Forge Foundry',
            why: 'Construct a physical Xeno-Forge Foundry in the Industrial & Xeno Quarter to forge Alien weapons and exo-armor.',
          },
          {
            key: 'alien_synth_kitchen',
            structure: 'synth_kitchen',
            requiresTech: 'electricity',
            role: 'industrial_xeno',
            preferIndoors: true,
            label: 'Molecular Synth-Kitchen',
            why: 'Construct a Molecular Synth-Kitchen to synthesize 14 high-nutrition meals from every 10 raw food.',
          },
          {
            key: 'alien_android_cradle',
            structure: 'android_cradle',
            requiresTech: 'armory',
            role: 'industrial_xeno',
            preferIndoors: true,
            label: 'Android Ascension Cradle',
            why: 'Construct an Android Ascension Cradle in the Industrial & Xeno Quarter for Xeno-Android body ascension.',
          },
          {
            key: 'alien_dream_dome',
            structure: 'dream_dome',
            requiresTech: 'electricity',
            role: 'civic_square',
            preferIndoors: false,
            label: 'Holographic Dream-Dome',
            why: 'Erect a Holographic Dream-Dome in Civic Square to elevate colony morale and cultural inspiration.',
          },
        ];

        const orderedAlienSpecs = needZeroPointFirst
          ? [
              ...baseAlienSpecs.filter((sp) => sp.structure === 'zero_point_gen'),
              ...baseAlienSpecs.filter((sp) => sp.structure !== 'zero_point_gen'),
            ]
          : baseAlienSpecs;

        for (const spec of orderedAlienSpecs) {
          if ((c[spec.structure] ?? 0) > 0 || ledger.vetoedKeys.has(spec.key)) continue;
          if (!s.research.unlocked[spec.requiresTech]) continue;

          const def = STRUCTURES[spec.structure];
          const powerUse = def.powerUse ?? 0;
          if (powerUse > 0 && (!hasSteadyElectricGrid(s) || effectiveAlienGenW < pwrAlien.demandW + powerUse)) {
            continue;
          }

          const costSteel = def.cost.steel ?? 0;
          const costSilver = def.cost.silver ?? 0;
          const costComp = def.cost.component ?? 0;
          const availComp = s.resources.component ?? 0;
          // Never spend the colony's only 3 components on secondary luxury facilities (synth_kitchen /
          // dream_dome) before the 4-component Xeno-Decoding Lab is online.
          if (
            (spec.structure === 'synth_kitchen' || spec.structure === 'dream_dome') &&
            (c.xeno_lab ?? 0) === 0 &&
            availComp < 4
          ) {
            continue;
          }
          if (
            s.resources.steel < costSteel + alienSteelReserve + totalDefenseSteelShield ||
            (s.resources.silver ?? 0) < costSilver + 10 ||
            availComp < costComp
          ) {
            continue;
          }

          const site =
            findMasterplanFacilitySite(
              s,
              spec.structure,
              spec.role,
              pol.radius,
              builder,
              spec.preferIndoors
            ) ?? findCivicBuildSite(s, spec.structure, pol.radius, builder);
          if (
            site &&
            placeSingle(
              spec.key,
              spec.structure,
              site,
              spec.label,
              spec.why,
              totalDefenseSteelShield,
              alienSteelReserve,
              false
            )
          ) {
            return true;
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // WAVE 48 TRACK 2 (48D) — Outdoor Play Area Courtyard beside Schoolhouse (Day 10+)
    // -----------------------------------------------------------------------
    if (
      s.autopilot?.enabled === true &&
      hasChildrenSchoolhouse(s) &&
      !(c.horseshoe_pin ?? 0) &&
      !s.lanternLane &&
      !ledger.vetoedKeys.has('schoolhouse_play_yard') &&
      s.resources.wood >= woodReserve + 35
    ) {
      const playSite = findSchoolhousePlayYardSite(s, pol.radius, builder);
      if (
        playSite &&
        placeSingle(
          'schoolhouse_play_yard',
          'horseshoe_pin',
          playSite,
          'Schoolhouse Outdoor Play Yard',
          'Add an outdoor play courtyard beside the Children’s Schoolhouse & Playroom.'
        )
      ) {
        return true;
      }
    }

    // -----------------------------------------------------------------------
    // WAVE 48 TRACK 2 (48B) — Day 12+ Autonomous 2-Tile Masterplan Avenue Paving
    // Bounded batches strictly shielded behind food, defense, & Starship reserves;
    // real wood/stone costs via placeMulti, never overwriting crops/walls/structures!
    // -----------------------------------------------------------------------
    if (
      s.day >= MASTERPLAN_AVENUE_PAVING_MIN_DAY &&
      s.autopilot?.enabled === true &&
      s.resources.meal >= Math.max(8, residents.length * 3) &&
      (s.difficulty === 'chill' || (c.sandbag ?? 0) >= 2)
    ) {
      const masterplan = computeCityMasterplan(s);
      const plannedAvenueTiles = findMasterplanAvenuePavingTiles(s, masterplan, 12)
        .filter((pt) => {
          const tile = s.tiles[pt.y]?.[pt.x];
          return Boolean(
            tile &&
              !isBlueprintTileAvoided(s, pt.x, pt.y) &&
              withinArea(s, tile, pol.radius) &&
              hasReachableWalkableCardinalNeighbor(s, pt.x, pt.y) &&
              canColonyReach(s, builder.x, builder.y, pt.x, pt.y, true)
          );
        })
        .slice(0, 6);
      if (plannedAvenueTiles.length > 0) {
        const batchCells: Cell[] = plannedAvenueTiles.map((pt) => ({
          x: pt.x,
          y: pt.y,
          structure: pt.structure,
        }));
        const isStoneBatch = batchCells.some((bc) => bc.structure === 'stone_floor');
        const batchStoneCost = batchCells.reduce(
          (sum, bc) => sum + (STRUCTURES[bc.structure].cost.stone ?? 0),
          0
        );
        const batchWoodCost = batchCells.reduce(
          (sum, bc) => sum + (STRUCTURES[bc.structure].cost.wood ?? 0),
          0
        );
        const reservesOk =
          (batchStoneCost === 0 || s.resources.stone >= batchStoneCost + 25) &&
          (batchWoodCost === 0 || s.resources.wood >= batchWoodCost + woodReserve + 40);
        if (reservesOk) {
          const aveKey = `masterplan_ave_${batchCells[0].x}_${batchCells[0].y}_${batchCells[0].structure}`;
          if (
            placeMulti(
              aveKey,
              batchCells,
              isStoneBatch ? 'Masterplan 2-Tile Stone Avenue' : 'Masterplan 2-Tile Timber Avenue',
              `Paving ${batchCells.length} tile${batchCells.length > 1 ? 's' : ''} along the 2-tile Master City Grid boulevards.`,
              0,
              0,
              isStoneBatch ? 25 : 0
            )
          ) {
            return true;
          }
        }
      }
    }

    // Resume Master Architect Road Paving on Day 10+ once Schoolhouse, storage rooms, furniture & layered defenses are in place!
    if (s.day >= 10) {
      const archAfter = assignMasterArchitect(s, ledger.acnState);
      if (archAfter.architectPawnId) {
        const preferStone = Boolean(s.research.unlocked.stonecutting) && s.resources.stone >= 45;
        const roadPlan = planColonyRoadNetwork(s, ledger.acnState, { preferStone });
        const pendingRoadTiles = roadPlan.tiles
          .filter((rt) => {
            if (
              rt.status !== 'needs_wood' &&
              rt.status !== 'needs_stone' &&
              !(preferStone && rt.status === 'upgrade_to_stone')
            ) {
              return false;
            }
            const tile = s.tiles[rt.y]?.[rt.x];
            if (
              !tile ||
              tile.structure ||
              tile.blueprint ||
              tile.terrain === 'water' ||
              tile.terrain === 'rich_soil' ||
              tile.natural !== 'none' ||
              tile.zone !== 'none' ||
              tile.cropPlan ||
              isBlueprintTileAvoided(s, tile.x, tile.y) ||
              !withinArea(s, tile, pol.radius) ||
              isTileEnclosed(s, tile.x, tile.y)
            ) {
              return false;
            }
            const targetFloor: 'wood_floor' | 'stone_floor' =
              (rt.status === 'needs_stone' || rt.status === 'upgrade_to_stone') && preferStone
                ? 'stone_floor'
                : 'wood_floor';
            if (tile.terrain === targetFloor) return false;
            if (targetFloor === 'wood_floor' && s.resources.wood < woodReserve + 40) return false;
            return true;
          })
          .sort((a, b) => {
            const rank = (st: typeof a.status) => (st === 'upgrade_to_stone' ? 1 : 0);
            const rDiff = rank(a.status) - rank(b.status);
            if (rDiff !== 0) return rDiff;
            if (a.isMainAvenue !== b.isMainAvenue) return a.isMainAvenue ? -1 : 1;
            return a.y - b.y || a.x - b.x;
          });
        if (pendingRoadTiles.length > 0) {
          const batchCells: Cell[] = pendingRoadTiles.slice(0, 5).map((rt) => ({
            x: rt.x,
            y: rt.y,
            structure:
              (rt.status === 'needs_stone' || rt.status === 'upgrade_to_stone') && preferStone
                ? 'stone_floor'
                : 'wood_floor',
          }));
          const roadKey = `master_road_${batchCells[0].x}_${batchCells[0].y}_${batchCells[0].structure}`;
          const isStoneBatch = batchCells.some((bc) => bc.structure === 'stone_floor');
          if (
            placeMulti(
              roadKey,
              batchCells,
              isStoneBatch ? 'Master Architect Stone Avenue' : 'Master Architect Timber Walkway',
              `Master Architect ${archAfter.architectName ?? 'Builder'} paving ${batchCells.length} exterior street tile${batchCells.length > 1 ? 's' : ''} linking doors & town square.`,
              0,
              0,
              isStoneBatch ? 15 : 0
            )
          ) {
            return true;
          }
        }
      }
    }
  }

  // =========================================================================
  // DISTRICT 3 — Stone Fortification & Perimeter Wall Upgrade
  // =========================================================================
  if (s.day >= 5 || hadCombat) {
    const stoneWallMin = s.day >= 8 || hadCombat ? 22 : 50;
    if (tryBuildStoneFortification(8, stoneWallMin)) {
      return true;
    }
  }

  // =========================================================================
  // CONNECTING VILLAGE WALKWAYS — 1-3 paid wood/stone floor tiles outside hall doors
  // =========================================================================
  if (tryBuildHallEntryWalkway()) {
    return true;
  }

  // =========================================================================
  // DISTRICT 1B — Expand Full Production Suite (Mill, Loom, Sewing Table, Forge, Herb Bench)
  // =========================================================================
  if (
    (s.day >= 5 || (s.day >= 3 && hasSpaciousProductionHall && hasFirstSocialVenue)) &&
    goalDelegated(s, 'table') &&
    s.resources.wood >= woodReserve + 30
  ) {
    const fullWorkshopCap = s.day >= 8 || s.resources.wood >= 200 || hasSpaciousProductionHall ? 5 : 3;
    if (tryBuildWorkshops(fullWorkshopCap)) {
      return true;
    }
  }

  // =========================================================================
  // LATE-STAGE SCALING — Grand Town Hall (7×5), 3rd Solar/Battery, 2nd Turret, Traps, Shelves & Lamps
  // =========================================================================
  if (
    hasSpaciousRoom &&
    s.day >= 9 &&
    residents.length >= 4 &&
    (s.resources.wood >= 220 || s.resources.stone >= 110) &&
    rooms.length < 7 &&
    goalDelegated(s, 'dorm') &&
    goalDelegated(s, 'table') &&
    !ledger.vetoedKeys.has('town_hall') &&
    !rooms.some((r) => r.area >= 14)
  ) {
    const shape = EXPANSION_SHAPES.town_hall;
    const plot = findSpaciousHallPlot(s, pol.radius, builder, shape.width, shape.height, 18, 'civic_square');
    if (plot) {
      const useStone = s.resources.stone >= 110;
      const cells = buildDistrictHallCells(plot, 'town_hall', useStone ? 'stone_wall' : 'wood_wall');
      if (
        placeMulti(
          'town_hall',
          cells,
          useStone ? 'Stone Town Hall' : 'Timber Town Hall',
          'Spend surplus materials to erect a grand 7×5 Town Hall for the growing settlement.'
        )
      ) {
        return true;
      }
    }
  }

  // 3rd Solar Panel & 3rd Battery under late-game surplus
  if (s.research.unlocked.electricity && (c.solar_panel ?? 0) >= 2 && (c.battery ?? 0) >= 2) {
    if ((c.solar_panel ?? 0) < 3 && s.resources.steel >= 160 && s.day >= 10 && goalDelegated(s, 'solar_panel')) {
      const site = findCivicBuildSite(s, 'solar_panel', pol.radius, builder);
      if (
        placeSingle(
          'solar_panel_3',
          'solar_panel',
          site,
          'Solar Array Expansion',
          'Expand daylight generation for late-game turrets, lamps, and town infrastructure.',
          readinessSteelShield
        )
      ) {
        return true;
      }
    }
    if ((c.battery ?? 0) < 3 && s.resources.steel >= 160 && s.day >= 10 && goalDelegated(s, 'battery')) {
      const site = findCivicBuildSite(s, 'battery', pol.radius, builder);
      if (
        placeSingle(
          'battery_3',
          'battery',
          site,
          'Reserve Battery Bank',
          'Expand overnight battery capacity for the growing town grid.',
          readinessSteelShield
        )
      ) {
        return true;
      }
    }
  }

  // 2nd Turret, 4th Sandbag, and Perimeter Spike Traps
  if (defenseThreatened && goalDelegated(s, 'sandbag')) {
    if (
      s.research.unlocked.precision_turrets &&
      (c.solar_panel ?? 0) >= 2 &&
      (c.battery ?? 0) >= 2 &&
      (c.turret ?? 0) < 2 &&
      power.demand + (STRUCTURES.turret.powerUse ?? 150) <= 420 * (c.solar_panel ?? 0)
    ) {
      const site = findPerimeterSite(s, 'turret', pol.radius, builder);
      if (
        placeSingle(
          'turret_2',
          'turret',
          site,
          'Auto-Turret',
          'Add a second automated perimeter turret with surplus solar and battery headroom.'
        )
      ) {
        return true;
      }
    }

    const targetSandbags = Math.min(4, Math.max(2, residents.length));
    if ((c.sandbag ?? 0) >= 2 && (c.sandbag ?? 0) < targetSandbags && s.resources.stone >= 6) {
      const site = findPerimeterSite(s, 'sandbag', pol.radius, builder);
      if (
        placeSingle(
          `sandbag_${(c.sandbag ?? 0) + 1}`,
          'sandbag',
          site,
          'Perimeter Sandbags',
          'Provide ballistic cover on multiple approaches for every defender.'
        )
      ) {
        return true;
      }
    }

    const trapCap = s.difficulty === 'chill' ? 2 : 3;
    if (
      s.day >= 6 &&
      hadCombat &&
      !unarmed &&
      !unarmored &&
      (c.spike_trap ?? 0) < trapCap
    ) {
      const site = findPerimeterSite(s, 'spike_trap', pol.radius, builder);
      if (
        placeSingle(
          `spike_trap_${(c.spike_trap ?? 0) + 1}`,
          'spike_trap',
          site,
          'Perimeter Spike Trap',
          'Soften incoming assaults along camp approaches without spending combat reserves.',
          readinessSteelShield
        )
      ) {
        return true;
      }
    }
  }

  // Storage Shelves (scales indoors with pop: Math.max(2, Math.ceil(pop / 2))), Standing Lamps & Horseshoe Pin
  const savingTimberForHall = hasSafeHallTimber && civilizationWoodDemand(s) > s.resources.wood;
  const civicWoodFloor = s.autopilot?.enabled ? woodReserve + 40 : Math.max(woodReserve + 55, 110);
  const targetShelves = targetIndoorShelfCount(residents.length);
  if (!savingTimberForHall && s.day >= 2 && goalDelegated(s, 'table') && (c.shelf ?? 0) < targetShelves) {
    const indoorShelfSite = findIndoorShelfSite(s, pol.radius, builder);
    const shelfSite =
      indoorShelfSite ?? (s.day >= 4 && s.resources.wood >= civicWoodFloor ? findCivicBuildSite(s, 'shelf', pol.radius, builder) : null);
    if (
      shelfSite &&
      (indoorShelfSite ? s.resources.wood >= woodReserve + 24 : s.resources.wood >= civicWoodFloor) &&
      placeSingle(
        `shelf_${(c.shelf ?? 0) + 1}`,
        'shelf',
        shelfSite,
        'Storage Shelf',
        indoorShelfSite
          ? 'Indoor wardrobe & armory scaling: add an indoor shelf rack for spare clothes, weapons, and manuals.'
          : 'Homestead organization: add tidy warehouse shelving and raise camp beauty.'
      )
    ) {
      return true;
    }
  }

  if (!savingTimberForHall && s.day >= 4 && goalDelegated(s, 'table') && s.resources.wood >= civicWoodFloor) {

    if (
      s.day >= 7 &&
      s.research.unlocked.electricity &&
      (c.solar_panel ?? 0) >= 1 &&
      (c.battery ?? 0) >= 1 &&
      (c.lamp ?? 0) < 2 &&
      power.demand + (STRUCTURES.lamp.powerUse ?? 40) <= 420 * (c.solar_panel ?? 0)
    ) {
      const site = findCivicBuildSite(s, 'lamp', pol.radius, builder);
      if (
        placeSingle(
          `lamp_${(c.lamp ?? 0) + 1}`,
          'lamp',
          site,
          'Standing Lamp',
          'Town lighting: illuminate work areas at night with surplus solar power.',
          readinessSteelShield + 20
        )
      ) {
        return true;
      }
    }

    if (s.day >= 5 && !(c.horseshoe_pin ?? 0) && !s.lanternLane) {
      const site = findCivicBuildSite(s, 'horseshoe_pin', pol.radius, builder);
      if (
        placeSingle(
          'horseshoe_pin',
          'horseshoe_pin',
          site,
          'Horseshoe Pin',
          'Town morale: add evening recreation to lift colonist joy and mood.'
        )
      ) {
        return true;
      }
    }
  }

  if (s.day >= DISTRICT_PLANNER_MIN_DAY) {
    if (planAutonomousCityDistricts(s).planned) {
      return true;
    }
  }

  return false;
}

// ============================================================================
// WAVE 40 TRACK 3 — Living Multi-District City Planning (Day 14+ Gated)
// Pure read-only 4-quarter city scorer + deterministic autonomous district
// planner with strict resource reserves, doorway/road path-clearance guards,
// atomic blueprint rollback, zero freebies, and zero nondeterministic RNG.
// ============================================================================

export const DISTRICT_PLANNER_MIN_DAY = 14;

export type DistrictQuarterId =
  | 'residential_estate'
  | 'industrial_forge'
  | 'biotech_research'
  | 'fortified_bastion';

export type DistrictQuarterName =
  | 'Residential Estate Quarter'
  | 'Industrial Forge Quarter'
  | 'Biotech & Research Quarter'
  | 'Fortified Bastion Perimeter';

export type DistrictQuarterTier = 'nascent' | 'developing' | 'established' | 'metropolitan';

export type DistrictCityTier =
  | 'frontier_outpost'
  | 'district_town'
  | 'regional_city'
  | 'citadel_metropolis';

export interface DistrictCostBreakdown {
  wood: number;
  stone: number;
  steel: number;
  component: number;
  silver: number;
}

export interface DistrictBuildAction {
  key: string;
  label: string;
  quarterId: DistrictQuarterId;
  kind: 'single' | 'multi';
  primaryStructure: StructureType;
  reason: string;
  estimatedCost: DistrictCostBreakdown;
}

export interface DistrictQuarterScore {
  id: DistrictQuarterId;
  name: DistrictQuarterName;
  score: number;
  tier: DistrictQuarterTier;
  structureCount: number;
  roomCount: number;
  anchor: Point | null;
  strengths: string[];
  deficits: string[];
  recommendedAction: DistrictBuildAction | null;
  priority: number;
}

export interface ColonyDistrictQuartersReport {
  day: number;
  unlocked: boolean;
  quarters: DistrictQuarterScore[];
  overallScore: number;
  cityTier: DistrictCityTier;
  weakestQuarter: DistrictQuarterId;
  strongestQuarter: DistrictQuarterId;
  recommendedQuarter: DistrictQuarterId | null;
  digest: string;
}

export interface AutonomousDistrictPlanResult {
  planned: boolean;
  reason: string;
  quarterId?: DistrictQuarterId;
  quarterName?: DistrictQuarterName;
  actionKey?: string;
  label?: string;
  projectId?: string;
  cells?: Cell[];
  paid?: DistrictCostBreakdown;
  report: ColonyDistrictQuartersReport;
}

const DISTRICT_QUARTER_NAMES: Record<DistrictQuarterId, DistrictQuarterName> = {
  residential_estate: 'Residential Estate Quarter',
  industrial_forge: 'Industrial Forge Quarter',
  biotech_research: 'Biotech & Research Quarter',
  fortified_bastion: 'Fortified Bastion Perimeter',
};

function clampQuarterScore(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

function classifyQuarterTier(score: number): DistrictQuarterTier {
  if (score >= 85) return 'metropolitan';
  if (score >= 60) return 'established';
  if (score >= 30) return 'developing';
  return 'nascent';
}

function classifyCityTier(overall: number): DistrictCityTier {
  if (overall >= 82) return 'citadel_metropolis';
  if (overall >= 60) return 'regional_city';
  if (overall >= 35) return 'district_town';
  return 'frontier_outpost';
}

function formatCityTierLabel(tier: DistrictCityTier): string {
  switch (tier) {
    case 'citadel_metropolis':
      return 'Citadel Metropolis';
    case 'regional_city':
      return 'Regional City';
    case 'district_town':
      return 'District Town';
    default:
      return 'Frontier Outpost';
  }
}

function computeCellsCost(orderCells: ReadonlyArray<Cell>): DistrictCostBreakdown {
  let wood = 0;
  let stone = 0;
  let steel = 0;
  let component = 0;
  let silver = 0;
  for (const cell of orderCells) {
    const cost = STRUCTURES[cell.structure]?.cost;
    if (!cost) continue;
    wood += cost.wood ?? 0;
    stone += cost.stone ?? 0;
    steel += cost.steel ?? 0;
    component += cost.component ?? 0;
    silver += cost.silver ?? 0;
  }
  return { wood, stone, steel, component, silver };
}

function singleStructureCost(structure: StructureType): DistrictCostBreakdown {
  const cost = STRUCTURES[structure]?.cost;
  return {
    wood: cost?.wood ?? 0,
    stone: cost?.stone ?? 0,
    steel: cost?.steel ?? 0,
    component: cost?.component ?? 0,
    silver: cost?.silver ?? 0,
  };
}

function centroidOfTiles(tiles: ReadonlyArray<Tile>): Point | null {
  if (!tiles.length) return null;
  let sx = 0;
  let sy = 0;
  for (const t of tiles) {
    sx += t.x;
    sy += t.y;
  }
  return {
    x: Math.round(sx / tiles.length),
    y: Math.round(sy / tiles.length),
  };
}

function collectTilesForTypes(
  structureTiles: Partial<Record<StructureType, Tile[]>>,
  types: ReadonlyArray<StructureType>
): Tile[] {
  const out: Tile[] = [];
  for (const st of types) {
    const list = structureTiles[st];
    if (list && list.length) {
      for (const t of list) out.push(t);
    }
  }
  return out;
}

function buildEstateWingCells(origin: Point, wallType: 'stone_wall' | 'wood_wall'): Cell[] {
  const floorType: 'stone_floor' | 'wood_floor' = wallType === 'stone_wall' ? 'stone_floor' : 'wood_floor';
  const out: Cell[] = [];
  const w = 5;
  const h = 5;
  const doorDx = 2;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const x = origin.x + dx;
      const y = origin.y + dy;
      if (edge) {
        out.push({ x, y, structure: dy === h - 1 && dx === doorDx ? 'door' : wallType });
      } else if (dy === 1 && (dx === 1 || dx === 3)) {
        out.push({ x, y, structure: 'bed' });
      } else if (dy === 2 && dx === 1) {
        out.push({ x, y, structure: 'table' });
      } else if (dy === 2 && dx === 3) {
        out.push({ x, y, structure: 'torch' });
      } else {
        out.push({ x, y, structure: floorType });
      }
    }
  }
  return out;
}

/**
 * Pure read-only scorer for the colony's 4 named urban quarters:
 * - Residential Estate Quarter
 * - Industrial Forge Quarter
 * - Biotech & Research Quarter
 * - Fortified Bastion Perimeter
 *
 * Strictly zero-mutation and deterministic (0 nondeterministic RNG).
 */
export function evaluateColonyDistrictQuarters(s: GameState): ColonyDistrictQuartersReport {
  const idx = getColonyIndex(s);
  const c = idx.structureCounts;
  const rooms = analyzeAllRooms(s);
  const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const pop = Math.max(1, residents.length);
  const existingLedger = civLedgers.get(s);
  const vetoed = existingLedger?.vetoedKeys;
  const isVetoed = (key: string) => Boolean(vetoed?.has(key));

  // -------------------------------------------------------------------------
  // 1. Residential Estate Quarter
  // -------------------------------------------------------------------------
  const residentialTypes: StructureType[] = [
    'bed',
    'table',
    'tavern_bar',
    'hearth_cafe',
    'game_hall',
    'horseshoe_pin',
    'lamp',
    'torch',
    'shelf',
  ];
  const residentialTiles = collectTilesForTypes(idx.structureTiles, residentialTypes);
  const residentialRooms = rooms.filter((r) =>
    r.dynamicFunction === 'private_bedroom' ||
    r.dynamicFunction === 'couple_bedroom' ||
    r.dynamicFunction === 'barracks' ||
    r.dynamicFunction === 'dining' ||
    r.dynamicFunction === 'tavern' ||
    r.dynamicFunction === 'hearth_cafe' ||
    r.dynamicFunction === 'entertainment_hall'
  );
  const privateAndCoupleRooms = rooms.filter(
    (r) => r.dynamicFunction === 'private_bedroom' || r.dynamicFunction === 'couple_bedroom'
  ).length;
  const estateHalls = rooms.filter((r) => r.area >= 12).length;
  const civicCompletedCount = existingLedger
    ? (['mayor_manor', 'council_hall', 'wedding_pavilion'] as const).filter((k) =>
        existingLedger.completedKeys.has(k)
      ).length
    : 0;
  const socialVenueCount =
    (c.tavern_bar ?? 0) + (c.hearth_cafe ?? 0) + (c.game_hall ?? 0) + (c.table ?? 0) + (c.horseshoe_pin ?? 0);
  const lightingAndStorage = (c.lamp ?? 0) + (c.torch ?? 0) + (c.shelf ?? 0);

  const bedCoveragePts = Math.min(30, Math.round((idx.shelteredBeds / pop) * 30));
  const privacyPts = Math.min(25, privateAndCoupleRooms * 9);
  const estatePts = Math.min(20, estateHalls * 7 + civicCompletedCount * 5);
  const socialPts = Math.min(15, socialVenueCount * 4);
  const comfortPts = Math.min(10, Math.floor(lightingAndStorage / 2) * 2);
  const residentialScore = clampQuarterScore(bedCoveragePts + privacyPts + estatePts + socialPts + comfortPts);

  const residentialStrengths: string[] = [];
  const residentialDeficits: string[] = [];
  if (idx.shelteredBeds >= residents.length && residents.length > 0) {
    residentialStrengths.push('Every resident has a sheltered bed');
  } else {
    residentialDeficits.push('Expand sheltered housing for all residents');
  }
  if (privateAndCoupleRooms >= 2) residentialStrengths.push(`${privateAndCoupleRooms} private estate quarters built`);
  else residentialDeficits.push('Add private estate quarters to reduce shared dorm crowding');
  if (socialVenueCount >= 3) residentialStrengths.push('Active dining and social venues');
  else residentialDeficits.push('Add dining tables or evening social venues');

  let residentialRec: DistrictBuildAction | null = null;
  const targetPrivateRooms = Math.max(2, Math.ceil(residents.length / 2));
  if (privateAndCoupleRooms < targetPrivateRooms && !isVetoed('district_residential_estate_wing')) {
    const wallType: 'stone_wall' | 'wood_wall' = s.research.unlocked.stonecutting ? 'stone_wall' : 'wood_wall';
    const previewCells = buildEstateWingCells({ x: 0, y: 0 }, wallType);
    residentialRec = {
      key: 'district_residential_estate_wing',
      label: wallType === 'stone_wall' ? 'Stone Estate Residence' : 'Timber Estate Residence',
      quarterId: 'residential_estate',
      kind: 'multi',
      primaryStructure: 'bed',
      reason: 'Construct a 5×5 private estate wing with two beds, dining table, and warm lighting.',
      estimatedCost: computeCellsCost(previewCells),
    };
  } else if (s.research.unlocked.electricity && (c.lamp ?? 0) < 3 && !isVetoed('district_residential_lamp')) {
    residentialRec = {
      key: 'district_residential_lamp',
      label: 'Estate Street Lamp',
      quarterId: 'residential_estate',
      kind: 'single',
      primaryStructure: 'lamp',
      reason: 'Illuminate the residential quarter at night with a powered Standing Lamp.',
      estimatedCost: singleStructureCost('lamp'),
    };
  } else if ((c.table ?? 0) < 2 && !isVetoed('district_residential_table')) {
    residentialRec = {
      key: 'district_residential_table',
      label: 'Estate Dining Table',
      quarterId: 'residential_estate',
      kind: 'single',
      primaryStructure: 'table',
      reason: 'Provide dedicated dining seating inside the residential quarter.',
      estimatedCost: singleStructureCost('table'),
    };
  } else if ((c.shelf ?? 0) < Math.max(3, Math.ceil(residents.length * 0.75)) && !isVetoed('district_residential_shelf')) {
    residentialRec = {
      key: 'district_residential_shelf',
      label: 'Estate Wardrobe Shelf',
      quarterId: 'residential_estate',
      kind: 'single',
      primaryStructure: 'shelf',
      reason: 'Add organized indoor wardrobe shelving for residential supplies.',
      estimatedCost: singleStructureCost('shelf'),
    };
  }

  const residentialQuarter: DistrictQuarterScore = {
    id: 'residential_estate',
    name: DISTRICT_QUARTER_NAMES.residential_estate,
    score: residentialScore,
    tier: classifyQuarterTier(residentialScore),
    structureCount: residentialTiles.length,
    roomCount: residentialRooms.length,
    anchor: centroidOfTiles(residentialTiles),
    strengths: residentialStrengths,
    deficits: residentialDeficits,
    recommendedAction: residentialRec,
    priority: residentialRec ? clampQuarterScore(100 - residentialScore + (idx.shelteredBeds < residents.length ? 15 : 0)) : 0,
  };

  // -------------------------------------------------------------------------
  // 2. Industrial Forge Quarter
  // -------------------------------------------------------------------------
  const industrialTypes: StructureType[] = [
    'forge',
    'mill',
    'loom',
    'sewing_table',
    'stonecutter',
    'machining_table',
    'tool_cabinet',
    'biofuel_refinery',
    'fabrication_bench',
    'electric_smelter',
    'deep_drill',
    'solar_panel',
    'battery',
    'geothermal_generator',
    'wind_turbine',
    'wood_generator',
    'chemfuel_generator',
    'power_switch',
  ];
  const industrialTiles = collectTilesForTypes(idx.structureTiles, industrialTypes);
  const industrialRooms = rooms.filter(
    (r) =>
      r.dynamicFunction === 'workshop' ||
      r.dynamicFunction === 'production_hall' ||
      r.dynamicFunction === 'storage' ||
      r.dynamicFunction === 'cellar_storage' ||
      r.dynamicFunction === 'cold_storage'
  );
  const coreWorkshopCount =
    (c.forge ?? 0) + (c.mill ?? 0) + (c.loom ?? 0) + (c.sewing_table ?? 0) + (c.stonecutter ?? 0) + (c.machining_table ?? 0);
  const heavyMachineCount =
    (c.biofuel_refinery ?? 0) + (c.fabrication_bench ?? 0) + (c.electric_smelter ?? 0) + (c.deep_drill ?? 0);
  const powerInfraCount =
    (c.solar_panel ?? 0) +
    (c.battery ?? 0) +
    (c.geothermal_generator ?? 0) +
    (c.wind_turbine ?? 0) +
    (c.wood_generator ?? 0) +
    (c.chemfuel_generator ?? 0);

  const craftPts = Math.min(30, coreWorkshopCount * 6);
  const toolCabinetPts = (c.tool_cabinet ?? 0) > 0 ? 15 : 0;
  const workshopRoomPts = Math.min(15, industrialRooms.length * 8);
  const heavyPts = Math.min(25, heavyMachineCount * 7);
  const powerPts = Math.min(15, powerInfraCount * 3);
  const industrialScore = clampQuarterScore(craftPts + toolCabinetPts + workshopRoomPts + heavyPts + powerPts);

  const industrialStrengths: string[] = [];
  const industrialDeficits: string[] = [];
  if (coreWorkshopCount >= 3) industrialStrengths.push(`${coreWorkshopCount} core craft benches operational`);
  else industrialDeficits.push('Expand core craft workshops and forge capacity');
  if ((c.tool_cabinet ?? 0) > 0) industrialStrengths.push('Tool Cabinet boosts workshop output');
  else industrialDeficits.push('Install a Tool Cabinet to accelerate workshop labor');
  if (heavyMachineCount >= 2) industrialStrengths.push('Advanced powered industry online');
  else industrialDeficits.push('Add powered heavy industry such as an Electric Smelter or Deep Drill');

  let industrialRec: DistrictBuildAction | null = null;
  if (!(c.tool_cabinet ?? 0) && coreWorkshopCount >= 1 && !isVetoed('district_industrial_tool_cabinet')) {
    industrialRec = {
      key: 'district_industrial_tool_cabinet',
      label: 'Workshop Tool Cabinet',
      quarterId: 'industrial_forge',
      kind: 'single',
      primaryStructure: 'tool_cabinet',
      reason: 'Install a Tool Cabinet near the forge benches to speed up crafting across the Industrial Quarter.',
      estimatedCost: singleStructureCost('tool_cabinet'),
    };
  } else if (s.research.unlocked.electricity && !(c.electric_smelter ?? 0) && !isVetoed('district_industrial_smelter')) {
    industrialRec = {
      key: 'district_industrial_smelter',
      label: 'Electric Smelter',
      quarterId: 'industrial_forge',
      kind: 'single',
      primaryStructure: 'electric_smelter',
      reason: 'Deploy an Electric Smelter in the Industrial Quarter to refine scrap and slag into Steel.',
      estimatedCost: singleStructureCost('electric_smelter'),
    };
  } else if (
    s.research.unlocked.electricity &&
    s.research.unlocked.stonecutting &&
    !(c.deep_drill ?? 0) &&
    !isVetoed('district_industrial_deep_drill')
  ) {
    industrialRec = {
      key: 'district_industrial_deep_drill',
      label: 'Deep Ore Drill',
      quarterId: 'industrial_forge',
      kind: 'single',
      primaryStructure: 'deep_drill',
      reason: 'Install a Deep Drill to sustain underground Steel and Stone extraction.',
      estimatedCost: singleStructureCost('deep_drill'),
    };
  } else if (!(c.forge ?? 0) && !isVetoed('district_industrial_forge')) {
    industrialRec = {
      key: 'district_industrial_forge',
      label: 'Charcoal Forge',
      quarterId: 'industrial_forge',
      kind: 'single',
      primaryStructure: 'forge',
      reason: 'Establish a Charcoal Forge to anchor metalwork in the Industrial Quarter.',
      estimatedCost: singleStructureCost('forge'),
    };
  } else if (s.research.unlocked.electricity && (c.battery ?? 0) < 4 && !isVetoed('district_industrial_battery')) {
    industrialRec = {
      key: 'district_industrial_battery',
      label: 'Industrial Battery Bank',
      quarterId: 'industrial_forge',
      kind: 'single',
      primaryStructure: 'battery',
      reason: 'Expand overnight reserve storage for heavy Industrial Quarter machinery.',
      estimatedCost: singleStructureCost('battery'),
    };
  } else if (s.research.unlocked.electricity && (c.solar_panel ?? 0) < 4 && !isVetoed('district_industrial_solar')) {
    industrialRec = {
      key: 'district_industrial_solar',
      label: 'Industrial Solar Array',
      quarterId: 'industrial_forge',
      kind: 'single',
      primaryStructure: 'solar_panel',
      reason: 'Increase daylight power generation for late-game industrial districts.',
      estimatedCost: singleStructureCost('solar_panel'),
    };
  }

  const industrialQuarter: DistrictQuarterScore = {
    id: 'industrial_forge',
    name: DISTRICT_QUARTER_NAMES.industrial_forge,
    score: industrialScore,
    tier: classifyQuarterTier(industrialScore),
    structureCount: industrialTiles.length,
    roomCount: industrialRooms.length,
    anchor: centroidOfTiles(industrialTiles),
    strengths: industrialStrengths,
    deficits: industrialDeficits,
    recommendedAction: industrialRec,
    priority: industrialRec ? clampQuarterScore(100 - industrialScore) : 0,
  };

  // -------------------------------------------------------------------------
  // 3. Biotech & Research Quarter
  // -------------------------------------------------------------------------
  const biotechTypes: StructureType[] = [
    'research_bench',
    'multi_analyzer',
    'med_bed',
    'drug_lab',
    'herb_bench',
    'hydroponics_basin',
    'sun_lamp',
    'cooler',
  ];
  const biotechTiles = collectTilesForTypes(idx.structureTiles, biotechTypes);
  const biotechRooms = rooms.filter(
    (r) => r.dynamicFunction === 'clinic' || r.dynamicFunction === 'lab'
  );
  const researchPts = Math.min(25, (c.research_bench ?? 0) * 15) + Math.min(15, (c.multi_analyzer ?? 0) * 15);
  const medPts =
    Math.min(24, (c.med_bed ?? 0) * 12) +
    Math.min(12, (c.drug_lab ?? 0) * 12) +
    Math.min(6, (c.herb_bench ?? 0) * 6);
  const hydroPts = Math.min(12, (c.hydroponics_basin ?? 0) * 6) + Math.min(6, (c.sun_lamp ?? 0) * 6);
  const biotechScore = clampQuarterScore(researchPts + medPts + hydroPts);

  const biotechStrengths: string[] = [];
  const biotechDeficits: string[] = [];
  if ((c.research_bench ?? 0) > 0 && (c.multi_analyzer ?? 0) > 0) {
    biotechStrengths.push('Research Desk linked with Multi-Analyzer');
  } else {
    biotechDeficits.push('Link a Multi-Analyzer with the Research Desk for deep tech discovery');
  }
  if ((c.med_bed ?? 0) >= 2 && (c.drug_lab ?? 0) > 0) {
    biotechStrengths.push('Full clinical bay and pharmaceutical lab active');
  } else {
    biotechDeficits.push('Expand Med Beds and pharmaceutical Drug Lab capacity');
  }
  if ((c.hydroponics_basin ?? 0) >= 2) {
    biotechStrengths.push('Indoor hydroponics biotech cultivation online');
  } else {
    biotechDeficits.push('Add Hydroponics Basins for year-round indoor biotech harvests');
  }

  let biotechRec: DistrictBuildAction | null = null;
  if (
    s.research.unlocked.electricity &&
    (c.research_bench ?? 0) > 0 &&
    !(c.multi_analyzer ?? 0) &&
    !isVetoed('district_biotech_multi_analyzer')
  ) {
    biotechRec = {
      key: 'district_biotech_multi_analyzer',
      label: 'Multi-Analyzer Array',
      quarterId: 'biotech_research',
      kind: 'single',
      primaryStructure: 'multi_analyzer',
      reason: 'Link a Multi-Analyzer to the Research Desk to accelerate advanced Biotech studies.',
      estimatedCost: singleStructureCost('multi_analyzer'),
    };
  } else if (s.research.unlocked.medicine_craft && (c.med_bed ?? 0) < 2 && !isVetoed('district_biotech_med_bed')) {
    biotechRec = {
      key: 'district_biotech_med_bed',
      label: 'Clinical Med Bed',
      quarterId: 'biotech_research',
      kind: 'single',
      primaryStructure: 'med_bed',
      reason: 'Expand the Biotech & Research clinic ward to a second dedicated Med Bed.',
      estimatedCost: singleStructureCost('med_bed'),
    };
  } else if (s.research.unlocked.medicine_craft && !(c.drug_lab ?? 0) && !isVetoed('district_biotech_drug_lab')) {
    biotechRec = {
      key: 'district_biotech_drug_lab',
      label: 'Biotech Drug Lab',
      quarterId: 'biotech_research',
      kind: 'single',
      primaryStructure: 'drug_lab',
      reason: 'Construct a Drug Lab to synthesize advanced medicine and biotech compounds.',
      estimatedCost: singleStructureCost('drug_lab'),
    };
  } else if (
    s.research.unlocked.electricity &&
    (c.hydroponics_basin ?? 0) < 2 &&
    !isVetoed('district_biotech_hydroponics')
  ) {
    biotechRec = {
      key: 'district_biotech_hydroponics',
      label: 'Hydroponics Basin',
      quarterId: 'biotech_research',
      kind: 'single',
      primaryStructure: 'hydroponics_basin',
      reason: 'Install an indoor Hydroponics Basin for climate-proof biotech food and herb cultivation.',
      estimatedCost: singleStructureCost('hydroponics_basin'),
    };
  } else if (
    s.research.unlocked.electricity &&
    (c.hydroponics_basin ?? 0) >= 1 &&
    !(c.sun_lamp ?? 0) &&
    !isVetoed('district_biotech_sun_lamp')
  ) {
    biotechRec = {
      key: 'district_biotech_sun_lamp',
      label: 'Biotech Sun Lamp',
      quarterId: 'biotech_research',
      kind: 'single',
      primaryStructure: 'sun_lamp',
      reason: 'Provide full-spectrum indoor lighting for Hydroponics Basins.',
      estimatedCost: singleStructureCost('sun_lamp'),
    };
  } else if ((c.research_bench ?? 0) < 2 && !isVetoed('district_biotech_research_bench')) {
    biotechRec = {
      key: 'district_biotech_research_bench',
      label: 'Secondary Research Desk',
      quarterId: 'biotech_research',
      kind: 'single',
      primaryStructure: 'research_bench',
      reason: 'Add a second Research Desk so multiple scholars can advance deep technologies in parallel.',
      estimatedCost: singleStructureCost('research_bench'),
    };
  }

  const biotechQuarter: DistrictQuarterScore = {
    id: 'biotech_research',
    name: DISTRICT_QUARTER_NAMES.biotech_research,
    score: biotechScore,
    tier: classifyQuarterTier(biotechScore),
    structureCount: biotechTiles.length,
    roomCount: biotechRooms.length,
    anchor: centroidOfTiles(biotechTiles),
    strengths: biotechStrengths,
    deficits: biotechDeficits,
    recommendedAction: biotechRec,
    priority: biotechRec ? clampQuarterScore(100 - biotechScore) : 0,
  };

  // -------------------------------------------------------------------------
  // 4. Fortified Bastion Perimeter
  // -------------------------------------------------------------------------
  const bastionTypes: StructureType[] = [
    'stone_wall',
    'turret',
    'mortar',
    'sandbag',
    'spike_trap',
    'prison_bed',
  ];
  const bastionTiles = collectTilesForTypes(idx.structureTiles, bastionTypes);
  const stoneWallCount = c.stone_wall ?? 0;
  const steelCitadelWalls = existingLedger?.steelReinforcedWalls.size ?? 0;
  const turretCount = c.turret ?? 0;
  const mortarCount = c.mortar ?? 0;
  const sandbagCount = c.sandbag ?? 0;
  const trapCount = c.spike_trap ?? 0;

  const wallPts = Math.min(35, Math.floor(stoneWallCount / 3) * 2 + steelCitadelWalls * 4);
  const turretPts = Math.min(25, turretCount * 9);
  const mortarPts = Math.min(15, mortarCount * 15);
  const coverTrapPts = Math.min(25, sandbagCount * 4 + trapCount * 4);
  const bastionScore = clampQuarterScore(wallPts + turretPts + mortarPts + coverTrapPts);

  const bastionStrengths: string[] = [];
  const bastionDeficits: string[] = [];
  if (stoneWallCount >= 24) bastionStrengths.push(`${stoneWallCount} fireproof stone walls anchor the perimeter`);
  else bastionDeficits.push('Reinforce perimeter structures with fireproof Stone Walls');
  if (turretCount >= 2) bastionStrengths.push(`${turretCount} Auto-Turrets guard key approaches`);
  else bastionDeficits.push('Add perimeter Auto-Turrets for overlapping fire cover');
  if (mortarCount >= 1) bastionStrengths.push('Counter-battery Mortar Artillery ready');
  else bastionDeficits.push('Install Mortar Artillery for siege counter-battery defense');

  let bastionRec: DistrictBuildAction | null = null;
  if (
    s.research.unlocked.precision_turrets &&
    turretCount < 3 &&
    !isVetoed('district_bastion_turret')
  ) {
    bastionRec = {
      key: 'district_bastion_turret',
      label: 'Bastion Auto-Turret',
      quarterId: 'fortified_bastion',
      kind: 'single',
      primaryStructure: 'turret',
      reason: 'Strengthen perimeter overlapping fire with an automated Bastion Auto-Turret.',
      estimatedCost: singleStructureCost('turret'),
    };
  } else if (s.research.unlocked.precision_turrets && mortarCount < 1 && !isVetoed('district_bastion_mortar')) {
    bastionRec = {
      key: 'district_bastion_mortar',
      label: 'Bastion Mortar Battery',
      quarterId: 'fortified_bastion',
      kind: 'single',
      primaryStructure: 'mortar',
      reason: 'Deploy a Mortar Artillery battery to counter enemy sieges and sapper staging camps.',
      estimatedCost: singleStructureCost('mortar'),
    };
  } else if (sandbagCount < 6 && !isVetoed('district_bastion_sandbag')) {
    bastionRec = {
      key: 'district_bastion_sandbag',
      label: 'Bastion Sandbag Emplacement',
      quarterId: 'fortified_bastion',
      kind: 'single',
      primaryStructure: 'sandbag',
      reason: 'Extend ballistic sandbag cover along the Fortified Bastion Perimeter.',
      estimatedCost: singleStructureCost('sandbag'),
    };
  } else if (trapCount < 4 && !isVetoed('district_bastion_spike_trap')) {
    bastionRec = {
      key: 'district_bastion_spike_trap',
      label: 'Bastion Spike Trap',
      quarterId: 'fortified_bastion',
      kind: 'single',
      primaryStructure: 'spike_trap',
      reason: 'Lay perimeter Spike Traps along outer approaches to blunt sapper and breacher rushes.',
      estimatedCost: singleStructureCost('spike_trap'),
    };
  }

  const bastionQuarter: DistrictQuarterScore = {
    id: 'fortified_bastion',
    name: DISTRICT_QUARTER_NAMES.fortified_bastion,
    score: bastionScore,
    tier: classifyQuarterTier(bastionScore),
    structureCount: bastionTiles.length,
    roomCount: rooms.filter((r) => r.dynamicFunction !== 'outdoors').length,
    anchor: centroidOfTiles(bastionTiles),
    strengths: bastionStrengths,
    deficits: bastionDeficits,
    recommendedAction: bastionRec,
    priority: bastionRec ? clampQuarterScore(100 - bastionScore + ((s.stats.raidersDefeated ?? 0) > 0 ? 5 : 0)) : 0,
  };

  const quarters: DistrictQuarterScore[] = [
    residentialQuarter,
    industrialQuarter,
    biotechQuarter,
    bastionQuarter,
  ];
  const overallScore = clampQuarterScore(
    (residentialScore + industrialScore + biotechScore + bastionScore) / 4
  );
  const cityTier = classifyCityTier(overallScore);

  let weakest = quarters[0];
  let strongest = quarters[0];
  for (const q of quarters) {
    if (q.score < weakest.score) weakest = q;
    if (q.score > strongest.score) strongest = q;
  }

  const actionable = quarters
    .filter((q) => q.recommendedAction !== null)
    .sort((a, b) => b.priority - a.priority || a.score - b.score);
  const recommendedQuarter = actionable[0]?.id ?? null;

  const digest = `City Districts (${overallScore}/100 · ${formatCityTierLabel(cityTier)}): Residential ${residentialScore}, Industrial ${industrialScore}, Biotech ${biotechScore}, Bastion ${bastionScore}.`;

  return {
    day: s.day,
    unlocked: s.day >= DISTRICT_PLANNER_MIN_DAY,
    quarters,
    overallScore,
    cityTier,
    weakestQuarter: weakest.id,
    strongestQuarter: strongest.id,
    recommendedQuarter,
    digest,
  };
}

function hasDistrictPathClearance(
  s: GameState,
  orderCells: ReadonlyArray<Cell>,
  radius: number,
  builder: GameState['pawns'][number],
  isMultiRoom: boolean
): boolean {
  if (!orderCells.length) return false;
  const orderKeySet = new Set(orderCells.map((c) => `${c.x},${c.y}`));

  for (const cell of orderCells) {
    if (cell.x < 2 || cell.y < 2 || cell.x >= s.width - 2 || cell.y >= s.height - 2) return false;
    const tile = s.tiles[cell.y]?.[cell.x];
    if (!tile) return false;
    if (
      tile.terrain === 'water' ||
      tile.natural !== 'none' ||
      tile.structure ||
      tile.blueprint ||
      tile.zone !== 'none' ||
      tile.cropPlan ||
      tile.designation !== 'none' ||
      (tile.fire ?? 0) > 0 ||
      isBlueprintTileAvoided(s, cell.x, cell.y) ||
      !withinArea(s, tile, radius)
    ) {
      return false;
    }

    const def = STRUCTURES[cell.structure];
    if (!def) return false;
    if (def.requiresTech && !s.research.unlocked[def.requiresTech]) return false;

    const isWalkable = Boolean(def.walkable);
    const enclosed = isTileEnclosed(s, cell.x, cell.y);

    // Protect exterior paved roads & walkways from being blocked by non-walkable district structures
    if (!isWalkable && !enclosed && paved(tile)) {
      return false;
    }

    // Protect rich soil from exterior non-farm district footprints
    if (!enclosed && tile.terrain === 'rich_soil') {
      return false;
    }

    // Never place a non-walkable structure cardinally adjacent to an existing doorway (prevents sealing rooms!)
    if (!isWalkable) {
      for (const [dx, dy] of offsets) {
        const adj = s.tiles[cell.y + dy]?.[cell.x + dx];
        if (adj?.structure?.type === 'door' && !orderKeySet.has(`${adj.x},${adj.y}`)) {
          return false;
        }
      }
      // Never drop a solid structure directly on top of a standing colonist
      if (
        s.pawns.some(
          (p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === cell.x && Math.floor(p.y) === cell.y
        )
      ) {
        return false;
      }
    }
  }

  // For single-tile placements, ensure at least one walkable path-reachable cardinal neighbor from camp center remains clear!
  if (!isMultiRoom && orderCells.length === 1) {
    const c0 = orderCells[0];
    if (!hasReachableWalkableCardinalNeighbor(s, c0.x, c0.y, undefined, { rejectSolidBlueprintNeighbors: true })) {
      return false;
    }
  }

  // Verify the builder can reach the anchor cell
  const anchorCell = orderCells.find((c) => c.structure === 'door') ?? orderCells[0];
  if (!canColonyReach(s, builder.x, builder.y, anchorCell.x, anchorCell.y, true)) {
    return false;
  }
  if (!hasReachableWalkableCardinalNeighbor(s, anchorCell.x, anchorCell.y, undefined, { rejectSolidBlueprintNeighbors: true })) {
    return false;
  }

  return true;
}

function findQuarterAnchoredSite(
  s: GameState,
  action: DistrictBuildAction,
  quarterAnchor: Point | null,
  radius: number,
  builder: GameState['pawns'][number]
): Cell[] | null {
  if (action.kind === 'multi' && action.key === 'district_residential_estate_wing') {
    const wallType: 'stone_wall' | 'wood_wall' = s.research.unlocked.stonecutting ? 'stone_wall' : 'wood_wall';
    const plot = findSpaciousHallPlot(s, radius, builder, 5, 5, 22, 'residential_row');
    if (!plot) return null;
    const wingCells = buildEstateWingCells(plot, wallType);
    return hasDistrictPathClearance(s, wingCells, radius, builder, true) ? wingCells : null;
  }

  const st = action.primaryStructure;
  const candidatePoints: Point[] = [];

  if (action.quarterId === 'fortified_bastion') {
    if (st === 'stone_wall' || st === 'sandbag' || st === 'spike_trap' || st === 'turret' || st === 'mortar') {
      const perim = findPerimeterSite(s, st, radius, builder);
      if (perim) candidatePoints.push(perim);
    }
  } else if (action.quarterId === 'biotech_research') {
    if (st === 'multi_analyzer') {
      const linked = findMultiAnalyzerLinkSite(s, radius, builder);
      if (linked) candidatePoints.push(linked);
    } else if (st === 'sun_lamp') {
      const linkedLamp = findCrossBiomeThermalOrHydroSite(s, 'sun_lamp', radius, builder, analyzeAllRooms(s));
      if (linkedLamp) candidatePoints.push(linkedLamp);
    }
    const indoor = findIndoorDistrictSite(s, st, ['clinic', 'lab', 'workshop'], radius, builder);
    if (indoor) candidatePoints.push(indoor);
  } else if (action.quarterId === 'industrial_forge') {
    if (st === 'tool_cabinet') {
      const linked = findToolCabinetLinkSite(s, radius, builder);
      if (linked) candidatePoints.push(linked);
    }
    const indoor = findIndoorDistrictSite(s, st, ['workshop', 'production_hall', 'storage'], radius, builder);
    if (indoor) candidatePoints.push(indoor);
  } else if (action.quarterId === 'residential_estate') {
    const indoor = findIndoorDistrictSite(s, st, ['dining', 'tavern', 'private_bedroom', 'barracks'], radius, builder);
    if (indoor) candidatePoints.push(indoor);
  }

  // Fallback: deterministic ring search anchored near quarter centroid (or camp anchor)
  const fallbackCivic = findCivicBuildSite(s, st, radius, builder);
  if (fallbackCivic) candidatePoints.push(fallbackCivic);

  if (quarterAnchor) {
    const ringCandidates: Array<{ pt: Point; dist: number }> = [];
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        if (dx === 0 && dy === 0) continue;
        const x = quarterAnchor.x + dx;
        const y = quarterAnchor.y + dy;
        const tile = s.tiles[y]?.[x];
        if (!tile || tile.structure || tile.blueprint || tile.natural !== 'none' || tile.terrain === 'water') {
          continue;
        }
        ringCandidates.push({ pt: { x, y }, dist: Math.abs(dx) + Math.abs(dy) });
      }
    }
    ringCandidates.sort((a, b) => a.dist - b.dist || a.pt.y - b.pt.y || a.pt.x - b.pt.x);
    for (const rc of ringCandidates.slice(0, 12)) {
      candidatePoints.push(rc.pt);
    }
  }

  for (const pt of candidatePoints) {
    const singleCell: Cell[] = [{ x: pt.x, y: pt.y, structure: st }];
    if (hasDistrictPathClearance(s, singleCell, radius, builder, false)) {
      return singleCell;
    }
  }

  return null;
}

/**
 * Autonomous Living Multi-District City Planner (strictly Day 14+ gated).
 * Evaluates all 4 colony quarters, selects the highest-priority feasible
 * district expansion, enforces strict resource reserves & doorway/road
 * path-clearance guards, and places real-cost blueprints via `applyToolAtTile`
 * with atomic rollback on any failure (zero freebies, zero `nondeterministic RNG`).
 */
export function planAutonomousCityDistricts(s: GameState): AutonomousDistrictPlanResult {
  const report = evaluateColonyDistrictQuarters(s);

  if (s.day < DISTRICT_PLANNER_MIN_DAY) {
    return {
      planned: false,
      reason: `Multi-district city planning unlocks on Day ${DISTRICT_PLANNER_MIN_DAY} (currently Day ${s.day}).`,
      report,
    };
  }

  if (!s.autonomy || !handsFreeActive(s) || s.gameOver || s.victory) {
    return { planned: false, reason: 'Autopilot hands-free governance is not active.', report };
  }

  if (!goalDelegated(s, 'dorm') || !goalDelegated(s, 'table')) {
    return { planned: false, reason: 'Housing and civic delegation are required for district planning.', report };
  }

  const idx = getColonyIndex(s);
  const hostilesPresent =
    !!s.defense ||
    !!s.pendingRaidNegotiation ||
    !!idx.fireTiles.length ||
    s.pawns.some(
      (p) => !p.dead && !p.downed && !p.fleeing && isAtCamp(p) && (p.faction === 'raider' || p.faction === 'animal')
    );

  if (hostilesPresent || unsafeForCivilization(s)) {
    return { planned: false, reason: 'Paused during active threats, fires, or unsafe weather.', report };
  }

  const ledger = getCivLedger(s);
  if (ledger.active || idx.blueprints.length > 0) {
    return { planned: false, reason: 'Existing construction blueprints are already in progress.', report };
  }

  const residents = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  if (s.resources.meal < Math.max(8, residents.length * 2)) {
    return { planned: false, reason: 'Holding district expansion until meal reserves are stocked.', report };
  }

  const builder = residents.find(
    (p) =>
      availableForAssignment(s, p) &&
      !p.drafted &&
      p.hp >= 35 &&
      p.bleeding <= 0.05 &&
      p.mentalBreakUntil <= s.gameTime &&
      p.roles.builder &&
      p.priorities?.builder !== 0
  );
  if (!builder) {
    return { planned: false, reason: 'No healthy, available builder is free for district work.', report };
  }

  const pol = s.autonomy.policy;
  const weaponQueueSteelShield = (s.weaponOrders?.items ?? []).reduce(
    (sum, item) => sum + (WEAPONS[item.weapon]?.craftCost?.steel ?? 30),
    0
  );
  const woodReserve = Math.max(pol.reserve, 50);
  const stoneReserve = 30;
  const steelReserve = 40 + weaponQueueSteelShield;
  const componentReserve = 2;
  const silverReserve = 40;
  const power = getColonyPower(s);

  const prioritizedQuarters = report.quarters
    .filter((q) => q.recommendedAction !== null)
    .sort((a, b) => b.priority - a.priority || a.score - b.score);

  if (!prioritizedQuarters.length) {
    return { planned: false, reason: 'All four colony districts are fully established.', report };
  }

  let lastSkipReason = 'Insufficient resource reserves or clear district plots.';

  for (const quarter of prioritizedQuarters) {
    const action = quarter.recommendedAction;
    if (!action) continue;
    if (ledger.vetoedKeys.has(action.key) || ledger.completedKeys.has(action.key)) continue;
    if (quarter.id === 'fortified_bastion' && !goalDelegated(s, 'sandbag')) {
      lastSkipReason = 'Fortification delegation is paused.';
      continue;
    }

    const orderCells = findQuarterAnchoredSite(s, action, quarter.anchor, pol.radius, builder);
    if (!orderCells || !orderCells.length) {
      lastSkipReason = `No path-cleared plot available for ${action.label}.`;
      continue;
    }

    const cost = computeCellsCost(orderCells);
    const powerDraw = orderCells.reduce((sum, cell) => sum + (STRUCTURES[cell.structure]?.powerUse ?? 0), 0);
    if (powerDraw > 0 && power.generated - power.demand < powerDraw) {
      lastSkipReason = `Insufficient power headroom for ${action.label} (needs ${powerDraw}W).`;
      continue;
    }

    const canAffordWithReserves =
      (cost.wood === 0 || s.resources.wood >= cost.wood + woodReserve) &&
      (cost.stone === 0 || s.resources.stone >= cost.stone + stoneReserve) &&
      (cost.steel === 0 || s.resources.steel >= cost.steel + steelReserve) &&
      (cost.component === 0 || (s.resources.component ?? 0) >= cost.component + componentReserve) &&
      (cost.silver === 0 || (s.resources.silver ?? 0) >= cost.silver + silverReserve);

    if (!canAffordWithReserves) {
      lastSkipReason = `Protecting colony resource reserves before building ${action.label}.`;
      continue;
    }

    // Atomic real-cost placement via applyToolAtTile
    const projectId = `civ-district-${quarter.id}-${++ledger.serial}`;
    const placed: Cell[] = [];
    let allPlaced = true;
    for (const cell of orderCells) {
      if (!applyToolAtTile(s, cell.x, cell.y, { category: 'build', structure: cell.structure }, true)) {
        allPlaced = false;
        break;
      }
      const bp = s.tiles[cell.y]?.[cell.x]?.blueprint;
      if (bp) bp.projectId = projectId;
      placed.push(cell);
    }

    if (!allPlaced || placed.length !== orderCells.length) {
      for (const prev of placed) {
        applyToolAtTile(s, prev.x, prev.y, { category: 'orders', action: 'cancel' }, true);
      }
      lastSkipReason = `Atomic placement guard rolled back ${action.label}.`;
      continue;
    }

    const decision = emitLiving(s, {
      kind: 'decision',
      actor: builder.id,
      plan: projectId,
      action: 'build',
      choice: action.label,
      text: `${quarter.name}: planned ${action.label} (${placed.length} tile${placed.length > 1 ? 's' : ''}).`,
      why: action.reason,
      x: placed[0].x,
      y: placed[0].y,
    });

    ledger.active = {
      id: projectId,
      key: action.key,
      label: action.label,
      orders: placed,
      decision,
      createdAt: s.gameTime,
    };

    return {
      planned: true,
      reason: action.reason,
      quarterId: quarter.id,
      quarterName: quarter.name,
      actionKey: action.key,
      label: action.label,
      projectId,
      cells: placed,
      paid: cost,
      report,
    };
  }

  return {
    planned: false,
    reason: lastSkipReason,
    report,
  };
}



