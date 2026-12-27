import {markGridDirty} from '../src/game/colonyIndex';
import {stepSimulation} from '../src/game/engine';
import {createInitialGameState,generateStartingCrew} from '../src/game/mapGen';
import {decodeTiles, exportCurrentProgress, migrateGameState} from '../src/game/storage';
import {saveStraw} from '../src/game/character/wardrobe';
import {cancelBatch,placeBatch,workshop,useTools,workshopChoice,stepBatch} from '../src/game/ai/workshop';

export function runProductionTests(){
 let assertions=0;
 function check(ok:unknown,why:string){if(!ok)throw Error('Industry: '+why);assertions++}
 let s=createInitialGameState('District','temperate','chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true,false);
 s.pawns=s.pawns.filter(p=>p.faction==='colony').slice(0,1);
 s.groundItems=[];s.crashPods=[];s.nextEventAt=99999;s.speed=1;s.hour=8;
 for(const row of s.tiles)for(const t of row)Object.assign(t,{terrain:'grass',natural:'none',zone:'none',structure:null,blueprint:null,designation:'none',fire:0});
 const worker=s.pawns[0];
 Object.assign(worker,{x:18.5,y:15.5,food:99,rest:97,joy:94,social:93,path:[],job:{type:'idle',label:'Idle'}});
 for (const role of ['builder','cook','doctor'] as const){worker.roles[role]=true;worker.priorities![role]=1}
 Object.assign(s.resources,{wood:80,steel:20,meal:14,raw_food:3,medicine:0});
 check(!placeBatch(s,'flour'),'mill required');
 for(const [i,type] of (['mill','forge','herb_bench'] as const).entries()){
   s.tiles[15][14+5*i].structure={type,hp:120,maxHp:120};
 }
 markGridDirty(s);
 check(!placeBatch(s,'picks'),'tech required');
 check(placeBatch(s,'flour'),'queue flour');
 check(s.resources.raw_food===3,'no debit on order');
 check(!placeBatch(s,'bread'),'flour required');
 function run(){for(let i=0;i<900&&workshop(s).orders.length;i++)stepSimulation(s,1/30)}
 run();
 check(s.resources.raw_food===0&&workshop(s).flour===2,'actual mill worker produces flour · '+JSON.stringify([worker.job,workshop(s)]));
 check(placeBatch(s,'bread'),'bread queued');
 const d=JSON.parse(exportCurrentProgress(s));d.tiles=decodeTiles(d.encodedTiles);s=migrateGameState(d);
 run();
 check(workshop(s).flour===0&&s.resources.meal===17&&s.resources.wood===79,'bread survives reload and paid once');
 check(placeBatch(s,'tools'),'ordered');
 const id=workshop(s).orders[0].id;
 check(cancelBatch(s,id)&&!cancelBatch(s,id)&&s.resources.steel===20,'cancel once');
 s.research.unlocked.metallurgy=true;
 check(placeBatch(s,'picks'),'new tech');
 for(let i=0;i<4;i++)saveStraw(s);
 check(placeBatch(s,'dressing'),'fiber');
 run();
 check(workshop(s).picks===24&&s.resources.steel===15,'steel used once');
 check(s.wardrobe?.fiber===0&&s.resources.medicine===1,'dressing');
 check(Math.abs(useTools(s,'picks',24)-1.4)<1e-9&&useTools(s,'picks',1)===1,'mining use exhausted');
 const p=s.pawns[0];p.job={type:'idle',label:'Idle'};p.path=[];
 check(placeBatch(s,'tools')&&workshopChoice(s,p)?.apply(),'tools started');
 s.resources.steel=0;
 stepBatch(s,p,30,1);
 check(workshop(s).tools===0&&workshop(s).orders.length===1&&s.resources.steel===0,'resource taken on walk');
 return {assertions,detail:'Real worker trips, grain to bread, medicine, tools, starvation of resources, save and cancel'};
}
