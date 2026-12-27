import { stepDefense, takePlayerControl } from '../src/game/ai/defense';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState, Pawn, Projectile } from '../src/game/types';

function range() {
  const s = createInitialGameState('Rifle range','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
  s.speed=1;
  s.nextEventAt=9000;
  for(const row of s.tiles) for(const t of row) {
    Object.assign(t,{structure:null,natural:'none',blueprint:null,fire:0,terrain:'grass'});
  }
  markGridDirty(s);
  const guard=s.pawns.find(p=>p.faction==='colony')!;
  Object.assign(guard,{x:15.5,y:14.5,food:90,rest:92,weapon:'rifle',attackCooldown:1.5,hasArmor:false,
    job:{type:'idle',label:'Idle'},path:[],mentalBreakUntil:0,bleeding:0,carrying:null});
  const hostile:Pawn={...structuredClone(guard),id:'sniper',faction:'raider',x:27.5,raiderRole:'sniper'};
  s.pawns=[guard,hostile];
  return s;
}

function incoming(s:GameState, edits:Partial<Projectile>={}) {
  const [p,h]=s.pawns;
  startHandsFree(s);
  stepDefense(s);
  p.path=[];
  p.draftTargetX=p.draftTargetY=undefined;
  p.job={type:'attack',label:'Firing',targetId:h.id};
  s.projectiles=[{id:'round',x:h.x,y:h.y,vx:-30,vy:0,targetX:p.x,targetY:p.y,damage:25,life:.47,
    color:'#eee',sourceId:h.id,sourceFaction:'raider',...edits}];
  return p;
}

export function runSquadTests() {
  let assertions=0;
  const check=(ok:unknown,message:string)=>{if(!ok)throw Error(message);assertions++};
  const source=range();
  // The projected lane is identical for a hit and a miss. An autonomous
  // guard reacts to the visible shot, never the resolver's hidden hit roll.
  const paths=[];
  for (const damage of [0,25]) {
    const s=structuredClone(source), p=incoming(s,{damage});
    const stock=JSON.stringify(s.weaponStash);
    const med=s.resources.medicine;
    stepDefense(s);
    check(p.path.length===1 && p.path[0].x===p.x && Math.abs(p.path[0].y-p.y)===1,'No lateral response');
    paths.push(JSON.stringify(p.path));
    check(p.y===14.5 && p.attackCooldown===1.5 && s.projectiles[0].damage===damage,'Changed combat physics');
    check(stock===JSON.stringify(s.weaponStash) && s.resources.medicine===med && s.defense!.spent===0,'Extra supplies consumed');
  }
  check(paths[0]===paths[1],'A missed round was ignored');
  for(const shot of [{sourceFaction:'colony' as const},{x:17.5},{vx:30},{y:9.5},{explosiveRadius:2}]) {
    const s=structuredClone(source), p=incoming(s,shot);
    stepDefense(s);
    check(!p.path.length,'Responded to an unrelated, explosive or point-blank shot');
  }
  {
    const s=structuredClone(source), p=incoming(s);
    s.tiles[15][15].fire=1;
    s.tiles[13][15].natural='rock';
    markGridDirty(s);
    stepDefense(s);
    check(!p.path.length,'Sidestep entered a fire or rock');
  }
  {
    const s=structuredClone(source), p=incoming(s);
    s.tiles[14][20].structure={type:'wood_wall',hp:100,maxHp:100};
    markGridDirty(s);
    stepDefense(s);
    check(!p.path.length,'Responded to a shot behind an opaque wall');
  }
  {
    const s=structuredClone(source), p=incoming(s);
    p.job={type:'tend',targetId:p.id,label:'Applying pressure'};
    stepDefense(s);
    check(!p.path.length && p.job.type==='tend','Interrupted medical treatment');
  }
  // The cover decision uses the same physical sandbags as combat. Reverse
  // the only protected side, keeping the angle, timing and guard unchanged.
  for(const side of [1,-1]) {
    const s=structuredClone(source), p=incoming(s);
    s.tiles[14+side][15].structure={type:'sandbag',hp:90,maxHp:180};
    markGridDirty(s);
    stepDefense(s);
    check(p.path[0]?.y===p.y+side,'Ignored reachable cover');
    const step=p.path;
    // Halfway through a side step an incoming round is now too close to
    // dodge from rest. Finishing the step can still clear the crossing.
    p.y+=side*.42;
    s.projectiles[0].x=p.x+3;
    s.defense!.next=0;
    p.attackCooldown=0;
    stepDefense(s);
    check(p.path===step && p.path.length===1,'Interrupted a viable step late in a volley');
  }
  // Two threatened guards have a single open lane between them. Once one
  // claims it, the other must hold or take a different step.
  {
    const s=structuredClone(source), p=incoming(s);
    const ally={...structuredClone(p),id:'second',y:16.5};
    s.pawns.push(ally);
    s.defense!.controlled.push(ally.id);
    s.projectiles.push({...s.projectiles[0],id:'second-round',y:16.5,targetY:16.5});
    s.tiles[17][15].fire=1;
    stepDefense(s);
    check(p.path[0]?.y===15.5 && !ally.path.length,'Two guards claimed one exit, or ran into fire');
  }
  // On an otherwise symmetric lane, an approaching attacker decides which
  // side is safer. A guard with an existing safe step keeps the order.
  for(const side of [1,-1]) {
    const s=structuredClone(source), p=incoming(s);
    s.pawns.push({...structuredClone(s.pawns[1]),id:'pursuer',x:p.x,y:p.y+side*3,weapon:'knife'});
    stepDefense(s);
    check(p.path[0]?.y===p.y-side,'Moved toward a close pursuer');
    const ordered=p.path;
    stepDefense(s);
    check(p.path===ordered,'Replaced a safe route during the same volley');
  }
  // Same physical projectile. A player-held guard obeys orders, while the
  // autonomous one has time to step aside at normal walking speed.
  for(const manual of [true,false]) {
    const s=structuredClone(source), p=incoming(s);
    if(manual)takePlayerControl(s,p);
    const hp=p.hp;
    for(let i=0;i<15;i++)stepSimulation(s,1/30);
    check(!s.projectiles.some(b=>b.id==='round'),'Test shot did not leave the range');
    check(manual ? p.hp<hp && p.y===14.5 : p.hp===hp && Math.abs(p.y-14.5)>.55,
      'Manual hold and delegated movement had the same outcome');
  }
  return {assertions,detail:'Visible incoming fire, physical movement, blocked routes, clinical work and manual orders.'};
}
