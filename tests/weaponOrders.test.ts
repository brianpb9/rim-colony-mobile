import { craftWeapon, equipColonistWeapon, setPawnPriority, stepSimulation } from '../src/game/engine';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { startHandsFree } from '../src/game/ai/living';
import { benchSeconds, benchStatus, cancelWeaponOrder, orderBlock, queueWeapon, startWeaponOrder,
  fitBonus, fitPoints, fitsFor, stepWeaponOrder, weaponQueue } from '../src/game/ai/weaponOrders';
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
    {
      const s=fixture(), [p,q]=s.pawns;
      p.x=25.5; p.mood=95; p.skills.construction=10;
      p.weapon=q.weapon='fists';
      check(fitPoints(p)===6,'skilled and rested builder');
      p.mood=28;
      check(fitPoints(p)===4,'low mood affects finish');
      p.rest=28;
      check(fitPoints(p)===2,'fatigue affects finish');
      p.mood=p.rest=95;
      const hurt=structuredClone(p);
      if(hurt.bodyParts) hurt.bodyParts.left_arm.hp=0;
      else hurt.hp=.5*hurt.maxHp;
      check(fitPoints(hurt)===4,'injury affects finish');
      check(queueWeapon(s,'knife',true) && startWeaponOrder(s,p,1),'opt in to fitting');
      work(s,p,benchSeconds('knife'));
      check(!s.weaponStash?.knife && weaponQueue(s)[0].work>benchSeconds('knife') &&
        s.resources.steel===80 && !s.weaponOrders?.fits,'extra time with no early marks');
      const reload=(world:GameState)=>{
        const data=JSON.parse(exportCurrentProgress(world));
        return migrateGameState({...data,tiles:decodeTiles(data.encodedTiles)});
      };
      const saved=reload(s), [builder,friend]=saved.pawns;
      check(weaponQueue(saved)[0]?.fitted,'longer order survives compact save');
      work(saved,builder,5);
      check(saved.weaponStash?.knife===1 && saved.resources.steel===68 &&
        fitsFor(saved,'knife')[0]?.points===6 && !fitBonus(saved,builder),'single finished copy and atomic charge');
      check(builder.practice?.skills.construction?.attempts===1 &&
        builder.thoughts.some(t=>t.id==='bench_pride' && t.moodDelta===3),'practice and pride');
      check(queueWeapon(saved,'knife') && startWeaponOrder(saved,builder,2),'standard order after fitting');
      work(saved,builder,8);
      check(saved.weaponStash?.knife===2 && fitsFor(saved,'knife').length===1 &&
        builder.practice?.skills.construction?.attempts===1,'ordinary copies do not inherit finish or practice');
      check(equipColonistWeapon(saved,builder.id,'knife',true) && fitBonus(saved,builder)===.06 &&
        equipColonistWeapon(saved,friend.id,'knife',true) && !fitBonus(saved,friend),'one best piece equipped first');
      check(!equipColonistWeapon(saved,builder.id,'rifle',true) && fitBonus(saved,builder)===.06,
        'failed swap preserves equipment');
      const restored=reload(saved),[owner,other]=restored.pawns;
      check(fitBonus(restored,owner)===.06 && !fitBonus(restored,other),'ownership on reload');
      owner.dead=true;
      check(!fitBonus(restored,owner) && !fitsFor(restored,'knife').length,'dead owner does not release a phantom copy');
      owner.dead=false;
      check(equipColonistWeapon(restored,owner.id,'fists',true) && !fitBonus(restored,owner) &&
        restored.weaponStash?.knife===1,'unequip clears bonus');
      check(equipColonistWeapon(restored,other.id,'fists',true) &&
        equipColonistWeapon(restored,other.id,'knife',true) && fitBonus(restored,other)===.06 &&
        restored.weaponStash?.knife===1,'physical copy transfers');
      check(cancelWeaponOrder(s,1) && !s.weaponOrders?.fits && !s.weaponStash?.knife,'no cancelled finish');
    }
    {
      // 0.91 misses a standard knife at melee 5 (0.88) but hits with a precision fit (0.94).
      const duel=(fitted:boolean)=>{
        const s=fixture(), [p,target]=s.pawns;
        p.x=25.5; p.mood=95; p.skills.construction=10; p.weapon='fists';
        queueWeapon(s,'knife',fitted); startWeaponOrder(s,p,1); work(s,p,12);
        equipColonistWeapon(s,p.id,'knife',true);
        p.skills.melee=5; p.drafted=true; p.attackCooldown=0;
        target.x=24.5; target.faction='raider'; target.attackCooldown=10;
        s.pawns=[p,target]; s.simulation=undefined;
        const hp=target.hp, rng=Math.random;
        Math.random=()=>.91;
        try { stepSimulation(s,1/30); } finally { Math.random=rng; }
        return hp-target.hp;
      };
      check(duel(false)===0 && duel(true)>0,'real combat outcome changes at identical attack roll');
    }
    {
      const s=fixture();
      check(queueWeapon(s,'rifle',true),'fitted rifle request');
      tick(s,40);
      check(s.weaponStash?.rifle===1 && fitsFor(s,'rifle').length===1 &&
        s.resources.steel===48 && s.resources.wood===72,'full fitted dispatch through simulation');
    }
    return {assertions,detail:'Physical tabletop orders, trade-offs, practice, equipment provenance, compact save and a controlled combat roll'};
  } finally { Math.random=random; }
}
