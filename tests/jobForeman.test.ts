import { foremanReport, stepForeman } from '../src/game/ai/jobForeman';
import { startHandsFree } from '../src/game/ai/living';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { cancelWeaponOrder, queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import { requestLayer } from '../src/game/character/wardrobe';
import { markGridDirty } from '../src/game/colonyIndex';
import { applyToolBatch, stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState } from '../src/game/types';

function make(auto=true){
  const s=createInitialGameState('Orders','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false,814);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  Object.assign(s,{gameTime:133,hour:9,day:2,speed:1,nextEventAt:1e6,groundItems:[],crashPods:[],weaponStash:{}});
  Object.assign(s.resources,{wood:150,meal:40,raw_food:30,steel:80});
  s.weather.type='clear';s.autonomy!.nextCheck=1e6;
  for(const t of s.tiles.flat())Object.assign(t,{terrain:'grass',structure:null,natural:'none',fire:0,
    designation:'none',blueprint:null,zone:'none'});
  for(const [i,p] of s.pawns.entries()){
    Object.assign(p,{x:15.5+i,y:14.5,hp:p.maxHp,drafted:false,food:95,rest:95,joy:95,mentalBreakUntil:0,
      path:[],job:{type:'idle',label:'Idle'},carrying:null,bleeding:0,schedule:'standard'});
    p.roles.builder=true;p.priorities!.builder=4;p.skills.construction=[3,12,18][i];delete p.aim;
  }
  s.pawns[2].priorities!.builder=0;
  s.tiles[14][26].structure={type:'forge',hp:90,maxHp:90};
  markGridDirty(s);
  if(auto)startHandsFree(s);
  return s;
}
function tick(s:GameState,n:number){for(let i=0;i<n*30;++i)stepSimulation(s,1/30)}
export function runJobForemanTests(){
  let assertions=0;
  function check(ok:unknown,why:string){if(!ok)throw Error('Foreman · '+why);assertions++}
  {
    const s=make(),[first,skilled,disabled]=s.pawns;
    check(queueWeapon(s,'knife',true)&&queueWeapon(s,'club'),'real orders accepted');
    const before=JSON.stringify(s),rows=foremanReport(s);
    check(before===JSON.stringify(s)&&rows[0].worker===skilled.name&&rows[0].x===26&&rows[0].skill===12&&
      rows[1].status==='waiting','read-only preview and FIFO');
    chooseUtilityJob(s,first,19,false);
    check(skilled.job.type==='craft_weapon'&&skilled.job.targetX===26&&skilled.path.length>0&&
      disabled.job.type==='idle','first actor yields to stronger enabled builder');
    check(skilled.x===16.5&&s.resources.steel===80&&weaponQueue(s)[0].work===0,'real journey before payment');
    tick(s,1);
    check(skilled.x>16.5&&skilled.x<25&&weaponQueue(s)[0].work===0,'walking to actual forge');
    tick(s,15);
    check(!weaponQueue(s).some(o=>o.id===1)&&s.resources.steel===68&&
      s.living?.events.some(e=>e.plan==='bench-1'&&e.actor===skilled.id&&e.kind==='effect'),'physical completion and one debit');
  }
  {
    const s=make(),[a,b]=s.pawns;
    b.job={type:'move',label:'Go here',targetX:9,targetY:5};
    a.drafted=true;
    queueWeapon(s,'club');
    stepForeman(s);
    check(b.job.type==='move'&&a.job.type==='idle'&&!foremanReport(s)[0].worker,'manual move and combat protected');
    a.drafted=false;a.food=7;
    s.gameTime+=1;stepForeman(s);
    check(a.job.type==='idle','eat before crafting');
    a.food=85;b.bleeding=2;
    s.gameTime+=1;stepForeman(s);
    check(a.job.type==='idle'&&foremanReport(s)[0].reason.includes('Medical'),'care beats player queue');
    b.bleeding=0;
    s.gameTime+=1;stepForeman(s);
    check(a.job.type==='craft_weapon','lower skill fallback during movement');
    check(cancelWeaponOrder(s,1)&&!foremanReport(s).length&&!a.path.length,'cancellation removes claim');
  }
  {
    const s=make(false);queueWeapon(s,'knife');stepForeman(s);
    check(s.pawns.every(p=>p.job.type==='idle')&&!foremanReport(s)[0].worker,'no takeover in manual');
    startHandsFree(s);
    for(const [x,y] of [[25,14],[27,14],[26,13],[26,15]])
      s.tiles[y][x].structure={type:'wood_wall',hp:100,maxHp:100};
    s.tiles[14][26].structure={type:'table',hp:100,maxHp:100};
    markGridDirty(s);stepForeman(s);
    check(!s.pawns.some(p=>p.job.type==='craft_weapon')&&foremanReport(s)[0].reason.includes('route'),'sealed bench explained');
  }
  {
    const s=make(),[hungry,maker]=s.pawns;
    s.tiles[14][26].structure={type:'table',hp:85,maxHp:85};markGridDirty(s);
    hungry.food=10;maker.aim={guided:true,skill:'construction',level:13,until:0};
    queueWeapon(s,'knife');stepForeman(s);
    check(maker.job.type==='craft_weapon','a learning goal is not a work ban');
    chooseUtilityJob(s,hungry,19,false);
    check(hungry.job.type==='eat'&&hungry.job.targetX!==26&&maker.job.type==='craft_weapon',
      'urgent meal does not displace an occupied bench');
  }
  {
    const s=make(),[a,b]=s.pawns;
    const target=s.tiles[14][23];
    applyToolBatch(s,[{x:18,y:14}],{category:'build',structure:'bed'});
    applyToolBatch(s,[target],{category:'build',structure:'table'},true);
    check(foremanReport(s).length===1&&target.blueprint?.playerOrder&&!s.tiles[14][18].blueprint?.playerOrder,'manual source only');
    const save=JSON.parse(exportCurrentProgress(s));
    const restored=migrateGameState({...save,tiles:decodeTiles(save.encodedTiles)});
    check(restored.tiles[14][23].blueprint?.playerOrder&&!foremanReport(restored)[0].worker,'save preserves source without mandate');
    stepForeman(s);
    check(b.job.type==='build'&&b.job.targetX===23&&a.job.type==='idle','explicit order before nearer routine work');
    const paid=s.resources.wood;
    tick(s,15);
    check(target.structure?.type==='table'&&!target.blueprint&&paid===s.resources.wood,'paid construction never double debited');
  }
  {
    const s=make(),[wearer,maker]=s.pawns;
    s.pawns[2].roles.grower=false;s.pawns[2].roles.hauler=false;
    s.tiles[15][21].structure={type:'sewing_table',hp:90,maxHp:90};
    s.research.unlocked.weaving=true;
    s.wardrobe={version:1,fiber:0,cloth:4,serial:0,shelf:[]};markGridDirty(s);
    check(requestLayer(s,wearer,'vest'),'vest ordered');
    stepForeman(s);
    check(maker.job.type==='tailor'&&maker.job.tailoring?.person===wearer.id&&maker.job.targetX===21&&
      foremanReport(s)[0].workerId===maker.id,'protective order at actual sewing station');
  }
  return {assertions,detail:'Named priority assignments, real work, safe fallback, stock and cancellation'};
}
