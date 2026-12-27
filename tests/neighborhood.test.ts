import { activateAutopilot, restoreAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { neighborhoodDemand, neighborhoodStatus, stepNeighborhood } from '../src/game/ai/neighborhood';
import { projectOnHold } from '../src/game/ai/projectWork';
import { withinArea } from '../src/game/ai/projectSites';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { applyToolAtTile, prefabCost, stepSimulation, undoLastBuildBatch } from '../src/game/engine';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { decodeTiles, exportCurrentProgress } from '../src/game/storage';
import type { GameState, Structure } from '../src/game/types';

function settlement(){
  const s=createInitialGameState('West End','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false,1760);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  Object.assign(s,{day:2,hour:10,gameTime:140,groundItems:[],crashPods:[],nextEventAt:1e6,weather:{type:'clear',endsAt:1e6}});
  Object.assign(s.resources,{wood:250,meal:20,raw_food:20,steel:100});
  for(const t of s.tiles.flat())Object.assign(t,{terrain:'grass',natural:'none',zone:'none',
    structure:null,blueprint:null,designation:'none',fire:0,filth:0});
  const {x,y}=s.landing!;
  const add=(dx:number,dy:number,type:Structure['type'])=>{
    const hp=STRUCTURES[type].maxHp;
    s.tiles[y+dy][x+dx].structure={type,hp,maxHp:hp};
  };
  add(0,0,'campfire');add(2,1,'table');
  for(const c of ROOM_PREFABS.find(p=>p.id==='dorm_3bed')!.cells)add(c.dx-2,c.dy-5,c.structure as Structure['type']);
  for(let dx=4;dx<=6;dx++)for(let dy=0;dy<4;dy++)s.tiles[y+dy][x+dx].zone='grow';
  for(const p of s.pawns){
    Object.assign(p,{x:x+.5,y:y+.5,food:95,rest:95,joy:90,hp:p.maxHp,job:{type:'idle',label:'Idle'},path:[]});
    p.roles.builder=true;
    p.priorities!.builder=1;
  }
  markGridDirty(s);
  return s;
}
export function runNeighborhoodTests(){
  let assertions=0;
  function check(ok:unknown,why:string){
    if(!ok)throw Error('Neighborhood · '+why);
    assertions++;
  }
  const source=settlement();
  const fresh=(auto=true)=>{
    const s=structuredClone(source);
    if(auto)activateAutopilot(s);
    s.autonomy!.nextCheck=1e6;
    return s;
  };
  const orders=(s:GameState)=>getColonyIndex(s).blueprints.filter(t=>t.blueprint?.projectId==='lantern-annex');
  for(const stop of ['ask','manual','ungoverned','danger','reserve','food','builder','paused housing','farm','prior order']){
    const s=fresh(stop!=='ask'&&stop!=='manual'&&stop!=='ungoverned');
    const a=s.autonomy!;
    const {x,y}=s.landing!;
    if(stop==='ask')a.policy.mode='ask';
    if(stop==='manual')a.policy.mode='manual';
    if(stop==='ungoverned')s.autonomy=undefined;
    if(stop==='danger')s.pawns[0].bleeding=.5;
    if(stop==='reserve'){a.policy.reserve=90;s.resources.wood=181}
    if(stop==='food')s.resources.meal=3;
    if(stop==='builder')s.pawns.forEach(p=>p.roles.builder=false);
    if(stop==='paused housing')a.policy.overrides.dorm='ask';
    if(stop==='farm')for(const t of s.tiles.flat())if(!t.structure)t.zone='grow';
    if(stop==='prior order')applyToolAtTile(s,x-3,y+3,{category:'build',structure:'torch'});
    markGridDirty(s);
    const before=s.resources.wood;
    stepNeighborhood(s);
    check(!s.neighborhood&&!orders(s).length&&s.resources.wood===before,'unapproved purchase · '+stop);
    if(stop==='reserve')check(neighborhoodDemand(s)>before,'reserve not included in the estimate');
  }
  {
    const s=fresh(false);
    s.autonomy!.policy.overrides.dorm='delegate';
    stepNeighborhood(s);
    check(s.neighborhood&&orders(s).length>16,'explicit housing delegation');
  }
  {
    const s=fresh();
    const original=s.resources.wood;
    const tile=s.tiles[s.landing!.y-1][s.landing!.x];
    tile.terrain='stone_floor';
    stepNeighborhood(s);
    const n=s.neighborhood!;
    check(!!n&&n.walk.length>1&&tile.terrain==='stone_floor'&&!tile.blueprint,'existing floor protected');
    const bps=orders(s);
    const charge=bps.reduce((sum,t)=>sum+(STRUCTURES[t.blueprint!.structure].cost.wood??0),0);
    check(charge===n.paid&&s.resources.wood===original-charge&&s.resources.wood>=s.autonomy!.policy.reserve,'exact materials');
    check(bps.every(t=>t.zone==='none'&&withinArea(s,t,s.autonomy!.policy.radius)),'farm and work boundary');
    check(n.walk.slice(1).every((t,i)=>Math.abs(t.x-n.walk[i].x)+Math.abs(t.y-n.walk[i].y)===1),'continuous boardwalk');
    const p=s.pawns[0],first=bps[0];
    p.job={type:'build',targetX:first.x,targetY:first.y,label:'Build'};
    p.path=[{x:first.x,y:first.y}];
    stopAutopilot(s);
    check(p.job.type as string==='idle'&&!p.path.length&&projectOnHold(s,first),'takeover releases builder');
    activateAutopilot(s);
    check(!projectOnHold(s,first),'new grant resumes paid orders');
    p.bleeding=.3;
    check(projectOnHold(s,first),'urgent care interrupts');
    p.bleeding=0;
    const save=JSON.parse(exportCurrentProgress(s));
    const loaded:GameState={...save,tiles:decodeTiles(save.encodedTiles)};
    check(orders(loaded).length===bps.length&&projectOnHold(loaded,orders(loaded)[0]),'paid tags survive without grant');
    restoreAutopilot(loaded);
    stepNeighborhood(loaded);
    check(loaded.resources.wood===s.resources.wood&&orders(loaded).length===bps.length,'reload does not charge twice');
    for(const t of orders(loaded))applyToolAtTile(loaded,t.x,t.y,{category:'orders',action:'cancel'},true);
    loaded.gameTime+=12;
    stepNeighborhood(loaded);
    check(!orders(loaded).length&&loaded.resources.wood===original&&neighborhoodStatus(loaded).includes('changed'),'cancel refunded once and respected');
  }
  {
    const s=fresh();
    for(let i=0;i<3600&&!s.neighborhood?.completed;i++)stepSimulation(s,1/30);
    const n=s.neighborhood;
    check(n?.completed&&n.walk.every(t=>s.tiles[t.y][t.x].terrain==='wood_floor'),'workers finished the path');
    check(n&&s.tiles[n.y+1][n.x+1].structure?.history?.builtById&&getColonyIndex(s).shelteredBeds===4,'actual sheltered bed and builder');
    check(getColonyIndex(s).growTiles.length===12&&s.living!.events.some(e=>e.kind==='effect'&&e.decision===n?.decision),'completion and farm preserved');
  }
  for(const id of ['weavers_hall','mill_house','lantern_annex'] as const){
    const s=fresh(false),room=ROOM_PREFABS.find(f=>f.id===id)!,cost=prefabCost(room);
    const {x,y}=s.landing!,tool={category:'prefab' as const,prefab:id};
    const origin=x-11;
    const aisle=s.tiles[y+2][origin+1];
    const {wood,steel}=s.resources;
    aisle.terrain='wood_floor';
    check(!applyToolAtTile(s,origin,y,tool,true)&&s.resources.wood===wood&&!getColonyIndex(s).blueprints.length,'atomic floor conflict · '+id);
    aisle.terrain='grass';
    check(applyToolAtTile(s,origin,y,tool,true)&&s.resources.wood===wood-cost.wood!&&s.resources.steel===steel-(cost.steel??0),'manual prefab cost · '+id);
    check(undoLastBuildBatch(s)===room.cells.length&&s.resources.wood===wood&&s.resources.steel===steel,'exact undo · '+id);
  }
  const district=()=>{
    const s=fresh(),{x,y}=s.landing!;
    s.day=5;s.resources.wood=480;s.resources.meal=60;
    for(const [i,p] of s.pawns.slice(0,2).entries())s.pawns.push({...structuredClone(p),id:'new-'+i,name:'New '+i});
    for(const c of ROOM_PREFABS.find(p=>p.id==='dorm_3bed')!.cells){
      const hp=STRUCTURES[c.structure].maxHp;
      s.tiles[y-5+c.dy][x-10+c.dx].structure={type:c.structure as Structure['type'],hp,maxHp:hp};
    }
    markGridDirty(s);
    return s;
  };
  for(const reason of ['stopped','radius','food','injury','stock','policy','pending']){
    const s=district();
    if(reason==='stopped')stopAutopilot(s);
    if(reason==='radius')s.autonomy!.policy.radius=4;
    if(reason==='food')s.resources.meal=6;
    if(reason==='injury')s.pawns[1].bleeding=1;
    if(reason==='stock')s.autonomy!.policy.reserve=479;
    if(reason==='policy')s.autonomy!.policy.overrides.dorm='manual';
    if(reason==='pending')s.pawns[0].sewingRequest='coat';
    stepNeighborhood(s);
    check(!s.lanternLane&&s.resources.wood===480,'no discretionary purchase · '+reason);
  }
  {
    const s=district(),{x,y}=s.landing!;
    s.tiles[y-1][x-3].terrain='stone_floor';
    stepNeighborhood(s);
    const lane=s.lanternLane!;
    check(lane?.orders.some(t=>t.structure==='torch')&&lane.orders.some(t=>t.structure==='wood_floor')&&
      s.resources.wood===480-lane.paid&&!s.neighborhood,'two preexisting dorms without Annex');
    check(lane.orders.every(c=>withinArea(s,c,s.autonomy!.policy.radius)&&s.tiles[c.y][c.x].zone==='none')&&
      !s.tiles[y-1][x-3].blueprint,'protect existing paving and crops');
    const t=s.tiles[lane.orders[0].y][lane.orders[0].x];
    stopAutopilot(s);
    check(projectOnHold(s,t),'suspend new lane after takeover');
    activateAutopilot(s);
    applyToolAtTile(s,t.x,t.y,{category:'orders',action:'cancel'},true);
    const paid=s.resources.wood;
    s.gameTime+=25;stepNeighborhood(s);
    check(neighborhoodStatus(s).includes('changed')&&s.resources.wood===paid&&!t.blueprint,'cancel is final');
  }
  {
    const s=district();
    for(let i=0;i<4500&&!s.lanternLane?.hall?.completed;i++)stepSimulation(s,1/30);
    const lane=s.lanternLane!;
    check(lane?.completed&&lane.hall?.completed&&lane.hall.completed-lane.completed>=20,'paid walk then games hall');
    check(getColonyIndex(s).structureCounts.horseshoe_pin===1&&getColonyIndex(s).growTiles.length===12&&
      lane.hall?.orders.every(c=>s.tiles[c.y][c.x].terrain==='wood_floor'||!!s.tiles[c.y][c.x].structure?.history?.builtById),
      'real indoor recreation and named building work');
    const final=s.resources.wood;
    s.gameTime+=40;stepNeighborhood(s);
    check(s.resources.wood===final&&!getColonyIndex(s).blueprints.length,'one hall only');
  }
  return {assertions,detail:'Delegated homes, two lit paths, games hall, real work, takeover, cancellation and exact costs.'};
}
