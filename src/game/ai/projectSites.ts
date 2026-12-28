import { fieldMandate } from './fieldExpansion';
import { reportedSide } from './readiness';
import { handsFreeActive } from './living';
import { campAnchor, getColonyIndex, isTileEnclosed } from '../colonyIndex';
import { ROOM_PREFABS, STRUCTURES, TREE_WOOD } from '../constants';
import { computeReachableTiles, isTileWalkable } from '../pathfinding';
import type { GameState, StructureType, Tile } from '../types';
import type { Point, Goal as PlanGoal } from './planTypes';

type Goal = Exclude<PlanGoal, 'wood'> | 'cooler' | 'cabin' | 'bed';

const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
const cabin = ROOM_PREFABS.find(p => p.id === 'cabin_4x4')!;
const bed = { width: 1, height: 1, cells: [{ dx: 0, dy: 0, structure: 'bed' as const }] };
export const housingShape = (housing?: 'cabin' | 'bed') =>
  housing === 'bed' ? bed : housing === 'cabin' ? cabin : dorm;
const desk = { width: 1, height: 1, cells: [{ dx: 0, dy: 0, structure: 'research_bench' as const }] };
const shapes = { dorm, cabin, bed, desk, cooler:desk, stove:desk, heater:bed, table:desk, campfire:bed,
  farm: { width:2, height:2, cells:[] }, solar_panel:desk, battery:desk, sandbag:bed };
type PointOffset = {dx:number;dy:number};
const doors: Partial<Record<Goal, PointOffset>> = {
  dorm: dorm.cells.find(c => c.structure === 'door')!,
  cabin: cabin.cells.find(c => c.structure === 'door')!, bed: undefined, desk: undefined, cooler:undefined, heater:undefined,
};
const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

// The original hearth remains the anchor as beds are added. The colony centroid
// moves with every new building and would change a mandate during construction.
function camp(s: GameState): Point {
  const index = getColonyIndex(s);
  return campAnchor(s, index.structureTiles.campfire, index.stockpileTiles);
}

export function withinArea(s: GameState, p: Point, radius: number): boolean {
  return radius >= 0 && !!s.tiles[p.y]?.[p.x] && dist2(p, camp(s)) <= radius ** 2;
}

// Cardinal routes are conservative. No diagonal corner cutting, river crossing
// or leaving the player's work radius to approach from the far side of a wall.
// Values are steps + 1. Zero means unreachable.
function routes(open: Uint8Array, width: number, start: number) {
  const steps = new Uint16Array(open.length);
  const queue = new Int32Array(open.length);
  let count = 0;
  if (open[start]) {
    steps[start] = 1;
    queue[count++] = start;
  }
  const visit = (to: number, d: number) => {
    if (open[to] && !steps[to]) {
      steps[to] = d;
      queue[count++] = to;
    }
  };
  for (let i = 0; i < count; i++) {
    const from = queue[i],
      d = steps[from] + 1;
    if (from % width > 0) visit(from - 1, d);
    if (from % width < width - 1) visit(from + 1, d);
    visit(from - width, d);
    visit(from + width, d);
  }
  return { steps, count };
}

function survey(s: GameState, radius: number) {
  const home = camp(s);
  const w = s.width;
  const start = home.y * w + home.x;
  const open = new Uint8Array(w * s.height);
  const reserved = new Set<number>([start]);
  const reserve = (p: Point) => reserved.add(Math.floor(p.y) * w + Math.floor(p.x));
  const hazards: (Point & { radius: number })[] = [];
  for (const row of s.tiles)
    for (const t of row) {
      if ((t.fire ?? 0) > 0) hazards.push({ x: t.x, y: t.y, radius: 2 });
      if (t.terrain === 'water' || !(radius >= 0 && dist2(home, t) <= radius ** 2)) continue;
      if (!isTileWalkable(t) || (t.blueprint && !STRUCTURES[t.blueprint.structure].walkable)) continue;
      open[t.y * w + t.x] = 1;
    }
  for (const pawn of s.pawns) {
    if (pawn.dead || pawn.awayOnExpeditionId) continue;
    if ((pawn.faction === 'raider' || pawn.faction === 'animal') && !pawn.downed)
      hazards.push({ x: pawn.x, y: pawn.y, radius: 6 });
    if (pawn.downed) reserve(pawn);
  }
  for (const { x, y, radius: r } of hazards) {
    const left = Math.max(0, Math.floor(x) - r);
    const right = Math.min(w, Math.floor(x) + r + 1);
    for (let row = Math.max(0, Math.floor(y) - r); row <= Math.min(s.height - 1, Math.floor(y) + r); row++) {
      open.fill(0, row * w + left, row * w + right);
    }
  }
  s.groundItems.forEach(reserve);
  const fl = s.firstLight;
  if (fl?.enabled) {
    fl.shortcutTiles?.forEach(reserve);
    if (fl.lampX != null && fl.lampY != null) reserve({ x: fl.lampX, y: fl.lampY });
    if (fl.secondLampX != null && fl.secondLampY != null) reserve({ x: fl.secondLampX, y: fl.secondLampY });
  }
  const { steps, count } = routes(open, w, start);
  const expansion=fieldMandate(s);
  const available = (t: Tile, allowFloor = false) => {
    const k = t.y * w + t.x;
    return (
      steps[k] &&
      !reserved.has(k) &&
      !t.structure &&
      !t.blueprint &&
      t.zone === 'none' &&
      (allowFloor || (t.terrain !== 'wood_floor' && t.terrain !== 'stone_floor'))
    );
  };
  return { expansion, s, w, home, start, open, steps, count, available };
}

