import {activateAutopilot,restoreAutopilot,stopAutopilot} from '../src/game/ai/autopilot';
import {newAutonomy} from '../src/game/ai/planTypes';
import {planAction,setPolicy,stepProjects} from '../src/game/ai/projects';
import {findSites,accessibleDorm} from '../src/game/ai/projectSites';
import {getColonyIndex,markGridDirty} from '../src/game/colonyIndex';
import {applyToolAtTile,stepSimulation} from '../src/game/engine';
import {createInitialGameState,generateStartingCrew} from '../src/game/mapGen';
import {decodeTiles,exportCurrentProgress,migrateGameState} from '../src/game/storage';
import type {GameState} from '../src/game/types';

// A crowded settlement with a single possible plot. Paving, the existing
// field and stores are all player land. The only spare plot is wooded.
function camp(crew=1){
  const s=createInitialGameState('Narrow shore','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false,490007);
  const {x,y}=s.landing!;
  Object.assign(s,{day:49,hour:10,gameTime:5820,speed:1,groundItems:[],crashPods:[],nextEventAt:99999,
    weather:{type:'clear',endsAt:99999},autonomy:newAutonomy('manual')});
  s.pawns=s.pawns.filter(p=>p.faction==='colony').slice(0,crew);
  for(const p of s.pawns){
    Object.assign(p,{x:x+.5,y:y+.5,food:95,rest:97,joy:92,hp:p.maxHp,bleeding:0,job:{type:'idle',label:'Idle'},path:[]});
    p.roles.builder=p.roles.grower=true;
    p.priorities!.builder=p.priorities!.grower=1;
  }
  Object.assign(s.resources,{wood:600,meal:40,raw_food:40,steel:200});
  for(const row of s.tiles)for(const t of row) Object.assign(t,{
    terrain:'wood_floor',natural:'none',designation:'none',zone:'none',structure:null,
    blueprint:null,fire:0,zonePolicy:undefined,
  });
  s.tiles[y][x].structure={type:'campfire',hp:100,maxHp:100};
  s.tiles[y][x-1].zone='stockpile';
  s.tiles[y+1][x-1].zone='grow';
  const width=crew===1?4:5;
  for(let i=x+4;i<x+4+width;i++)for(let j=y-3;j<=y;j++)s.tiles[j][i].terrain='grass';
  const a=s.tiles[y-3][x+4],b=s.tiles[y-2][x+5],c=s.tiles[y][x+4];
  a.natural=b.natural='tree';a.naturalHp=b.naturalHp=30;
  c.natural='berry_bush';c.cropGrowth=1;
  markGridDirty(s);
  return {s,a,b,c,site:{x:x+4,y:y-3}};
}
const plan=(s:GameState)=>s.autonomy!.projects.find(p=>p.goal==='dorm')!;
function advance(s:GameState,seconds:number){
  for(let n=0;n<seconds*30;n++)stepSimulation(s,1/30);
}
function begin(s:GameState){activateAutopilot(s);stepProjects(s)}
export function runHousingRecoveryTests(){
  let assertions=0;
  function check(ok:unknown,why:string){if(!ok)throw Error('Housing recovery: '+why);assertions++}
  const prev=Math.random;
  let seed=49007;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  try{
    for(const n of [1,3]){
      const {s,a,b,c,site}=camp(n);
      check(!findSites(s,n===1?'cabin':'dorm',16).length,'no vacant plot');
      begin(s);
      const p=plan(s);
      check(p?.status==='gathering' && p.clearance?.plots.length===3 && p.marked.length===2 &&
        a.designation==='chop'&&b.designation==='chop','only two trees marked');
      check(!p.paid&&s.resources.wood===600 && !a.blueprint && !c.blueprint,'no payment before clearance');
      for(let i=0;i<900&&!p.paid;i++)stepSimulation(s,1/30);
      check(p.paid&&a.natural==='none'&&b.natural==='none'&&c.natural==='berry_bush'&&c.blueprint,
        'requote after both real tree payouts and bush still present before construction');
      check(s.autonomy!.log.some(msg=>msg.includes('Trees cleared')) && !p.clearance && !p.marked.length,'fresh quote and no stale marks');
      advance(s,78);
      check(accessibleDorm(s,site,n===1?'cabin':undefined) && getColonyIndex(s).shelteredBeds===n &&
        c.natural==='none' && c.structure?.type==='wood_wall','sheltered and accessible after real work');
      check(getColonyIndex(s).stockpileTiles.length===1 && s.tiles[s.landing!.y+1][s.landing!.x-1].zone==='grow','player land preserved');
    }
    for(const condition of ['manual','ask','timber','small','stock','farm','cleared','danger','veto','blocked door']){
      const {s,a,site}=camp();
      if(condition==='ask')s.autonomy!.policy.overrides.dorm='ask';
      if(condition==='timber')s.autonomy!.policy.overrides.wood='manual';
      if(condition==='small')s.autonomy!.policy.radius=6;
      if(condition==='stock')a.zone='stockpile';
      if(condition==='farm')a.zone='grow';
      if(condition==='cleared')a.zonePolicy='cleared';
      if(condition==='danger')a.fire=50;
      if(condition==='veto')s.autonomy!.withdrawn={dorm:true};
      if(condition==='blocked door')s.tiles[site.y+4][site.x+1].terrain='water';
      markGridDirty(s);
      if(condition==='manual')stepProjects(s);else begin(s);
      check(!getColonyIndex(s).designations.chop.length && !plan(s)?.paid && !a.blueprint,'honors '+condition);
    }
    for(const action of ['cancel','timber','stop','shrink','veto','stock']){
      const {s,a,b}=camp();begin(s);
      const p=plan(s);
      if(action==='cancel')planAction(s,p.id,p.version,'cancel');
      if(action==='timber')applyToolAtTile(s,a.x,a.y,{category:'orders',action:'cancel'},true,true);
      if(action==='stop')stopAutopilot(s);
      if(action==='shrink')setPolicy(s,{radius:6});
      if(action==='veto')setPolicy(s,{overrides:{wood:'manual'}});
      if(action==='stock'){a.zone='stockpile';markGridDirty(s)}
      advance(s,8);
      check(a.natural==='tree'&&b.natural==='tree'&&a.designation==='none'&&b.designation==='none'&&!p.paid,'release after '+action);
    }
    {
      const {s,site}=camp();begin(s);
      const raw=JSON.parse(exportCurrentProgress(s));
      const restored=migrateGameState({...raw,tiles:decodeTiles(raw.encodedTiles)});
      restoreAutopilot(restored);
      advance(restored,100);
      check(accessibleDorm(restored,site,'cabin')&&getColonyIndex(restored).shelteredBeds===1,'revalidated save makes one cabin');
    }
    return {assertions,detail:'Crowded shore, real tree work, berry removal during construction, two housing sizes, safety, protected land, cancellation and save'};
  }finally{Math.random=prev}
}
