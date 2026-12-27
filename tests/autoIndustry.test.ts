import { markStoredWeapon } from '../src/game/autoEquip';
import { industryPaused, industryStatus, setIndustryPaused, stepAutoIndustry } from '../src/game/autoIndustry';
import { activateAutopilot, restoreAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { projectOnHold } from '../src/game/ai/projectWork';
import { withinArea } from '../src/game/ai/projectSites';
import { changeWorkGear, requestLayer, saveStraw } from '../src/game/character/wardrobe';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import { applyToolAtTile, stepSimulation, getAmbientTemperature, equipColonistWeapon } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Structure } from '../src/game/types';

function start(){
  return createInitialGameState('First Roof','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
}
function fixture() {
  const s=runWithClock({rng:10743,remainder:0,sequence:200},start);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  Object.assign(s,{groundItems:[],crashPods:[],nextEventAt:1e6,weather:{type:'clear',endsAt:1e6},
    season:'spring',gameTime:10,hour:9.5,speed:1});
  Object.assign(s.resources,{wood:95,steel:75,meal:20,raw_food:0});
  for(const t of s.tiles.flat())Object.assign(t,{terrain:'grass',natural:'none',zone:'none',structure:null,
    blueprint:null,fire:0,filth:0,designation:'none'});
  const {x,y}=s.landing!;
  const add=(dx:number,dy:number,type:Structure['type'])=>{
    const hp=STRUCTURES[type].maxHp;
    s.tiles[y+dy][x+dx].structure={type,hp,maxHp:hp};
  };
  add(0,0,'campfire');
  add(2,1,'table');
  for(const c of ROOM_PREFABS.find(p=>p.id==='dorm_3bed')!.cells)add(c.dx-2,c.dy-5,c.structure as Structure['type']);
  for(let j=0;j<4;j++)s.tiles[y+j][x+4].zone='grow';
  s.tiles[y+3][x-1].zone='stockpile';
  for(const [j,p] of s.pawns.entries()){
    Object.assign(p,{x:x+j+.5,y:y+.5,food:92,rest:96,joy:95,mentalBreakUntil:0,hp:p.maxHp,bleeding:0,
      job:{type:'idle',label:'Idle'},path:[],schedule:'standard'});
    p.roles={builder:j===0,miner:false,doctor:false,hauler:j===2,researcher:false,cook:false,grower:j===1};
    p.priorities={builder:j===0?1:0,miner:0,doctor:0,hauler:j===2?1:0,researcher:0,cook:0,grower:j===1?1:0};
  }
  saveStraw(s,2);markGridDirty(s);return s;
}
function roundTrip(s:GameState) {
  const data=JSON.parse(exportCurrentProgress(s));
  return migrateGameState({...data,tiles:decodeTiles(data.encodedTiles)});
}
function tick(s:GameState,seconds:number,done=()=>false){
  for(let i=0;i<seconds*30 && !done();i++)stepSimulation(s,1/30);
}
export function runAutoIndustryTests() {
  let assertions=0;
  const check=(ok:unknown,msg:string)=>{if(!ok)throw Error('Autonomous workshop · '+msg);assertions++;};
  const initial=fixture();
  function setup(activate=true){
    const s=structuredClone(initial);
    if(activate)activateAutopilot(s);
    s.autonomy!.nextCheck=1e6;
    markGridDirty(s);return s;
  }
  for(const hold of ['manual','ask','pause','steel','wood','fiber','food','danger','draft','gear','order','stockpile','job','no builder']) {
    const s=setup(hold!=='manual');
    const p=s.pawns[1];
    if(hold==='ask')s.autonomy!.policy.overrides.table='ask';
    if(hold==='pause')setIndustryPaused(s,true);
    if(hold==='steel')s.resources.steel=34;
    if(hold==='wood')s.autonomy!.policy.reserve=80;
    if(hold==='fiber')s.wardrobe!.fiber=1;
    if(hold==='food')s.resources.meal=2;
    if(hold==='danger')s.pawns[0].bleeding=1;
    if(hold==='draft')p.drafted=true;
    if(hold==='gear')p.gearLocked=true;
    if(hold==='order')requestLayer(s,p,'coat');
    if(hold==='stockpile')getColonyIndex(s).stockpileTiles[0].zonePolicy='paused';
    if(hold==='job')s.tiles[3][3].blueprint={structure:'table',progress:0,workRequired:4};
    if(hold==='no builder')s.pawns[0].priorities!.builder=0;
    const before=JSON.stringify(s.resources);
    markGridDirty(s);stepAutoIndustry(s);
    check(!s.autoIndustry?.site && JSON.stringify(s.resources)===before,hold+' was ignored');
  }
  {
    const s=setup();stepAutoIndustry(s);
    const site=s.autoIndustry?.site;
    check(site && withinArea(s,site,16),'no suitable site · '+industryStatus(s));
    const t=s.tiles[site!.y][site!.x];
    check(t.blueprint?.structure==='sewing_table' && t.zone==='none' && !t.zonePolicy &&
      !t.structure && t.natural==='none','claimed another order');
    check(s.resources.wood===77 && s.resources.steel===70,'blueprint price');
    s.gameTime+=2;stepAutoIndustry(s);
    check(getColonyIndex(s).blueprints.length===1 && s.resources.wood===77,'paid twice');
    setIndustryPaused(s,true);
    check(industryPaused(s) && projectOnHold(s,t),'manual pause not honored');
    const copy=roundTrip(s),q=copy.tiles[site!.y][site!.x];
    check(industryPaused(copy) && projectOnHold(copy,q),'pause lost on reload');
    restoreAutopilot(copy);setIndustryPaused(copy,false);
    check(!projectOnHold(copy,q),'renewal did not resume paid work');
    copy.pawns[0].downed=true;
    check(projectOnHold(copy,q),'construction continued during rescue');
    copy.pawns[0].downed=false;
    stopAutopilot(copy);check(projectOnHold(copy,q),'mandate expired');
    check(applyToolAtTile(s,t.x,t.y,{category:'orders',action:'cancel'}),'cancel failed');
    setIndustryPaused(s,false);s.gameTime+=3;stepAutoIndustry(s);
    check(!t.blueprint && !getColonyIndex(s).blueprints.length && industryStatus(s).includes('cancelled'),'rebought cancelled bench');
  }
  {
    const s=setup();
    tick(s,30,()=>s.pawns.some(p=>p.job.tailoring?.automatic));
    const maker=s.pawns.find(p=>p.job.tailoring?.automatic);
    check(s.autoIndustry?.site?.ready && maker,'no real tailoring assignment · '+industryStatus(s));
    const work=maker!.job.tailoring!;
    check(work.pattern==='gloves' && work.person===s.pawns[1].id,'wrong wearer');
    const t=s.tiles[maker!.job.targetY!][maker!.job.targetX!];
    check(t.structure?.type==='sewing_table','wrong station');
    setIndustryPaused(s,true);
    check(!maker!.job.tailoring && !s.pawns[1].sewingRequest,'automatic job became a manual order');
    setIndustryPaused(s,false);
    tick(s,40,()=>!!s.pawns[1].workGear);
    check(s.pawns[1].workGear?.kind==='gloves' && s.stockDelivery?.last?.includes('delivered'),
      'gear was not delivered · '+industryStatus(s)+' / '+s.stockDelivery?.last);
    check(s.wardrobe?.fiber===0 && !s.wardrobe?.cloth && s.wardrobe?.serial===1,'fiber debit');
    const loaded=roundTrip(s);
    check(loaded.pawns[1].workGear?.kind==='gloves' && loaded.autoIndustry?.site?.ready,'completed order reload');
  }
  function kitFixture(){
    const s=setup();
    s.wardrobe!.fiber=0;
    for(const p of s.pawns)p.weapon='knife';
    s.pawns[1].weapon='fists';
    s.weaponStash={rifle:1};
    return s;
  }
  {
    const s=kitFixture(),p=s.pawns[1],t=getColonyIndex(s).stockpileTiles[0];
    stepAutoIndustry(s);
    check(p.job.pickup?.id==='rifle' && p.path.length && p.weapon==='fists' && s.weaponStash?.rifle===1,'premature weapon debit');
    const copy=roundTrip(s);
    stepAutoIndustry(copy);
    check(copy.weaponStash?.rifle===1 && !copy.pawns.some(c=>c.job.pickup),'unauthorized reload');
    tick(s,8,()=>p.weapon==='rifle');
    check(p.weapon==='rifle' && !s.weaponStash?.rifle && Math.floor(p.x)===t.x && Math.floor(p.y)===t.y,'rifle did not travel');
    check(s.pawns[0].weapon==='knife' && s.pawns[2].weapon==='knife','swapped a manual weapon');
    check(s.living?.events.some(e=>e.action==='equip' && e.actor===p.id && e.decision),'missing outfit receipt');
  }
  {
    const s=kitFixture(),p=s.pawns[0];
    check(equipColonistWeapon(s,p.id,'fists') && p.storedWeapon,'player put weapon away');
    const loaded=roundTrip(s);restoreAutopilot(loaded);
    stepAutoIndustry(loaded);
    check(!loaded.pawns[0].job.pickup && loaded.pawns[0].weapon==='fists' && loaded.pawns[0].storedWeapon,
      'forgot manual choice after reload');
    check(equipColonistWeapon(loaded,p.id,'knife') && !loaded.pawns[0].storedWeapon,'manual loadout did not resume');
  }
  for(const hold of ['danger','lock','cancel','taken','paused','takeover','manual','minor']){
    const s=kitFixture(),p=s.pawns[1],t=getColonyIndex(s).stockpileTiles[0];
    stepAutoIndustry(s);
    if(hold==='lock')p.gearLocked=true;
    if(hold==='danger')s.pawns[2].bleeding=2;
    if(hold==='cancel')setIndustryPaused(s,true);
    if(hold==='taken')s.weaponStash!.rifle=0;
    if(hold==='paused')t.zonePolicy='paused';
    if(hold==='takeover')stopAutopilot(s);
    if(hold==='manual')markStoredWeapon(p);
    if(hold==='minor')p.age=12;
    stepAutoIndustry(s);
    check(!p.job.pickup && p.weapon==='fists' && s.weaponStash?.rifle===(hold==='taken'?0:1),'stale pickup '+hold);
  }
  for(const kind of ['vest','mining','coat','gloves'] as const){
    const s=kitFixture(),p=s.pawns[1],w=s.wardrobe!;
    s.weaponStash={};
    const id='kit-'+kind,item={id,madeFor:p.id,maker:'test'};
    if(kind==='coat') w.shelf=[{...item,tint:'#bb8844',condition:94}];
    else w.tools=[{...item,kind}];
    if(kind==='mining'){p.roles.miner=true;p.priorities!.miner=2;}
    stepAutoIndustry(s);
    check(p.job.pickup?.id===id && !p.worn && !p.workGear,'did not plan '+kind+' at '+getAmbientTemperature(s));
    tick(s,8,()=>!!(p.workGear||p.worn));
    const fitted=s.pawns[1];
    check((kind==='coat'?fitted.worn?.id:fitted.workGear?.id)===id && !w.shelf.length && !w.tools?.length,'missing '+kind);
    if(kind==='gloves')check(changeWorkGear(s,p) && p.gearLocked,'manual storage was not honored');
  }
  {
    const s=kitFixture(),p=s.pawns[1];
    s.weaponStash={};
    const gear={id:'in-transit',maker:p.id,madeFor:p.id,kind:'gloves' as const};
    s.stockDelivery={items:[{id:'parcel-1',name:'Field gloves',gear,x:1,y:1}],serial:1};
    stepAutoIndustry(s);
    check(!p.workGear && !p.job.pickup,'collected goods not yet delivered');
    s.wardrobe!.tools=[{...gear,id:'held',madeFor:s.pawns[0].id}];
    s.stockDelivery.items=[];
    s.gameTime+=2;stepAutoIndustry(s);
    check(!p.job.pickup&&!p.workGear,'took a named item from another resident');
  }
  return {assertions,detail:'Autopilot budgets, claims, stale orders, player veto, takeover, real sewing table, fiber, stockpile pickups, clothing, armor and weapons'};
}