export function safeTrees(s: GameState, radius: number): Point[] {
  const { w, steps, available } = survey(s, radius);
  const trees: Tile[] = [];
  for (const row of s.tiles)
    for (const t of row) {
      if (t.natural === 'tree' && (t.designation === 'none' || t.designation === 'chop') && available(t))
        trees.push(t);
    }
  return trees
    .sort(
      (a, b) =>
        Number(b.designation === 'chop') - Number(a.designation === 'chop') ||
        steps[a.y * w + a.x] - steps[b.y * w + b.x]
    )
    .map(({ x, y }) => ({ x, y }));
}

type Survey = ReturnType<typeof survey>;

// Seats are walkable places beside a table, never the table itself.
// Keep them clear of fires, doors, beds, crops and construction orders.
export function diningSpots(s: GameState, p: Point) {
  return [[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy]) => s.tiles[p.y+dy]?.[p.x+dx]).filter(t =>
    t && !t.fire && !t.structure && !t.blueprint && t.terrain !== 'water' && t.natural==='none' &&
    t.zone==='none' && t.designation==='none' && isTileWalkable(t));
}

export function tableFacts(s:GameState, p:Point) {
  const h=camp(s);
  return { seats:diningSpots(s,p).length, distance:Math.round(Math.sqrt(dist2(h,p))) };
}

// Keep a clear camp core for housing, the cross through the hearth for
// travel, one tile around doors and staged work, and complete field edges.
// Joining two tiles of a matching row is allowed. A crooked one-tile join,
// felled player zone or non-rice strip does not become part of this project.
function fieldMargin(q:Survey,x:number,y:number) {
  if(x<=q.home.x && x+1>=q.home.x || y<=q.home.y && y+1>=q.home.y)return 0;
  for(let row=y;row<=y+1;row++)for(let col=x;col<=x+1;col++){
    if(dist2(q.home,{x:col,y:row})<25 || q.s.tiles[row][col].zonePolicy)return 0;
  }
  for(const p of q.s.autonomy?.projects??[]){
    if(!p.site||p.goal==='farm'||p.goal==='wood'||p.status==='cancelled')continue;
    const shape=shapes[p.housing??p.goal];
    if(x+2>=p.site.x && x<=p.site.x+shape.width && y+2>=p.site.y && y<=p.site.y+shape.height)return 0;
  }
  let edges=0;
  for(const [sx,sy,dx,dy] of [[x,y-1,1,0],[x,y+2,1,0],[x-1,y,0,1],[x+2,y,0,1]]){
    let rice=0;
    for(let k=0;k<=1;k++){
      const t=q.s.tiles[sy+k*dy][sx+k*dx];
      if(t.structure||t.blueprint||t.zonePolicy||t.zone==='stockpile'||t.designation!=='none')return 0;
      if(t.zone==='grow') {
        if(t.cropPlan && t.cropPlan!=='rice')return 0;
        rice++;
      }
    }
    if(rice===1)return 0;
    if(rice===2) {
      // Extend only the short edge of a complete two-tile-wide strip.
      // A row may have at most eight tiles before a walking lane is due.
      const rx=sx===x-1?-1:sx===x+2?1:0, ry=sy===y-1?-1:sy===y+2?1:0;
      for(let n=0;n<=6;n++){
        const row=q.s.tiles[sy+ry*n];
        const col=sx+rx*n;
        const a=row?.[col], b=q.s.tiles[sy+ry*n+dy]?.[col+dx];
        if(a?.zone!=='grow' && b?.zone!=='grow')break;
        if(n===6 || !a || !b || a.zone!=='grow' || b.zone!=='grow' || a.zonePolicy || b.zonePolicy ||
            a.cropPlan || b.cropPlan || q.s.tiles[sy+ry*n-dy]?.[col-dx]?.zone==='grow' ||
            q.s.tiles[sy+ry*n+dy*2]?.[col+dx*2]?.zone==='grow')return 0;
      }
      edges++;
    }
  }
  return edges>1?0:1+edges;
}

