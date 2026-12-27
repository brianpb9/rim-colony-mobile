import { craftWeapon, setPawnPriority, stepSimulation } from '../src/game/engine';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { startHandsFree } from '../src/game/ai/living';
import { benchSeconds, benchStatus, cancelWeaponOrder, orderBlock, queueWeapon, startWeaponOrder,
  stepWeaponOrder, weaponQueue } from '../src/game/ai/weaponOrders';
import type { GameState, Pawn } from '../src/game/types';

function fixture() {
  const s = createInitialGameState('Bench','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
  s.pawns = s.pawns.filter(p=>p.faction==='colony');
  s.crashPods=[]; s.groundItems=[]; s.speed=1; s.nextEventAt=1e6; s.day=2; s.hour=8;
  s.gameTime=130; s.weaponStash={}; s.research.unlocked.armory=false;
  Object.assign(s.resources,{wood:84,steel:80,meal:20,raw_food:20});
  for(const row of s.tiles) for(const t of row) Object.assign(t,{zone:'none',terrain:'grass',structure:null,
    natural:'none',designation:'none',blueprint:null,fire:0});
  for(const [i,p] of s.pawns.entries()) {
    Object.assign(p,{x:16.5+i,y:18.5,hp:p.maxHp,rest:96,food:95,mentalBreakUntil:0,bleeding:0,
      job:{type:'idle',label:'Idle'},path:[],carrying:null});
    p.roles.builder=true;
    p.priorities!.builder=2;
  }
  s.tiles[18][26].structure={type:'table',hp:85,maxHp:85};
  markGridDirty(s);
  return s;
}
function tick(s: GameState, seconds: number) {
  for(let n=0;n<seconds*30;n++) stepSimulation(s,1/30);
}
function work(s: GameState,p: Pawn,seconds: number) {
  for(let n=0;n<seconds*30;n++) stepWeaponOrder(s,p,1/30,1);
}

export function runWeaponOrderTests() {
  let assertions=0;
  const check = (ok: unknown, label: string) => {
    if(!ok) throw Error('Tabletop bench · '+label);
    assertions++;
  };
  const random = Math.random;
  let seed=92115;
  Math.random = ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  try {
    {
      const s=fixture();
      tick(s,8);
      check(!s.weaponOrders && !s.weaponStash?.knife,'no implicit order');
      check(!queueWeapon(s,'fists') && !queueWeapon(s,'smg'),'recipe and research gates');
      check(orderBlock(s,'charge_rifle').includes('Armory'),'locked recipe hint');
      s.research.unlocked.armory=true;
      check(queueWeapon(s,'charge_rifle'),'unlocked recipe');
      check(!queueWeapon(s,'smg') && orderBlock(s,'smg').includes('11 steel'),'double pledge');
      check(cancelWeaponOrder(s,1) && !cancelWeaponOrder(s,1),'no repeated cancellation');
      check(s.resources.steel===80 && craftWeapon(s,'smg') && s.weaponStash?.smg===1 &&
        s.resources.steel===44,'legacy instant craft unchanged');
    }
    {
      const s=fixture();
      const p=s.pawns[0];
      const current=p.weapon;
      check(queueWeapon(s,'rifle') && queueWeapon(s,'knife'),'two instructions');
      check(!startWeaponOrder(s,p,2) && startWeaponOrder(s,p,1),'FIFO');
      check(!startWeaponOrder(s,s.pawns[1],1),'one claimant only');
      work(s,p,.5);
      check(p.x>16.5 && p.x<24 && weaponQueue(s)[0].work===0 && !s.weaponStash?.rifle,'travel before work');
      for(let n=0;n<360&&weaponQueue(s)[0].work===0;n++) work(s,p,1/30);
      check(weaponQueue(s)[0].work>0 && Math.hypot(p.x-26.5,p.y-18.5)<=1.55,'physical work');
      check(s.resources.steel===80&&s.resources.wood===84,'no premature debit');
      const payload = JSON.parse(exportCurrentProgress(s));
      const restored = migrateGameState({...payload, tiles:decodeTiles(payload.encodedTiles)});
      check(weaponQueue(restored)[0]?.work===weaponQueue(s)[0].work,'compact save progress');
      const maker=restored.pawns[0];
      work(restored,maker,20);
      check(restored.weaponStash?.rifle===1 && maker.weapon===current,'stashed after reload');
      check(restored.resources.steel===48 && restored.resources.wood===72,'exact price after reload');
      check(weaponQueue(restored)[0].id===2 && !restored.weaponStash?.knife,'one item per job');
      check(cancelWeaponOrder(s,1) && p.job.type==='idle' && !p.path.length,'cancel releases worker');
      work(s,p,20);
      check(s.resources.steel===80&&!s.weaponStash?.rifle&&weaponQueue(s)[0].id===2,'stale job cannot complete');
    }
    {
      const s=fixture();
      for(let i=0;i<5;i++) check(queueWeapon(s,'knife'),'five allowed');
      check(!queueWeapon(s,'knife'),'finite queue');
      const p=s.pawns[0];
      p.x=25.5;
      startWeaponOrder(s,p,1);
      work(s,p,1);
      const done=weaponQueue(s)[0].work;
      s.resources.steel=11;
      work(s,p,8);
      check(done>0 && weaponQueue(s)[0].work===done && !s.weaponStash?.knife,'paused on stock loss');
      check(benchStatus(s,weaponQueue(s)[0]).includes('1 steel'),'missing stock shown');
      s.resources.steel=12;
      check(startWeaponOrder(s,p,1),'can resume');
      setPawnPriority(s,p.id,'builder',0);
      check(p.job.type==='idle'&&!startWeaponOrder(s,p,1),'work priority off');
      setPawnPriority(s,p.id,'builder',2);
      startWeaponOrder(s,p,1);
      work(s,p,10);
      check(s.weaponStash?.knife===1 && s.resources.steel===0 && !startWeaponOrder(s,p,2),'no overdraft');
    }
    {
      const s=fixture();
      const p=s.pawns[0];
      queueWeapon(s,'bow');
      s.pawns[1].job={type:'tailor',targetX:26,targetY:18,label:'Mending'};
      check(!startWeaponOrder(s,p,1),'table reserved by tailoring');
      s.pawns[1].job={type:'idle',label:'Idle'};
      p.drafted=true;
      check(!startWeaponOrder(s,p,1),'drafted');
      p.drafted=false;
      startWeaponOrder(s,p,1);
      s.tiles[18][26].structure=null; markGridDirty(s);
      work(s,p,20);
      check(!queueWeapon(s,'club') && !s.weaponStash?.bow && p.job.type==='idle','table removed');
      s.weaponOrders!.items[0].work=benchSeconds('bow');
      check(!weaponQueue(s).length,'forged complete order rejected');
    }
    {
      const s=fixture();
      const p=s.pawns[0];
      s.research.unlocked.armory=true;
      startHandsFree(s);
      queueWeapon(s,'smg');
      startWeaponOrder(s,p,1);
      s.research.unlocked.armory=false;
      work(s,p,15);
      check(s.resources.steel===80 && !s.weaponStash?.smg,'research revalidated on resume');
      s.research.unlocked.armory=true;
      startWeaponOrder(s,p,1);
      work(s,p,18);
      check(s.living?.events.some(e=>e.kind==='effect' && e.plan==='bench-1' && e.decision),'Watch receipt');
    }
    {
      const s=fixture();
      queueWeapon(s,'knife');
      queueWeapon(s,'club');
      tick(s,30);
      check(s.weaponStash?.knife===1 && s.weaponStash.club===1 &&
        !weaponQueue(s).length,'real utility dispatch and completion');
      check(s.resources.steel===68 && s.resources.wood===70,'actual simulation payment');
    }
    return {assertions,detail:'Physical tabletop production, finite orders, atomic Armory transactions, pause, cancel and reload'};
  } finally { Math.random=random; }
}
