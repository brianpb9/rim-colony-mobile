import {getColonyIndex,markGridDirty} from '../src/game/colonyIndex';
import {TREE_WOOD,ROOM_PREFABS,STRUCTURES,TECH_TREE} from '../src/game/constants';
import {applyToolAtTile,stepSimulation} from '../src/game/engine';
import {createInitialGameState,generateStartingCrew} from '../src/game/mapGen';
import {activateAutopilot,stopAutopilot} from '../src/game/ai/autopilot';
import {newAutonomy} from '../src/game/ai/planTypes';
import {stepSupplyJobs,supplyReport,cancelSupplyJob} from '../src/game/ai/supplyJobs';
import {milestoneDemand} from '../src/game/ai/milestones';
import {cancelWeaponOrder,queueWeapon} from '../src/game/ai/weaponOrders';
import {outfitLimits} from '../src/game/ai/readiness';
import {requestPlan} from '../src/game/ai/projects';
import {decodeTiles,exportCurrentProgress,migrateGameState} from '../src/game/storage';

function fixture(){
  const s=createInitialGameState('Workshop','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false,490012);
  const {x,y}=s.landing!;
  s.pawns=s.pawns.filter(p=>p.faction==='colony').slice(0,1);
  const p=s.pawns[0];
  Object.assign(p,{x:x+.5,y:y+.5,food:98,rest:96,joy:97,bleeding:0,hp:p.maxHp,job:{type:'idle',label:'Idle'},path:[],mentalBreakUntil:0});
  p.roles.miner=p.roles.grower=p.roles.builder=true;
  p.priorities!.miner=p.priorities!.grower=p.priorities!.builder=1;
  Object.assign(s,{autonomy:newAutonomy('manual'),nextEventAt:1e6,day:4,hour:11,speed:1,groundItems:[],crashPods:[],
    weather:{type:'clear',endsAt:1e6}});
  s.autonomy!.policy.overrides={dorm:'manual',desk:'manual',table:'manual',farm:'manual'};
  for(const row of s.tiles)for(const t of row)Object.assign(t,{
    terrain:'grass',natural:'none',designation:'none',zone:'none',structure:null,blueprint:null,fire:0,zonePolicy:undefined,
  });
  Object.assign(s.resources,{wood:85,steel:30,stone:0,meal:30,raw_food:30});
  s.tiles[y][x].structure={type:'campfire',hp:100,maxHp:100};
  s.tiles[y][x-1].structure={type:'forge',hp:100,maxHp:100};
  const tree=s.tiles[y][x-5],ore=s.tiles[y][x+7],rock=s.tiles[y+4][x];
  tree.natural='tree';ore.natural='steel_ore';rock.natural='rock';
  tree.naturalHp=ore.naturalHp=rock.naturalHp=80;
  markGridDirty(s);
  return {s,p,tree,ore,rock};
}
export function runSupplyJobTests(){
  let assertions=0;
  function check(ok:unknown,why:string){if(!ok)throw Error('Supply trips: '+why);assertions++}
  const prev=Math.random;
  let seed=4911;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  try{
    {
      const {s,p,ore,rock}=fixture();
      check(queueWeapon(s,'knife',true),'real fitted order');
      stepSupplyJobs(s);check(!s.supplyJobs,'no authority');
      activateAutopilot(s);stepSupplyJobs(s);
      check(ore.designation==='mine'&&p.job.type==='mine'&&!!p.path.length&&s.resources.steel===30,'mine before money');
      check(supplyReport(s).some(t=>t.includes('short 12'))&&getColonyIndex(s).designations.mine.length===1,'only real queue charged');
      const plan=s.supplyJobs!.trip!.plan;
      for(let i=0;i<300&&ore.natural!=='none';i++)stepSimulation(s,1/30);
      stepSupplyJobs(s);
      check(s.resources.steel===56&&ore.natural==='none'&&rock.natural==='rock'&&!s.supplyJobs?.trip,'real ore extraction only');
      check(s.living?.events.some(e=>e.kind==='effect'&&e.plan===plan&&e.decision),'linked receipt');
    }
    {
      const {s,p,tree}=fixture();s.resources.wood=0;
      activateAutopilot(s);stepSupplyJobs(s);
      check(tree.designation==='chop' && p.job.type==='chop' && s.resources.wood===0,'wood requires travel and chopping');
      for(let i=0;i<300&&tree.natural!=='none';i++)stepSimulation(s,1/30);
      check(s.resources.wood===TREE_WOOD,'exact credit');
    }
    {
      const {s,ore,p}=fixture();s.resources.steel=1;
      activateAutopilot(s);stepSupplyJobs(s);
      cancelSupplyJob(s,ore);
      check(!s.supplyJobs?.trip&&p.job.type==='idle'&&ore.designation==='none','veto releases only assigned worker');
      const raw=JSON.parse(exportCurrentProgress(s));
      const restored=migrateGameState({...raw,tiles:decodeTiles(raw.encodedTiles)});
      activateAutopilot(restored);stepSupplyJobs(restored);
      check(restored.supplyJobs?.veto?.steel&&!restored.supplyJobs.trip,'persisted veto');
    }
    {
      const {s,ore}=fixture();queueWeapon(s,'knife');activateAutopilot(s);stepSupplyJobs(s);
      cancelWeaponOrder(s,1);s.gameTime+=1;stepSupplyJobs(s);
      check(!s.supplyJobs?.trip&&ore.designation==='none','cancelled recipe ends shortage');
      const t=s.tiles[ore.y+1][ore.x];
      applyToolAtTile(s,t.x,t.y,{category:'build',structure:'wood_wall'},true,true);
      check(supplyReport(s).some(t=>t.includes('blueprints already paid'))&&supplyReport(s)[0].includes('0 for orders'),'no double billing');
    }
    {
      const {s,rock}=fixture();activateAutopilot(s);requestPlan(s,'sandbag');stepSupplyJobs(s);
      check(s.living?.readiness?.quarry&&rock.designation==='mine'&&!s.supplyJobs?.trip,'defers to approved stone quarry');
    }
    {
      const {s,rock,p}=fixture(),{x,y}=s.landing!;
      const add=(i:number,j:number,k:NonNullable<typeof rock.structure>['type'])=>{
        const hp=STRUCTURES[k].maxHp;
        s.tiles[y+j][x+i].structure={type:k,hp,maxHp:hp};
      };
      s.autonomy!.policy.overrides={};
      for(const c of ROOM_PREFABS.find(r=>r.id==='cabin_4x4')!.cells)add(c.dx-2,c.dy-5,c.structure);
      add(-4,2,'solar_panel');add(-3,2,'battery');add(-2,1,'research_bench');add(2,1,'table');
      for(const tech of TECH_TREE)s.research.unlocked[tech.id]=true;
      s.batteryCharge=400;
      s.resources.wood=120;s.resources.steel=120;
      markGridDirty(s);activateAutopilot(s);
      check(milestoneDemand(s)==='ship_reactor','permitted reactor');
      stepSupplyJobs(s);
      check(s.supplyJobs?.trip?.kind==='stone'&&p.job.type==='mine'&&rock.designation==='mine'&&
        supplyReport(s).some(t=>t.includes('Stone')&&t.includes('short 30')),'one rock for the reactor');
      for(let i=0;i<300&&rock.natural!=='none';i++)stepSimulation(s,1/30);
      check(rock.natural==='none'&&s.resources.stone===27,'actual skilled yield and no invented second load');
    }
    for(const reason of ['mine off','manual mark','unsafe','out of bounds','zone','budget','stocked','revoke']){
      const {s,p,ore}=fixture();
      s.resources.steel=reason==='stocked'?30:0;
      activateAutopilot(s);
      if(reason==='mine off')p.priorities!.miner=0;
      if(reason==='manual mark')ore.designation='mine';
      if(reason==='unsafe')p.bleeding=.4;
      if(reason==='out of bounds')s.autonomy!.policy.radius=6;
      if(reason==='zone')ore.zone='grow';
      if(reason==='budget')s.living!.readiness={session:s.living!.sessions,steel:0,wood:0,next:0,marked:outfitLimits.veins};
      markGridDirty(s);
      stepSupplyJobs(s);
      if(reason==='revoke')stopAutopilot(s);
      check(!s.supplyJobs?.trip&&ore.designation===(reason==='manual mark'?'mine':'none'),'respects '+reason);
    }
    return {assertions,detail:'Order costs, protected reserves, timber and ore extraction, quarry handoff, reload, veto and shared mandate'};
  }finally{Math.random=prev}
}