function fieldRank(q:Survey,x:number,y:number) {
  const edge=fieldMargin(q,x,y);
  // Prefer closing a strip. If we start a new one, leave room to extend
  // either end instead of scattering small plots around the hearth.
  let score=(1-edge)*20;
  if(edge===1)for(const [dx,dy] of [[0,-2],[0,2],[-2,0],[2,0]]) {
    if(vacant(q,'farm',x+dx,y+dy))score-=4;
  }
  for(const t of [q.s.tiles[y][x],q.s.tiles[y][x+1],q.s.tiles[y+1][x],q.s.tiles[y+1][x+1]])
    if(t.terrain==='rich_soil')score-=.4;
  return score;
}

function vacant(q: Survey, goal: Goal, x: number, y: number, futureCabin:boolean|'prepare'=false) {
  const shape = shapes[goal];
  if (x < 1 || y < 1 || x + shape.width >= q.w || y + shape.height >= q.s.height) return false;
  for (let row = y; row < y + shape.height; row++) {
    for (let col = x; col < x + shape.width; col++) {
      const t = q.s.tiles[row][col];
      if (goal === 'farm' && (t.terrain === 'sand' || t.zonePolicy === 'cleared')) return false;
      if (goal !== 'table' && [[0,1],[0,-1],[1,0],[-1,0]].some(([dx,dy])=>{
        const n=q.s.tiles[row+dy]?.[col+dx];
        return n?.structure?.type==='table' || n?.blueprint?.structure==='table';
      })) return false;
      const preparing=futureCabin==='prepare';
      if(preparing && (t.zonePolicy || t.cropPlan || t.crop))return false;
      const futureTree = (preparing || futureCabin && goal==='cabin') && t.natural==='tree';
      // Only a real build job can uproot a bush. Never leave one in a bedroom's
      // empty floor space. The engine harvests ripe fruit on construction.
      const bush=preparing && t.natural==='berry_bush' && shape.cells.some(c=>c.dx===col-x && c.dy===row-y);
      if ((!futureTree && !bush && t.natural !== 'none') ||
          (t.designation !== 'none' && !(preparing && futureTree && t.designation==='chop')) ||
          !q.available(t, goal === 'bed' || goal==='heater' || goal==='cooler')) return false;
    }
  }
  if (goal==='farm' && q.expansion && !fieldMargin(q,x,y))return false;
  if (goal === 'table') return diningSpots(q.s,{x,y}).filter(t=>q.steps[t.y*q.w+t.x]).length >= 2;
  if (goal === 'bed' || goal==='heater' || goal==='cooler') return isTileEnclosed(q.s, x, y);
  const door = doors[goal];
  return !door || !!q.steps[(y + door.dy + 1) * q.w + x + door.dx];
}

function preservesAccess(q: Survey, goal: Goal, x: number, y: number) {
  if (goal === 'bed' || goal==='heater') return true; // Walkable furniture in an existing room.
  const door = doors[goal];
  const projected = q.open.slice();
  const blocked: number[] = [];
  for (const c of shapes[goal].cells) {
    if (STRUCTURES[c.structure].walkable) continue;
    const k = (y + c.dy) * q.w + x + c.dx;
    projected[k] = 0;
    blocked.push(k);
  }
  const after = routes(projected, q.w, q.start);
  if (door && !after.steps[(y + door.dy + 1) * q.w + x + door.dx]) return false;
  if (
    !blocked.every((k) => after.steps[k - 1] || after.steps[k + 1] || after.steps[k - q.w] || after.steps[k + q.w])
  ) {
    return false;
  }
  // Only the projected solid cells should disappear. If a path on the edge of
  // the work radius is lost, check that residents can still walk around it.
  if (after.count === q.count - blocked.length) return true;
  const world = survey(q.s, Infinity);
  for (const k of blocked) world.open[k] = 0;
  return routes(world.open, q.w, q.start).count === world.count - blocked.length;
}

export function validSite(s: GameState, goal: Goal, p: Point, radius: number): boolean {
  if (!Number.isInteger(p.x) || !Number.isInteger(p.y)) return false;
  const q = survey(s, radius);
  return vacant(q, goal, p.x, p.y) && preservesAccess(q, goal, p.x, p.y);
}

// A survey only. Normal placement still requires an empty, fully valid plot.
export function cabinSurvey(s:GameState,radius:number) {
  const q=survey(s,radius);
  return ({x,y}:Point)=>vacant(q,'cabin',x,y,true)&&preservesAccess(q,'cabin',x,y);
}

