import { markGridDirty } from '../src/game/colonyIndex';
import { cancelShipLaunch, getColonyPower, launchStatus, migrationBlock,
  startEchoWorldMigration, startShipLaunch, stepSimulation, veteranBlock } from '../src/game/engine';
import { createInitialGameState,generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { saveCopy,loadSaveSlot,deleteSaveSlot } from '../src/game/storage';
import type { GameState,Pawn } from '../src/game/types';

function launchFixture() {
  const s=runWithClock({rng:345684,sequence:1000,remainder:0},()=>createInitialGameState('Last light','temperate',
    'chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true,false,240841));
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.gameTime=13*120+5;s.day=14;s.hour=8.5;s.speed=1;s.nextEventAt=1e6;
  s.weather={type:'clear',endsAt:1e6};s.crashPods=[];
  s.autonomy!.policy.mode='manual';
  for(const t of s.tiles.flat())Object.assign(t,{natural:'none',zone:'none',designation:'none',
    structure:null,blueprint:null,terrain:'grass',fire:0});
  s.tiles[16][24].structure={type:'ship_reactor',hp:450,maxHp:450};
  s.tiles[16][25].structure={type:'ship_beam',hp:320,maxHp:320};
  s.tiles[16][26].structure={type:'ship_beam',hp:320,maxHp:320};
  s.tiles[16][27].structure={type:'ship_ai_core',hp:300,maxHp:300};
  s.tiles[15][25].structure={type:'ship_engine',hp:360,maxHp:360};
  s.tiles[17][25].structure={type:'ship_engine',hp:360,maxHp:360};
  s.tiles[15][26].structure={type:'ship_casket',hp:280,maxHp:280};
  s.tiles[17][26].structure={type:'ship_casket',hp:280,maxHp:280};
  s.tiles[15][27].structure={type:'ship_casket',hp:280,maxHp:280};
  s.tiles[16][20].structure={type:'solar_panel',hp:130,maxHp:130};
  for(const [i,p] of s.pawns.entries())Object.assign(p,{x:23.5-i,y:16.5,drafted:true,path:[],
    job:{type:'idle',label:'Idle'},bleeding:0,hp:p.maxHp,downed:false,dead:false,mentalBreakUntil:0});
  markGridDirty(s);
  return s;
}
function almostReady() {
  const s=launchFixture();
  if(!startShipLaunch(s))throw Error('Reactor fixture');
  s.shipLaunch.wavesSpawned=3;s.shipLaunch.progress=99.99;
  return s;
}
function attacker(s:GameState,x:number,y:number) {
  const p:Pawn={...structuredClone(s.pawns[0]),id:'attack-'+s.pawns.length,x:x+.5,y:y+.5,
    faction:'raider',job:{type:'attack',label:'Attack'},drafted:false,weapon:'club'};
  s.pawns.push(p);return p;
}
function reload(s:GameState) {
  const saved=saveCopy(s);if(!saved.result.ok)throw Error('Final save');
  try {return loadSaveSlot(saved.copy.colonyId!)!;}
  finally{deleteSaveSlot(saved.copy.colonyId!);}
}
export function runEndgameTests() {
  let assertions=0;
  const check=(value:unknown,label:string)=>{if(!value)throw Error('Endgame · '+label);assertions++;};
  const tick=(s:GameState)=>stepSimulation(s,1/30);
  {
    const s=launchFixture(),p=s.pawns[0];
    s.pawns.forEach(q=>q.awayOnExpeditionId='signal-404');
    check(!startShipLaunch(s),'ignition without defenders');
    p.awayOnExpeditionId=null;
    check(startShipLaunch(s) && !startShipLaunch(s) && getColonyPower(s).demand===200,'ignition must commit once');
    const h=attacker(s,20,13);
    check(cancelShipLaunch(s) && !cancelShipLaunch(s) && !s.shipLaunch.active && s.shipLaunch.progress===0 &&
      s.pawns.includes(h) && !h.dead && !getColonyPower(s).demand,'retreat erased attackers or retained demand');
  }
  {
    const s=almostReady();
    s.pawns.forEach(p=>p.awayOnExpeditionId='signal-404');
    for(let i=0;i<24;i++)attacker(s,3+i,1);
    tick(s);
    check(!s.victory && s.shipLaunch.active && !launchStatus(s).crew.length,'Signal 404 ghost win');
  }
  for(const hold of ['no waves','wall','raider','fire','power','flare','downed','away','empty','unbuilt'] as const) {
    const s=almostReady(),p=s.pawns[0];
    if(hold==='no waves')s.shipLaunch.wavesSpawned=0;
    if(hold==='wall')p.x=15.5;
    if(hold==='raider')attacker(s,1,1);
    if(hold==='fire')s.tiles[16][24].fire=1;
    if(hold==='power')s.tiles[16][20].structure=null;
    if(hold==='flare')s.weather.type='solar_flare';
    if(hold==='downed')p.downed=true;
    if(hold==='away')s.pawns[1].awayOnExpeditionId='field';
    if(hold==='empty')s.pawns.forEach(q=>q.dead=true);
    if(hold==='unbuilt')s.tiles[16][24].structure=null;
    markGridDirty(s);tick(s);
    check(!s.victory,hold+' should hold launch');
    if(hold==='unbuilt'||hold==='empty')check(!s.shipLaunch.active,hold+' should end launch');
  }
  {
    const s=almostReady(),p=s.pawns[0];
    attacker(s,1,1);
    for(const [x,y] of [[1,0],[0,1],[1,2],[2,1],[2,2],[0,0],[2,0],[0,2]])
      s.tiles[y][x].structure={type:'stone_wall',hp:300,maxHp:300};
    markGridDirty(s);
    tick(s);
    check(s.victory && !s.gameOver && s.speed===0 && s.pauseReason==='victory' &&
      !s.shipLaunch.active && s.shipLaunch.progress===100,'unreachable edge enemy prevented valid launch');
    const time=s.gameTime;
    tick(s);
    check(time===s.gameTime && !startShipLaunch(s) && !cancelShipLaunch(s),'repeated epilogue');
    check(!veteranBlock(s,p) && veteranBlock(s,s.pawns[1])==='Stayed behind','passenger roster');
    const loaded=reload(s);
    check(loaded.victory && !loaded.shipLaunch.active,'lost epilogue on reload');
    const branch=startEchoWorldMigration(loaded,'Second light',[p.id]);
    check(branch!==loaded && !branch.victory && loaded.victory && branch.echoColonies?.at(-1)?.population===2,
      'Echo migration changed result or duplicated boarding crew');
  }
  {
    const s=launchFixture(),p=s.pawns[0];
    const attempt=(ids=[p.id])=>startEchoWorldMigration(s,'New camp',ids);
    check(attempt([])===s && attempt(['missing'])===s && attempt([p.id,p.id])===s,'invalid roster created a fresh party');
    p.hp=4;check(attempt()===s,'free evacuation of a critical patient');
    p.hp=p.maxHp;p.downed=true;check(attempt()===s,'downed veteran');
    p.downed=false;p.awayOnExpeditionId='trip';
    check(attempt()===s && !!migrationBlock(s,[s.pawns[1].id]),'away roster or unresolved cargo');
    p.awayOnExpeditionId=null;
    const healthy=attempt();
    p.hp-=25;p.bleeding=.5;
    const hurt=attempt();
    check(hurt!==s && hurt.pawns.find(q=>q.id===p.id)?.hp===p.maxHp && p.hp===p.maxHp-25 &&
      hurt.resources.medicine===healthy.resources.medicine-1,'arrival care was free or altered source');
  }
  return {assertions,detail:'Day 14, 24 raiders and no crew, blocked or clear boarding corridors, retreat, frozen result, paid care and Echo roster'};
}
