import { markGridDirty } from '../src/game/colonyIndex';
import { stepSimulation,useFieldMedkit } from '../src/game/engine';
import { createInitialGameState,generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot,loadSaveSlot,saveCopy } from '../src/game/storage';
import { requestMedicalRest,stepInfirmary,woundTriage } from '../src/game/world/infirmary';
import type { GameState } from '../src/game/types';

function setup() {
  const s=runWithClock({rng:91712,sequence:1e7,remainder:0},()=>createInitialGameState('Wound watch','temperate',
    'chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true,false));
  s.speed=1;
  s.nextEventAt=1e6;
  s.autonomy!.policy.mode='manual';
  s.resources.medicine=4;
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  const p=s.pawns[0];
  p.food=p.rest=80;
  p.hp=p.maxHp-25;
  p.job={type:'idle',label:'Available'};
  p.path=[];
  const part=p.bodyParts!.left_leg;
  Object.assign(part,{hp:Math.round(part.maxHp*.18),status:'critical',treated:false,bleeding:.25});
  return s;
}

function hour(s:GameState,n:number) {
  s.gameTime=(n-7.5)*5;
  s.day=1+Math.floor(n/24);
  s.hour=n%24;
  stepInfirmary(s);
}
function reload(s:GameState) {
  const copy=saveCopy(s);
  if(!copy.result.ok)throw Error('Could not save infirmary');
  try {
    const state=loadSaveSlot(copy.copy.colonyId!);
    if(!state)throw Error('Could not reload infirmary');
    return state;
  } finally {deleteSaveSlot(copy.copy.colonyId!);}
}
function bed(s:GameState) {
  const p=s.pawns[0],t=s.tiles[Math.floor(p.y)][Math.floor(p.x)];
  t.natural='none';
  t.terrain='grass';
  t.structure={type:'med_bed',hp:80,maxHp:80};
  p.x=t.x+.5;
  p.y=t.y+.5;
  markGridDirty(s);
  return t;
}

export function runInfirmaryTests() {
  let assertions=0;
  const check=(test:unknown,msg:string)=>{if(!test)throw Error('Infirmary · '+msg);assertions++;};
  {
    const s=setup();
    for (const partial of [{version:1},{version:1,wounds:{}},{version:1,hour:3,wounds:[null],notes:[]},
      {version:1,hour:4,wounds:[],notes:[{}]}]) {
      s.infirmary=partial as unknown as GameState['infirmary'];
      const before=JSON.stringify(s.infirmary);
      check(woundTriage(s)[0].wounds.length===1 && JSON.stringify(s.infirmary)===before,'broken chart view');
      stepInfirmary(s);
      check(s.infirmary?.wounds[0].exposure===16 && !s.infirmary.notes.length && s.resources.medicine===4,
        'broken chart recovered without spending');
    }
  }
  {
    let s=setup();
    const old=JSON.stringify(s);
    check(woundTriage(s)[0].wounds[0].open && old===JSON.stringify(s),'read-only panel on legacy save');
    for(let i=8;i<=10;i++)hour(s,i);
    check(s.infirmary!.wounds[0].exposure===48 && !s.pawns[0].bodyParts!.left_leg.infected,'delayed contamination');
    s=reload(s);
    const p=s.pawns[0],part=p.bodyParts!.left_leg;
    const hp=p.hp;
    stepInfirmary(s);
    check(s.infirmary!.wounds[0].exposure===48,'duplicate progress on reload');
    hour(s,11);
    check(part.infected && s.infirmary!.wounds[0].severity===20,'infection threshold');
    const saved=JSON.stringify(s.infirmary);
    stepInfirmary(s);
    check(JSON.stringify(s.infirmary)===saved,'same hour applied twice');
    p.illness={name:'Seasonal fever',severity:.2,immunity:.35};
    const illness=JSON.stringify(p.illness),startRest=p.rest;
    hour(s,12);
    check(s.infirmary!.wounds[0].immunity>0 && p.rest===startRest-1,'immunity and fatigue');
    for(let i=13;i<=19;i++)hour(s,i);
    check(!part.infected && part.scarred && p.scars?.length===1,'untreated scar');
    check(p.thoughts.some(t=>t.id==='wound_fever' && t.moodDelta===-6 && t.expiresAt>s.gameTime),'time-limited pain');
    check(!p.dead && hp===p.hp && JSON.stringify(p.illness)===illness && s.resources.medicine===4,'no HP drain, illness overwrite or auto-spend');
    const after=p.rest;
    for(let i=20;i<=48;i++)hour(s,i);
    check(p.scars!.length===1 && p.rest===after,'repeat scar for same open injury');
    part.status='healthy';part.treated=true;
    hour(s,49);
    check(!s.infirmary!.wounds.length && part.scarred,'closed record and permanent scar');
  }
  {
    const s=setup(),p=s.pawns[0],part=p.bodyParts!.left_leg;
    for(let i=8;i<=11;i++)hour(s,i);
    s.speed=0;s.pauseReason='manual';
    check(!useFieldMedkit(s,p.id) && s.resources.medicine===4,'unsafe pause spent medicine');
    s.pauseReason='modal';
    check(useFieldMedkit(s,p.id) && part.treated && part.bleeding===0,'real field treatment');
    check(!useFieldMedkit(s,p.id) && s.resources.medicine===3,'duplicate field kit');
    check(part.infected,'instant cure');
    for(let i=12;i<=15;i++)hour(s,i);
    check(!part.infected && !part.scarred && s.infirmary!.notes.some(t=>t.includes('Immunity won')),'treatment must accelerate recovery');
    check(s.speed===0 && s.resources.medicine===3,'no extra treatment or implicit resume');
  }
  {
    const s=setup(),p=s.pawns[0];
    const t=bed(s);
    check(requestMedicalRest(s,p.id),'bed request');
    for(let i=8;i<=12;i++)hour(s,i);
    check(woundTriage(s)[0].bed && !p.bodyParts!.left_leg.infected,'med bed protection');
    p.path=[{x:t.x+.5,y:t.y+.5}];
    check(!woundTriage(s)[0].bed,'path mistaken for medical rest');
    for(let i=13;i<=16;i++)hour(s,i);
    check(p.bodyParts!.left_leg.infected,'exposure while walking');
    p.path=[];
    for(let i=17;i<=20;i++)hour(s,i);
    check(!p.bodyParts!.left_leg.scarred && !p.bodyParts!.left_leg.infected,'med bed immune recovery');
    p.job={type:'idle',label:'Available'};
    t.fire=1;
    check(!requestMedicalRest(s,p.id),'unsafe bed');
    t.fire=0;
    s.pawns[1].job={type:'sleep',targetX:t.x,targetY:t.y,label:'Reserved'};
    check(!requestMedicalRest(s,p.id),'occupied bed');
    s.pawns[1].job={type:'idle',label:'Available'};
    p.job={type:'cook',label:'Cooking'};
    check(!requestMedicalRest(s,p.id)&&p.job.type==='cook','bed request interrupted work');
  }
  {
    const s=setup(),[p,q,b]=s.pawns;
    p.awayOnExpeditionId='road';
    q.bleeding=1;q.hp=38;
    b.bleeding=1;b.hp=7;
    check(woundTriage(s).map(x=>x.p.id).join() === [b.id,q.id].join(),'critical bleeding first, away hidden');
    check(!requestMedicalRest(s,p.id) && !useFieldMedkit(s,p.id),'treated traveler');
    hour(s,8);
    check(!s.infirmary!.wounds.length,'traveler contaminated at camp');
    p.awayOnExpeditionId=null;
    s.tiles[Math.floor(p.y)][Math.floor(p.x)].filth=.9;
    for(let i=9;i<=11;i++)hour(s,i);
    check(p.bodyParts!.left_leg.infected,'dirty floor increases risk');
    p.dead=true;
    hour(s,12);
    check(!s.infirmary!.wounds.length && !woundTriage(s).some(x=>x.p===p),'departed patient retained');
  }
  {
    const s=setup(),p=s.pawns[0];
    p.bodyParts!.left_leg.status='bruised';
    for(let i=8;i<=24;i++)hour(s,i);
    check(!p.bodyParts!.left_leg.infected && !s.infirmary!.wounds.length,'minor injury entered severe track');
    p.bodyParts!.left_leg.status='critical';
    p.bodyParts!.left_leg.treated=true;
    for(let i=25;i<=42;i++)hour(s,i);
    check(!p.bodyParts!.left_leg.infected,'early treatment failed');
  }
  {
    const s=setup(),p=s.pawns[0];
    p.drafted=true;
    s.pawns=[p];
    for(let i=0;i<570;i++)stepSimulation(s,1/30);
    check(s.infirmary?.wounds.some(w=>w.slot==='left_leg'&&w.severity>0),'real engine hourly hook');
    check(s.resources.medicine===4 && p.rest>60,'unrequested treatment or drafted fatigue');
  }
  return {assertions,detail:'Open wounds, triage ordering, immunity, contamination, medical beds, treatment, reload and lasting scars'};
}