// A last resort for a crowded camp. Reuse the exact same routes, doors and
// post-build walkability test as a clear plot. Never edit a tile to survey it.
export function housingPlot(s:GameState,goal:'dorm'|'cabin',radius:number,allowed:Point[],at?:Point){
  const q=survey(s,radius),shape=shapes[goal],door=doors[goal]!;
  const safe=new Set(allowed.map(t=>t.y*q.w+t.x));
  const options:{site:Point;plots:Point[];trees:Point[];score:number}[]=[];
  const visit=(x:number,y:number)=>{
    if(!Number.isInteger(x)||!Number.isInteger(y)||!vacant(q,goal,x,y,'prepare'))return;
    const inside=(p:Point)=>p.x>=x&&p.y>=y&&p.x<x+shape.width&&p.y<y+shape.height;
    if(s.stockDelivery?.items?.some(inside) || s.pawns.some(p=>p.dead&&!p.buried&&inside(p)))return;
    const plots:Point[]=[],trees:Point[]=[];
    for(let j=y;j<y+shape.height;j++)for(let i=x;i<x+shape.width;i++){
      const t=s.tiles[j][i];
      if(t.natural==='none')continue;
      if(plots.length===4 || (t.natural==='tree'&&!safe.has(t.y*q.w+t.x)))return;
      const pt={x:i,y:j};
      plots.push(pt);
      if(t.natural==='tree')trees.push(pt);
    }
    const steps=q.steps[(y+door.dy+1)*q.w+x+door.dx];
    options.push({site:{x,y},plots,trees,score:plots.length*100+steps+dist2(q.home,{x,y})*.001});
  };
  if(at)visit(at.x,at.y);
  else for(let y=1;y<s.height-1;y++)for(let x=1;x<s.width-1;x++)visit(x,y);
  return options.sort((a,b)=>a.score-b.score).find(o=>preservesAccess(q,goal,o.site.x,o.site.y));
}

export function findSites(s: GameState, goal: Goal, radius: number): Point[] {
  const q = survey(s, radius);
  // The public after-action report is a past observation. Never query the
  // storyteller for a future spawn. A different approach can still surprise us.
  const edge=goal==='sandbag' && handsFreeActive(s) ? reportedSide(s) ?? s.postRaidProposal?.edge : undefined;
  const ranked: (Point & { score: number })[] = [];
  for (let y = 1; y < s.height - 1; y++)
    for (let x = 1; x < q.w - 1; x++) {
      if (!vacant(q, goal, x, y)) continue;
      const door = doors[goal];
      const entrance = door ? (y + door.dy) * q.w + x + door.dx : y * q.w + x;
      const steps = q.steps[entrance] - 1;
      // Leave space around the hearth for meals and paths, prefer a short approach.
      const doorway = goal === 'bed' && [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy]) =>
        s.tiles[y+dy][x+dx].structure?.type === 'door');
      const spacing=goal==='farm' && q.expansion ?
        fieldRank(q,x,y) :
        goal==='table' ? (4 - diningSpots(s,{x,y}).length)*2 :
        goal==='sandbag' ? Math.abs(steps-6)*3 + (edge ?
          -(edge==='N'?q.home.y-y:edge==='S'?y-q.home.y:edge==='E'?x-q.home.x:q.home.x-x)
          : q.home.y>=y ? 4 : 0) :
        goal==='solar_panel' || goal==='battery' || goal==='farm' ? Math.max(0,4-steps)*2 : 0;
      const score = spacing + steps + (doorway ? 8 : 0) + (goal === 'desk' && steps < 3 ? 8 : 0) + dist2(q.home, { x, y }) * 0.01;
      ranked.push({ x, y, score });
    }
  ranked.sort((a, b) => a.score - b.score);
  const choices: Point[] = [];
  const alternate: Point[] = [];
  for (const p of ranked) {
    if (!preservesAccess(q, goal, p.x, p.y)) continue;
    const near = choices.some((c) => dist2(p, c) < (doors[goal] ? 16 : 4));
    if (!near || alternate.length < 3) (near ? alternate : choices).push({ x: p.x, y: p.y });
    if (choices.length === 4) break;
  }
  return choices.concat(alternate).slice(0, 4);
}

// Completion is about actual accessibility, independent of the current mandate.
export function accessibleDorm(s: GameState, p: Point, housing?: 'bed' | 'cabin'): boolean {
  const home = camp(s);
  const open = computeReachableTiles(s, home.x, home.y);
  if (housing === 'bed') return s.tiles[p.y]?.[p.x]?.structure?.type === 'bed' &&
    isTileEnclosed(s,p.x,p.y) && !!open[p.y * s.width + p.x];
  const door = doors[housing ?? 'dorm'];
  const beds = housingShape(housing).cells.filter(c => c.structure === 'bed');
  if (!door) return false;
  const x = p.x + door.dx,
    y = p.y + door.dy;
  return (
    s.tiles[y]?.[x]?.structure?.type === 'door' &&
    !!open[(y + 1) * s.width + x] &&
    beds.every((b) => !!open[(p.y + b.dy) * s.width + p.x + b.dx])
  );
}

export function accessibleDesk(s: GameState, p: Point, expected: NonNullable<Tile['structure']>['type']='research_bench'): boolean {
  if (s.tiles[p.y]?.[p.x]?.structure?.type !== expected) return false;
  const home = camp(s);
  const open = computeReachableTiles(s, home.x, home.y);
  if (expected==='table') return diningSpots(s,p).some(t=>open[t.y*s.width+t.x]);
  const k = p.y * s.width + p.x;
  return !!(
    open[k - s.width] ||
    open[k + s.width] ||
    (p.x > 0 && open[k - 1]) ||
    (p.x + 1 < s.width && open[k + 1])
  );
}

// ============================================================================
// Multi-Wave Expansion Room Shapes & Timber Shortage Alternatives (RF-172, RF-187, RF-269)
// ============================================================================

export type ExpansionRoomKind =
  | 'couple_room'
  | 'clinic'
  | 'storage_cellar'
  | 'private_quarter'
  | 'production_hall'
  | 'tavern_hall'
  | 'hearth_cafe_hall'
  | 'entertainment_hall'
  | 'town_hall';

export interface ExpansionRoomShape {
  kind: ExpansionRoomKind;
  label: string;
  width: number;
  height: number;
  door: PointOffset;
  cells: Array<{ dx: number; dy: number; structure: StructureType }>;
}

function build4x4Room(
  kind: ExpansionRoomKind,
  label: string,
  wall: 'wood_wall' | 'stone_wall',
  backLeft: StructureType,
  backRight: StructureType,
  frontLeft: StructureType,
  frontRight: StructureType
): ExpansionRoomShape {
  const cells: Array<{ dx: number; dy: number; structure: StructureType }> = [];
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 4; dx++) {
      const frame = dx === 0 || dy === 0 || dx === 3 || dy === 3;
      const isDoor = dy === 3 && dx === 1;
      const structure: StructureType = isDoor
        ? 'door'
        : frame
          ? wall
          : dy === 1
            ? dx === 1
              ? backLeft
              : backRight
            : dx === 1
              ? frontLeft
              : frontRight;
      cells.push({ dx, dy, structure });
    }
  }
  return { kind, label, width: 4, height: 4, door: { dx: 1, dy: 3 }, cells };
}

function buildSpaciousHall(
  kind: ExpansionRoomKind,
  label: string,
  width: number,
  height: number,
  wall: 'wood_wall' | 'stone_wall',
  fixtures: Array<{ dx: number; dy: number; structure: StructureType }>
): ExpansionRoomShape {
  const floor: StructureType = wall === 'stone_wall' ? 'stone_floor' : 'wood_floor';
  const doorDx = Math.floor((width - 1) / 2);
  const doorDy = height - 1;
  const fixtureMap = new Map<string, StructureType>();
  for (const f of fixtures) fixtureMap.set(`${f.dx},${f.dy}`, f.structure);
  const cells: Array<{ dx: number; dy: number; structure: StructureType }> = [];
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) {
      const frame = dx === 0 || dy === 0 || dx === width - 1 || dy === height - 1;
      const isDoor = dy === doorDy && dx === doorDx;
      const structure: StructureType = isDoor
        ? 'door'
        : frame
          ? wall
          : fixtureMap.get(`${dx},${dy}`) ?? floor;
      cells.push({ dx, dy, structure });
    }
  }
  return { kind, label, width, height, door: { dx: doorDx, dy: doorDy }, cells };
}

export const EXPANSION_SHAPES: Record<ExpansionRoomKind, ExpansionRoomShape> = {
  couple_room: build4x4Room('couple_room', 'Couple Bedroom', 'wood_wall', 'bed', 'bed', 'wood_floor', 'torch'),
  clinic: build4x4Room('clinic', 'Infirmary Clinic', 'wood_wall', 'med_bed', 'torch', 'wood_floor', 'wood_floor'),
  storage_cellar: build4x4Room('storage_cellar', 'Stone Cellar', 'stone_wall', 'shelf', 'shelf', 'stone_floor', 'stone_floor'),
  private_quarter: build4x4Room('private_quarter', 'Private Cabin', 'wood_wall', 'bed', 'torch', 'wood_floor', 'wood_floor'),
  // Spacious 5×5–7×5 District Halls with guaranteed open interior floor tiles for heaters, coolers, benches & counters!
  production_hall: buildSpaciousHall('production_hall', 'Production Hall', 6, 5, 'wood_wall', [
    { dx: 1, dy: 1, structure: 'torch' },
  ]),
  tavern_hall: buildSpaciousHall('tavern_hall', 'Frontier Tavern', 6, 5, 'wood_wall', [
    { dx: 1, dy: 1, structure: 'tavern_bar' },
    { dx: 3, dy: 2, structure: 'table' },
    { dx: 4, dy: 1, structure: 'torch' },
  ]),
  hearth_cafe_hall: buildSpaciousHall('hearth_cafe_hall', 'Hearth Cafe', 5, 5, 'wood_wall', [
    { dx: 1, dy: 1, structure: 'hearth_cafe' },
    { dx: 3, dy: 1, structure: 'table' },
  ]),
  entertainment_hall: buildSpaciousHall('entertainment_hall', 'Entertainment Hall', 6, 5, 'wood_wall', [
    { dx: 1, dy: 1, structure: 'game_hall' },
    { dx: 3, dy: 1, structure: 'torch' },
    { dx: 4, dy: 1, structure: 'horseshoe_pin' },
  ]),
  town_hall: buildSpaciousHall('town_hall', 'Town Hall', 7, 5, 'wood_wall', [
    { dx: 1, dy: 1, structure: 'torch' },
    { dx: 3, dy: 2, structure: 'table' },
    { dx: 5, dy: 1, structure: 'shelf' },
  ]),
};

export function expansionShape(kind: ExpansionRoomKind): ExpansionRoomShape {
  return EXPANSION_SHAPES[kind];
}

export function countOpenInteriorFloorTiles(shape: ExpansionRoomShape): number {
  return shape.cells.filter(
    (c) =>
      c.dx > 0 &&
      c.dy > 0 &&
      c.dx < shape.width - 1 &&
      c.dy < shape.height - 1 &&
      (c.structure === 'wood_floor' || c.structure === 'stone_floor')
  ).length;
}

export function expansionRoomCost(kind: ExpansionRoomKind): { wood: number; steel: number; stone: number } {
  const cost = { wood: 0, steel: 0, stone: 0 };
  for (const c of EXPANSION_SHAPES[kind].cells) {
    const def = STRUCTURES[c.structure]?.cost;
    if (!def) continue;
    cost.wood += def.wood ?? 0;
    cost.steel += def.steel ?? 0;
    cost.stone += def.stone ?? 0;
  }
  return cost;
}

function vacantForExpansionShape(
  q: Survey,
  shape: ExpansionRoomShape,
  x: number,
  y: number,
  preparing = false
): boolean {
  if (x < 1 || y < 1 || x + shape.width >= q.w || y + shape.height >= q.s.height) return false;
  for (let row = y; row < y + shape.height; row++) {
    for (let col = x; col < x + shape.width; col++) {
      const t = q.s.tiles[row][col];
      if (
        [
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0],
        ].some(([dx, dy]) => {
          const n = q.s.tiles[row + dy]?.[col + dx];
          return n?.structure?.type === 'table' || n?.blueprint?.structure === 'table';
        })
      ) {
        return false;
      }
      if (preparing && (t.zonePolicy || t.cropPlan || t.crop)) return false;
      const futureTree = preparing && t.natural === 'tree';
      const bush =
        preparing &&
        t.natural === 'berry_bush' &&
        shape.cells.some((c) => c.dx === col - x && c.dy === row - y);
      if (
        (!futureTree && !bush && t.natural !== 'none') ||
        (t.designation !== 'none' && !(preparing && futureTree && t.designation === 'chop')) ||
        !q.available(t, false)
      ) {
        return false;
      }
    }
  }
  return !!q.steps[(y + shape.door.dy + 1) * q.w + x + shape.door.dx];
}

function preservesAccessForExpansionShape(
  q: Survey,
  shape: ExpansionRoomShape,
  x: number,
  y: number
): boolean {
  const projected = q.open.slice();
  const blocked: number[] = [];
  for (const c of shape.cells) {
    if (STRUCTURES[c.structure].walkable) continue;
    const k = (y + c.dy) * q.w + x + c.dx;
    projected[k] = 0;
    blocked.push(k);
  }
  const after = routes(projected, q.w, q.start);
  if (!after.steps[(y + shape.door.dy + 1) * q.w + x + shape.door.dx]) return false;
  if (
    !blocked.every(
      (k) => after.steps[k - 1] || after.steps[k + 1] || after.steps[k - q.w] || after.steps[k + q.w]
    )
  ) {
    return false;
  }
  if (after.count === q.count - blocked.length) return true;
  const world = survey(q.s, Infinity);
  for (const k of blocked) world.open[k] = 0;
  return routes(world.open, q.w, q.start).count === world.count - blocked.length;
}

export interface ExpansionPlotCandidate {
  site: Point;
  kind: ExpansionRoomKind;
  plots: Point[];
  trees: Point[];
  needsClearance: boolean;
  steps: number;
  score: number;
}

/**
 * Finds the best clear or tree-covered (fallback) plot for a multi-wave expansion room.
 * Never edits tiles; respects work radius, path preservation, and all player-protected zones.
 */
export function findExpansionPlot(
  s: GameState,
  kind: ExpansionRoomKind,
  radius: number,
  allowedTrees: Point[] = []
): ExpansionPlotCandidate | null {
  const shape = EXPANSION_SHAPES[kind];
  const q = survey(s, radius);
  const safeSet = new Set(allowedTrees.map((t) => t.y * q.w + t.x));
  const clearOptions: ExpansionPlotCandidate[] = [];
  const prepOptions: ExpansionPlotCandidate[] = [];

  for (let y = 1; y < s.height - shape.height; y++) {
    for (let x = 1; x < q.w - shape.width; x++) {
      const clear = vacantForExpansionShape(q, shape, x, y, false);
      const canPrep = !clear && allowedTrees.length > 0 && vacantForExpansionShape(q, shape, x, y, true);
      if (!clear && !canPrep) continue;

      const inside = (p: Point) => p.x >= x && p.y >= y && p.x < x + shape.width && p.y < y + shape.height;
      if (
        s.stockDelivery?.items?.some(inside) ||
        s.pawns.some((p) => (p.dead && !p.buried && inside(p)) || (!p.dead && !p.awayOnExpeditionId && inside(p)))
      ) {
        continue;
      }

      // Preserve rich soil for farming when possible, and keep 1-tile spacing from existing walls/doors.
      let richCount = 0;
      let wallAdjacent = false;
      const plots: Point[] = [];
      const trees: Point[] = [];
      let invalidNatural = false;
      for (let j = y; j < y + shape.height; j++) {
        for (let i = x; i < x + shape.width; i++) {
          const t = s.tiles[j][i];
          if (t.terrain === 'rich_soil') richCount++;
          if (t.natural !== 'none') {
            if (plots.length >= 4 || (t.natural === 'tree' && !safeSet.has(j * q.w + i))) {
              invalidNatural = true;
              break;
            }
            const pt = { x: i, y: j };
            plots.push(pt);
            if (t.natural === 'tree') trees.push(pt);
          }
          for (const [ox, oy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const adj = s.tiles[j + oy]?.[i + ox];
            if (
              adj?.structure &&
              (adj.structure.type === 'wood_wall' ||
                adj.structure.type === 'stone_wall' ||
                adj.structure.type === 'door')
            ) {
              wallAdjacent = true;
            }
          }
        }
        if (invalidNatural) break;
      }
      if (invalidNatural) continue;

      const entryFlat = (y + shape.door.dy + 1) * q.w + (x + shape.door.dx);
      const steps = q.steps[entryFlat] - 1;
      if (steps < 0) continue;

      const score =
        plots.length * 100 +
        steps +
        richCount * 6 +
        (wallAdjacent ? 12 : 0) +
        dist2(q.home, { x, y }) * 0.01;
      const candidate: ExpansionPlotCandidate = {
        site: { x, y },
        kind,
        plots,
        trees,
        needsClearance: plots.length > 0,
        steps,
        score,
      };
      if (clear) clearOptions.push(candidate);
      else prepOptions.push(candidate);
    }
  }

  for (const list of [clearOptions, prepOptions]) {
    list.sort((a, b) => a.score - b.score);
    for (const candidate of list) {
      if (preservesAccessForExpansionShape(q, shape, candidate.site.x, candidate.site.y)) {
        return candidate;
      }
    }
  }
  return null;
}

export function accessibleExpansionRoom(s: GameState, p: Point, kind: ExpansionRoomKind): boolean {
  const shape = EXPANSION_SHAPES[kind];
  const home = camp(s);
  const open = computeReachableTiles(s, home.x, home.y);
  const dx = p.x + shape.door.dx;
  const dy = p.y + shape.door.dy;
  if (s.tiles[dy]?.[dx]?.structure?.type !== 'door') return false;
  if (!open[(dy + 1) * s.width + dx]) return false;
  const interior = shape.cells.filter(
    (c) => c.structure !== 'wood_wall' && c.structure !== 'stone_wall' && c.structure !== 'door'
  );
  return interior.every((c) => {
    const tx = p.x + c.dx;
    const ty = p.y + c.dy;
    if (!isTileEnclosed(s, tx, ty)) return false;
    if (STRUCTURES[c.structure].walkable) {
      return !!open[ty * s.width + tx];
    }
    const flat = ty * s.width + tx;
    return !!(
      open[flat - 1] ||
      open[flat + 1] ||
      open[flat - s.width] ||
      open[flat + s.width]
    );
  });
}

export interface TimberAlternativesReport {
  neededWood: number;
  woodOnHand: number;
  reserve: number;
  shortfallWood: number;
  radius: number;
  safeTreesInRadius: number;
  woodFromSafeTrees: number;
  plotClearanceTrees: Point[];
  salvageableStructures: number;
  estimatedSalvageWood: number;
  tradeOption: {
    available: boolean;
    availableWood: number;
    silverOnHand: number;
    canAfford: boolean;
  };
  reforestationOpenTiles: number;
  radiusExpansionProposal?: {
    currentRadius: number;
    proposedRadius: number;
    extraTrees: number;
    totalTreesAtProposed: number;
  };
  recommendedAction: string;
}

/**
 * RF-172: Evaluates all non-cheating timber alternatives when wood or clear plots are scarce,
 * without ever auto-violating player radius boundaries, reserves, or vetoes.
 */
export function assessTimberAlternatives(
  s: GameState,
  neededWood: number,
  radius: number
): TimberAlternativesReport {
  const reserve = s.autonomy?.policy.reserve ?? 10;
  const woodOnHand = Math.floor(s.resources.wood);
  const safeNow = safeTrees(s, radius);
  const woodFromSafeTrees = safeNow.length * TREE_WOOD;
  const shortfallWood = Math.max(0, neededWood - (woodOnHand + woodFromSafeTrees));

  // 1. Trees standing on candidate build plots inside the current radius.
  const prepPlot = housingPlot(s, 'dorm', radius, safeNow) ?? housingPlot(s, 'cabin', radius, safeNow);
  const plotClearanceTrees = prepPlot?.trees ?? [];

  // 2. Salvageable damaged / excess wooden structures (report only — never auto-deconstruct).
  const idx = getColonyIndex(s);
  let salvageableStructures = 0;
  let estimatedSalvageWood = 0;
  for (const t of idx.damagedStructures) {
    if (!t.structure) continue;
    const woodCost = STRUCTURES[t.structure.type]?.cost.wood ?? 0;
    if (woodCost > 0 && t.structure.hp < t.structure.maxHp * 0.5) {
      salvageableStructures++;
      estimatedSalvageWood += Math.floor(woodCost * 0.5);
    }
  }

  // 3. Trade option (visiting trader or frontier depot).
  const traderWood = s.trader?.available ? (s.trader.stock?.wood ?? 40) : 0;
  const depotWood = (s.economy?.depots ?? []).reduce((sum, d) => sum + (d.stock?.wood ?? 0), 0);
  const availableWood = Math.max(traderWood, depotWood);
  const silverOnHand = Math.floor(s.resources.silver);
  const canAfford = availableWood > 0 && silverOnHand >= 20;

  // 4. Open arable tiles inside radius suitable for reforestation/regrowth.
  const center = camp(s);
  let reforestationOpenTiles = 0;
  for (let y = 1; y < s.height - 1; y++) {
    for (let x = 1; x < s.width - 1; x++) {
      if (dist2(center, { x, y }) > radius ** 2) continue;
      const t = s.tiles[y][x];
      if (
        (t.terrain === 'grass' || t.terrain === 'dirt' || t.terrain === 'rich_soil') &&
        t.natural === 'none' &&
        !t.structure &&
        !t.blueprint &&
        t.zone === 'none' &&
        !t.zonePolicy
      ) {
        reforestationOpenTiles++;
      }
    }
  }

  // 5. Radius expansion proposal (capped at policy max 24; purely advisory, never mutates policy!).
  let radiusExpansionProposal: TimberAlternativesReport['radiusExpansionProposal'];
  if (shortfallWood > 0 && radius < 24) {
    const neededTrees = Math.ceil((neededWood - woodOnHand) / TREE_WOOD);
    for (let r = Math.min(24, radius + 2); r <= 24; r += 2) {
      const expanded = safeTrees(s, r);
      if (expanded.length > safeNow.length) {
        radiusExpansionProposal = {
          currentRadius: radius,
          proposedRadius: r,
          extraTrees: expanded.length - safeNow.length,
          totalTreesAtProposed: expanded.length,
        };
        if (expanded.length >= neededTrees) break;
      }
    }
  }

  let recommendedAction: string;
  if (shortfallWood <= 0) {
    recommendedAction =
      plotClearanceTrees.length > 0
        ? `Clear ${plotClearanceTrees.length} plot tree(s) within radius ${radius} to open build space and supply timber.`
        : `Enough safe timber (${safeNow.length} trees) inside radius ${radius}.`;
  } else if (canAfford && traderWood > 0) {
    recommendedAction = `Buy wood from ${s.trader.name} (${availableWood} available, ${silverOnHand} silver on hand).`;
  } else if (radiusExpansionProposal) {
    recommendedAction = `Propose widening work radius from ${radius} to ${radiusExpansionProposal.proposedRadius} (+${radiusExpansionProposal.extraTrees} safe trees) in Policies.`;
  } else if (estimatedSalvageWood >= shortfallWood) {
    recommendedAction = `Salvage ${salvageableStructures} damaged wood structure(s) (~${estimatedSalvageWood} wood) or trade.`;
  } else {
    recommendedAction = `Wait for regrowth (${reforestationOpenTiles} open soil tiles) or trade for ${shortfallWood} wood.`;
  }

  return {
    neededWood,
    woodOnHand,
    reserve,
    shortfallWood,
    radius,
    safeTreesInRadius: safeNow.length,
    woodFromSafeTrees,
    plotClearanceTrees,
    salvageableStructures,
    estimatedSalvageWood,
    tradeOption: {
      available: availableWood > 0,
      availableWood,
      silverOnHand,
      canAfford,
    },
    reforestationOpenTiles,
    radiusExpansionProposal,
    recommendedAction,
  };
}

